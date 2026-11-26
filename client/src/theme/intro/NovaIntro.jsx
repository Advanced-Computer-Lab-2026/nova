import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette, Noise } from '@react-three/postprocessing';
import * as THREE from 'three';
import { ATMOSPHERE_GLSL, NOISE_GLSL, PLANET_GLSL, RING_GLSL } from '../realism/planetGLSL.js';

// The sign-in intro (guide, Section 6): galaxy -> Nova Prime -> campus, shot like a film opening.
// One continuous camera flight (no warp lines, no bouncing): a wide shot of a real-looking spiral
// galaxy, a push through its disk, the approach to Nova Prime, then a descent into its atmosphere
// that dissolves into the campus behind the sign-in card. Loaded lazily by SignInScreen, so three.js
// is only downloaded on the sign-in page. Skippable with the button or Esc.

const DURATION = 4.2;
const PLANET = new THREE.Vector3(0, 0, -160);
const PLANET_RADIUS = 8;
const SUN_DIRECTION = new THREE.Vector3(-1, 0.28, 0.62).normalize();

const clamp01 = (t) => Math.min(Math.max(t, 0), 1);
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);

// Round, soft points with real size falloff, used for stars, galaxy stars and dust.
const pointVertex = /* glsl */`
  attribute float size; attribute vec3 tint; varying vec3 vTint; uniform float uScale;
  void main() {
    vTint = tint;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(size * uScale / -mv.z, 0.6, 28.0);
    gl_Position = projectionMatrix * mv;
  }
`;
const pointFragment = /* glsl */`
  varying vec3 vTint; uniform float uOpacity;
  void main() {
    vec2 d = gl_PointCoord - 0.5; float r2 = dot(d, d) * 4.0;
    float a = exp(-r2 * 4.0) * (1.0 - smoothstep(0.85, 1.0, r2));
    gl_FragColor = vec4(vTint, a * uOpacity);
  }
`;

function pointsGeometry(positions, tints, sizes) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('tint', new THREE.BufferAttribute(tints, 3));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  return geometry;
}

function SoftPoints({ geometry, opacity = 1, scale = 300, additive = true }) {
  const uniforms = useMemo(() => ({ uOpacity: { value: opacity }, uScale: { value: scale } }), [opacity, scale]);
  return (
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial vertexShader={pointVertex} fragmentShader={pointFragment} uniforms={uniforms} transparent depthWrite={false}
        blending={additive ? THREE.AdditiveBlending : THREE.NormalBlending} />
    </points>
  );
}

const gaussian = () => {
  let u = 0; let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

// Star colours by temperature, pulled toward the NOVA palette: mostly starlight, some glacier blue,
// some peach and gold, a few deeper red.
const STAR_TINTS = [
  [0.92, 0.95, 1.0, 0.55], [0.72, 0.84, 1.0, 0.18], [1.0, 0.86, 0.70, 0.16], [0.95, 0.77, 0.45, 0.07], [1.0, 0.62, 0.52, 0.04]
];
function starTint() {
  let pick = Math.random();
  for (const [r, g, b, weight] of STAR_TINTS) { if ((pick -= weight) <= 0) return [r, g, b]; }
  return STAR_TINTS[0].slice(0, 3);
}

// The far background: stars on a large sphere, tiny and varied like a long-exposure photograph.
function StarField() {
  const geometry = useMemo(() => {
    const count = 9000;
    const positions = new Float32Array(count * 3); const tints = new Float32Array(count * 3); const sizes = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      const v = new THREE.Vector3(gaussian(), gaussian(), gaussian()).normalize().multiplyScalar(320);
      positions.set([v.x, v.y, v.z], i * 3);
      const [r, g, b] = starTint(); const bright = Math.random() ** 3;
      tints.set([r * (0.35 + bright), g * (0.35 + bright), b * (0.35 + bright)], i * 3);
      sizes[i] = 0.7 + bright * 2.6;
    }
    return pointsGeometry(positions, tints, sizes);
  }, []);
  return <SoftPoints geometry={geometry} scale={320} />;
}

