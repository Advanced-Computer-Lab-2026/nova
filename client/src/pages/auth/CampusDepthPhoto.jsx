import React, { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../../theme/intro/introSupport.js';

// The campus photo on the sign-in page with real depth: a hand-drawn depth map
// (public/assets/guc-campus-walk-depth.png: white = near, black = far) tells a tiny WebGL shader how
// far each part of the photo is. When the mouse moves, near parts (the path, the students, the
// building on the left) move more than the buildings, and the sky barely moves, like a 3D photo.
// No packages. If WebGL is missing, or reduced motion is on, the plain photo (CSS background) shows.

const VERTEX = `attribute vec2 p; varying vec2 uv; void main() { uv = p * 0.5 + 0.5; uv.y = 1.0 - uv.y; gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAGMENT = `precision mediump float;
varying vec2 uv;
uniform sampler2D photo; uniform sampler2D depth;
uniform vec2 mouse; uniform vec2 cover;
void main() {
  // "background-size: cover", with a little overscan so the edges never show.
  vec2 base = (uv - 0.5) * cover / 1.08 + 0.5;
  float d = texture2D(depth, base).r;
  vec2 shifted = base + mouse * (d - 0.32) * 0.045;
  gl_FragColor = texture2D(photo, shifted);
}`;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function CampusDepthPhoto() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = canvas?.closest('.signin-stage');
    if (!canvas || !stage || prefersReducedMotion()) return undefined;
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: false });
    if (!gl) return undefined;

    let stopped = false;
    let frame = 0;
    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    let program;
    let imageRatio = 1.5;
    let uMouse;
    let uCover;

    function compile(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    }
    function texture(image, unit) {
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    }
    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.round(canvas.clientWidth * ratio);
      const height = Math.round(canvas.clientHeight * ratio);
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      gl.viewport(0, 0, width, height);
      const boxRatio = width / Math.max(1, height);
      // Scale uv so the photo covers the box without stretching.
      if (boxRatio > imageRatio) gl.uniform2f(uCover, 1, imageRatio / boxRatio);
      else gl.uniform2f(uCover, boxRatio / imageRatio, 1);
    }
    function draw() {
      gl.uniform2f(uMouse, current.x, current.y);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    function tick() {
      current.x += (target.x - current.x) * 0.06;
      current.y += (target.y - current.y) * 0.06;
      draw();
      if (Math.abs(target.x - current.x) > 0.0005 || Math.abs(target.y - current.y) > 0.0005) frame = requestAnimationFrame(tick);
      else frame = 0;
    }
    function wake() { if (!frame && !stopped) frame = requestAnimationFrame(tick); }
    function onMove(event) {
      target.x = (event.clientX / window.innerWidth) * 2 - 1;
      target.y = (event.clientY / window.innerHeight) * 2 - 1;
      wake();
    }
    function onLeave() { target.x = 0; target.y = 0; wake(); }
    function onResize() { if (program) { resize(); draw(); } }

    Promise.all([loadImage('/assets/guc-campus-walk.webp'), loadImage('/assets/guc-campus-walk-depth.png')]).then(([photo, depth]) => {
      if (stopped) return;
      imageRatio = photo.naturalWidth / photo.naturalHeight;
      program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
      gl.useProgram(program);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, 'p');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      texture(photo, 0);
      texture(depth, 1);
      gl.uniform1i(gl.getUniformLocation(program, 'photo'), 0);
      gl.uniform1i(gl.getUniformLocation(program, 'depth'), 1);
      uMouse = gl.getUniformLocation(program, 'mouse');
      uCover = gl.getUniformLocation(program, 'cover');
      resize();
      draw();
      canvas.classList.add('is-ready');
      if (window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) {
        stage.addEventListener('pointermove', onMove);
        stage.addEventListener('pointerleave', onLeave);
      }
      window.addEventListener('resize', onResize);
    }).catch(() => {});

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <div className="signin-photo">
      <canvas ref={canvasRef} className="signin-photo-depth" aria-hidden="true" />
    </div>
  );
}

export default React.memo(CampusDepthPhoto);
