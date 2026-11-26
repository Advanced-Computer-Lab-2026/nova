import React, { useEffect, useRef } from 'react';
import { NOISE_GLSL, PLANET_GLSL, RING_GLSL } from './planetGLSL.js';
import './sky.css';

// Nova Prime in the background sky: the same procedural world as the intro, lit from the lower left,
// with its atmosphere and ring. Drawn once (and again on resize), so it costs nothing while you work.
// Without WebGL the canvas stays empty and the sky simply has no planet.

const vertex = 'attribute vec2 p; varying vec2 uv; void main() { uv = p; gl_Position = vec4(p, 0.0, 1.0); }';
const fragment = `
precision highp float;
varying vec2 uv;
${NOISE_GLSL}
${PLANET_GLSL}
${RING_GLSL}
const float R = 0.40;
mat3 spin(float a, float b) {
  mat3 y = mat3(cos(a), 0.0, -sin(a), 0.0, 1.0, 0.0, sin(a), 0.0, cos(a));
  mat3 x = mat3(1.0, 0.0, 0.0, 0.0, cos(b), sin(b), 0.0, -sin(b), cos(b));
  return y * x;
}
void main() {
  vec3 sun = normalize(vec3(-0.72, -0.42, 0.55));
  vec3 view = vec3(0.0, 0.0, 1.0);
  vec2 q = uv;
  float r = length(q);
  vec4 colour = vec4(0.0);
  float sphereZ = -1.0;
  if (r < R) {
    vec3 n = vec3(q / R, sqrt(max(0.0, 1.0 - dot(q, q) / (R * R))));
    sphereZ = n.z * R;
    vec3 dir = spin(2.4, 0.35) * n;
    colour = vec4(novaPlanet(dir, n, sun, view, 0.0), 1.0);
  } else {
    float edge = (r - R) / (R * 0.09);
    float lit = smoothstep(-0.3, 0.5, dot(normalize(vec3(q, 0.0)), sun));
    vec3 tint = mix(vec3(0.98, 0.56, 0.52), vec3(0.42, 0.74, 1.0), smoothstep(0.0, 0.5, dot(normalize(vec3(q, 0.0)), sun)));
    float glow = exp(-edge * 2.6) * lit;
    colour = vec4(tint * glow, glow);
  }
  // Ring plane, seen at a slant; drawn where it is in front of the planet or beside it.
  vec3 normal = normalize(vec3(0.22, 0.93, 0.30));
  float z = -(normal.x * q.x + normal.y * q.y) / normal.z;
  vec3 p = vec3(q, z);
  float rr = (length(p) / R - 1.55) / (2.25 - 1.55);
  if (rr > 0.0 && rr < 1.0 && (r >= R || z > sphereZ)) {
    vec4 ring = novaRing(rr, p, vec3(0.0), R, sun, abs(dot(normal, sun)));
    colour.rgb = mix(colour.rgb, ring.rgb, ring.a);
    colour.a = max(colour.a, ring.a);
  }
  gl_FragColor = vec4(colour.rgb * (colour.a > 0.0 ? 1.0 : 0.0), colour.a);
}`;

export default function SkyPlanet() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true });
    if (!gl) return undefined;
    const compile = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('Sky planet shader:', gl.getShaderInfoLog(s)); return s; };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { canvas.style.display = 'none'; return undefined; }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    function draw() {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      const size = Math.round(canvas.clientWidth * ratio);
      if (!size) return;
      canvas.width = size; canvas.height = size;
      gl.viewport(0, 0, size, size);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      const location = gl.getAttribLocation(program, 'p');
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    draw();
    let timer = 0;
    const onResize = () => { clearTimeout(timer); timer = setTimeout(draw, 200); };
    window.addEventListener('resize', onResize);
    return () => { clearTimeout(timer); window.removeEventListener('resize', onResize); };
  }, []);
  return <canvas ref={ref} className="nebula-planet-real" />;
}