// A barred-free two-arm spiral: exponential disk, logarithmic arms, a warm bulge, young blue arm
// stars with rare pink star-forming knots, and dark dust lanes on the inner edge of each arm.
function Galaxy() {
  const group = useRef();
  const { stars, dust, glow } = useMemo(() => {
    const count = 70000; const dustCount = 22000; const maxR = 44;
    const positions = new Float32Array(count * 3); const tints = new Float32Array(count * 3); const sizes = new Float32Array(count);
    const bulge = new THREE.Color(1.0, 0.85, 0.62); const arm = new THREE.Color(0.70, 0.82, 1.0); const knot = new THREE.Color(1.0, 0.48, 0.80);
    const violet = new THREE.Color(0.62, 0.52, 1.0); const colour = new THREE.Color();
    const armAngle = (r, armIndex) => armIndex * Math.PI + 3.6 * Math.log(Math.max(r, 1.2) / 1.2);
    for (let i = 0; i < count; i += 1) {
      const inBulge = Math.random() < 0.18;
      let x; let y; let z;
      if (inBulge) {
        const r = Math.abs(gaussian()) * 3.2;
        const v = new THREE.Vector3(gaussian(), gaussian() * 0.55, gaussian()).normalize().multiplyScalar(r);
        x = v.x; y = v.y; z = v.z;
        colour.copy(bulge).lerp(new THREE.Color(1, 0.95, 0.88), Math.random() * 0.5).multiplyScalar(0.42);
      } else {
        const r = Math.min(maxR, 2 + -Math.log(1 - Math.random() * 0.995) * 10);
        const onArm = Math.random() < 0.72;
        const theta = onArm ? armAngle(r, i % 2) + gaussian() * (0.18 + 0.9 / r) : Math.random() * Math.PI * 2;
        x = Math.cos(theta) * r; z = Math.sin(theta) * r; y = gaussian() * (0.35 + 0.6 * Math.exp(-r / 12));
        colour.copy(onArm ? arm : bulge).lerp(arm, r / maxR);
        colour.lerp(violet, Math.max(0, r / maxR - 0.55) * 0.9);
        if (onArm && Math.random() < 0.025) colour.copy(knot);
      }
      positions.set([x, y, z], i * 3);
      const bright = inBulge ? 0.5 + Math.random() * 0.5 : 0.22 + Math.random() ** 2.2 * 0.9;
      tints.set([colour.r * bright, colour.g * bright, colour.b * bright], i * 3);
      sizes[i] = inBulge ? 0.45 + Math.random() ** 4 * 1.2 : 0.5 + Math.random() ** 4 * 2.0;
    }
    const dPositions = new Float32Array(dustCount * 3); const dTints = new Float32Array(dustCount * 3); const dSizes = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i += 1) {
      const r = 3 + -Math.log(1 - Math.random() * 0.99) * 9;
      const theta = armAngle(r, i % 2) - 0.32 + gaussian() * 0.12;
      dPositions.set([Math.cos(theta) * r, gaussian() * 0.18, Math.sin(theta) * r], i * 3);
      dTints.set([0, 0, 0], i * 3);
      dSizes[i] = 2.5 + Math.random() * 3.5;
    }
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
    const context = canvas.getContext('2d');
    const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
    gradient.addColorStop(0, 'rgba(255,236,205,0.95)'); gradient.addColorStop(0.18, 'rgba(255,200,150,0.45)');
    gradient.addColorStop(0.5, 'rgba(160,140,255,0.10)'); gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = gradient; context.fillRect(0, 0, 256, 256);
    return { stars: pointsGeometry(positions, tints, sizes), dust: pointsGeometry(dPositions, dTints, dSizes), glow: new THREE.CanvasTexture(canvas) };
  }, []);
  useFrame((_, delta) => { if (group.current) group.current.rotation.y += delta * 0.018; });
  return (
    <group rotation={[0.42, 0, 0.12]}>
      <group ref={group}>
        <SoftPoints geometry={stars} scale={190} opacity={0.85} />
        <SoftPoints geometry={dust} scale={190} opacity={0.6} additive={false} />
      </group>
      <sprite scale={[22, 22, 1]}>
        <spriteMaterial map={glow} transparent opacity={0.55} depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
    </group>
  );
}

const sphereVertex = /* glsl */`
  varying vec3 vObject; varying vec3 vWorldNormal; varying vec3 vWorldPos;
  void main() {
    vObject = normalize(position);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0); vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const planetFragment = /* glsl */`
  uniform float uTime; uniform vec3 uSun; varying vec3 vObject; varying vec3 vWorldNormal; varying vec3 vWorldPos;
  ${NOISE_GLSL}
  ${PLANET_GLSL}
  void main() {
    vec3 view = normalize(cameraPosition - vWorldPos);
    gl_FragColor = vec4(novaPlanet(vObject, normalize(vWorldNormal), uSun, view, uTime), 1.0);
  }
`;
const atmosphereFragment = /* glsl */`
  uniform vec3 uSun; varying vec3 vObject; varying vec3 vWorldNormal; varying vec3 vWorldPos;
  ${ATMOSPHERE_GLSL}
  void main() {
    vec3 view = normalize(cameraPosition - vWorldPos);
    gl_FragColor = novaAtmosphere(normalize(vWorldNormal), uSun, view);
  }
`;
const ringVertex = /* glsl */`
  varying vec3 vWorldPos; varying vec2 vLocal;
  void main() { vLocal = position.xy; vec4 world = modelMatrix * vec4(position, 1.0); vWorldPos = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }
`;
const ringFragment = /* glsl */`
  uniform vec3 uSun; uniform vec3 uCentre; uniform float uRadius; uniform float uInner; uniform float uOuter; uniform vec3 uNormal;
  varying vec3 vWorldPos; varying vec2 vLocal;
  ${NOISE_GLSL}
  ${RING_GLSL}
  void main() {
    float r = (length(vLocal) - uInner) / (uOuter - uInner);
    gl_FragColor = novaRing(r, vWorldPos, uCentre, uRadius, uSun, abs(dot(uNormal, uSun)));
  }
`;

function NovaPrime({ clock }) {
  const surface = useRef();
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uSun: { value: SUN_DIRECTION } }), []);
  const ringRotation = useMemo(() => new THREE.Euler(Math.PI / 2 - 0.32, 0.18, 0), []);
  const ringUniforms = useMemo(() => ({
    uSun: { value: SUN_DIRECTION }, uCentre: { value: PLANET }, uRadius: { value: PLANET_RADIUS },
    uInner: { value: PLANET_RADIUS * 1.5 }, uOuter: { value: PLANET_RADIUS * 2.3 },
    uNormal: { value: new THREE.Vector3(0, 0, 1).applyEuler(ringRotation) }
  }), [ringRotation]);
  useFrame((_, delta) => {
    uniforms.uTime.value = clock.current;
    if (surface.current) surface.current.rotation.y += delta * 0.035;
  });
  return (
    <group position={PLANET}>
      <mesh ref={surface} rotation={[0.18, 0, 0.08]}>
        <sphereGeometry args={[PLANET_RADIUS, 160, 160]} />
        <shaderMaterial vertexShader={sphereVertex} fragmentShader={planetFragment} uniforms={uniforms} />
      </mesh>
      <mesh scale={1.06}>
        <sphereGeometry args={[PLANET_RADIUS, 96, 96]} />
        <shaderMaterial vertexShader={sphereVertex} fragmentShader={atmosphereFragment} uniforms={uniforms} side={THREE.BackSide} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh rotation={ringRotation}>
        <ringGeometry args={[PLANET_RADIUS * 1.5, PLANET_RADIUS * 2.3, 256, 1]} />
        <shaderMaterial vertexShader={ringVertex} fragmentShader={ringFragment} uniforms={ringUniforms} transparent depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

// The system's star: a small hot disc with a soft halo, far away in the sun's direction.
function Sun() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
    const context = canvas.getContext('2d');
    const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
    gradient.addColorStop(0, 'rgba(255,255,250,1)'); gradient.addColorStop(0.06, 'rgba(255,246,226,0.95)');
    gradient.addColorStop(0.2, 'rgba(255,200,150,0.25)'); gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = gradient; context.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(canvas);
  }, []);
  const position = useMemo(() => PLANET.clone().add(SUN_DIRECTION.clone().multiplyScalar(260)), []);
  return (
    <sprite position={position} scale={[46, 46, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </sprite>
  );
}

// The flight: one smooth spline for the camera and one for where it looks.
const PATH = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 46, 78), new THREE.Vector3(8, 22, 38), new THREE.Vector3(5, 4, 2), new THREE.Vector3(2, 2.4, -62),
  new THREE.Vector3(9, 4, -126), new THREE.Vector3(-4, 2.6, -147.5), new THREE.Vector3(-3.1, 1.3, -151.4)
], false, 'catmullrom', 0.5);
// Same number of points as PATH and no repeated points, so both curves move together without jumps.
const LOOK = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -14), new THREE.Vector3(0, 0, -80), PLANET.clone().add(new THREE.Vector3(0, 0, 4)),
  PLANET.clone().add(new THREE.Vector3(-1, 0.5, 1)), PLANET.clone().add(new THREE.Vector3(-3, 1.5, 2)), PLANET.clone().add(new THREE.Vector3(-6, 1, 6))
], false, 'catmullrom', 0.5);
// Even speed along the path: a table from "fraction of time" to "fraction of distance", eased gently.
const easeInOut = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);

function Director({ clock, onFinish, onLanding, hazeRef }) {
  const { camera } = useThree();
  const position = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  const target = useMemo(() => new THREE.Vector3(), []);
  const finished = useRef(false);
  const landed = useRef(false);
  useFrame((_, delta) => {
    // Real time, so a slow computer skips frames instead of playing in slow motion.
    clock.current += Math.min(delta, 0.05);
    const time = clock.current;
    const u = easeInOut(clamp01(time / DURATION));
    PATH.getPointAt(u, position);
    // The aim follows the same progress; it is smoothed so it never snaps.
    LOOK.getPoint(PATH.getUtoTmapping(u), target);
    look.lerp(target, Math.min(1, delta * 6));
    camera.position.copy(position);
    camera.lookAt(look);
    // Entering the atmosphere: the view fills with haze, then the campus appears behind it.
    if (hazeRef.current) hazeRef.current.style.opacity = String(smoother(clamp01((time - (DURATION - 0.8)) / 0.8)));
    if (!landed.current && time >= DURATION - 1.1) { landed.current = true; onLanding?.(); }
    if (!finished.current && time >= DURATION) { finished.current = true; onFinish(); }
  });
  return null;
}

export default function NovaIntro({ onDone, onLanding }) {
  const clock = useRef(0);
  const hazeRef = useRef(null);
  const [phase, setPhase] = useState('playing');
  const doneRef = useRef(false);

  function finish() {
    if (doneRef.current) return;
    doneRef.current = true;
    setPhase('leaving');
    window.setTimeout(onDone, 600);
  }

  // Safety net: whatever happens (slow GPU, lost WebGL context), the intro ends on time.
  useEffect(() => {
    const timer = window.setTimeout(finish, (DURATION + 4) * 1000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') finish(); };
    const onHidden = () => { if (document.hidden) finish(); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHidden);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onHidden); };
  });

  return (
    <div className={`nova-intro is-${phase}`} role="dialog" aria-label="Intro: arriving at Nova University">
      <Canvas dpr={[1, 1.5]} camera={{ fov: 50, near: 0.1, far: 900, position: [0, 46, 78] }} gl={{ antialias: true, powerPreference: 'high-performance' }}>
        <color attach="background" args={['#03060F']} />
        <StarField />
        <Galaxy />
        <Sun />
        <NovaPrime clock={clock} />
        <Director clock={clock} onFinish={finish} onLanding={onLanding} hazeRef={hazeRef} />
        <EffectComposer>
          <Bloom intensity={0.5} luminanceThreshold={0.72} luminanceSmoothing={0.2} mipmapBlur />
          <Noise opacity={0.035} premultiply />
          <Vignette offset={0.28} darkness={0.72} />
        </EffectComposer>
      </Canvas>
      <div className="nova-intro-title" aria-hidden="true">
        <span className="nova-intro-word">NOVA</span>
        <span className="nova-intro-caption">Nova Prime · Nova University</span>
      </div>
      <div ref={hazeRef} className="nova-intro-haze" aria-hidden="true" />
      <button type="button" className="nova-intro-skip" onClick={finish}>Skip intro</button>
    </div>
  );
}
