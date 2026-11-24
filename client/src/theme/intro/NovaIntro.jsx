import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Stars } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import * as THREE from 'three';

// The sign-in intro (guide, Section 6): deep space, a turning galaxy, a warp through it, a dive into the
// planet Nova Prime, then the campus. About 4.6 seconds. Loaded lazily by SignInScreen, so three.js is
// only downloaded on the sign-in page. Skippable with the button or Esc.

const DURATION = 4.6;
const PLANET_Z = -62;
const PLANET_RADIUS = 6;

const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.min(Math.max(t, 0), 1);
const segment = (time, start, end) => clamp01((time - start) / (end - start));

// Camera path: drift toward the galaxy, warp through it, then dive at the planet.
function cameraAt(time, target) {
  const drift = smooth(segment(time, 0, 1.6));
  const warp = segment(time, 1.6, 3.2) ** 2.2;
  const dive = 1 - (1 - segment(time, 3.2, 4.5)) ** 3;
  // 26 -> 16 (drift) -> -30 (warp) -> just above the planet's surface (dive).
  const diveDistance = -30 - (PLANET_Z + PLANET_RADIUS + 1.2);
  const z = 26 - drift * 10 - warp * 46 - dive * diveDistance;
  const y = 6 - drift * 2.5 - warp * 3 - dive * 0.3;
  target.set(0, y, z);
  return target;
}

function Galaxy() {
  const ref = useRef();
  const geometry = useMemo(() => {
    const count = 18000;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const core = new THREE.Color('#BFF8EE');
    const arm = new THREE.Color('#2CE5C7');
    const violet = new THREE.Color('#8E6BFF');
    const pink = new THREE.Color('#FF7AD9');
    const color = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      const radius = Math.pow(Math.random(), 1.6) * 15;
      const branch = (i % 3) / 3 * Math.PI * 2;
      const spin = radius * 0.55;
      const spread = (1 - radius / 16) * 0.2 + 0.35;
      const rx = (Math.random() - 0.5) * spread * radius * 0.4;
      const ry = (Math.random() - 0.5) * spread * 0.8;
      const rz = (Math.random() - 0.5) * spread * radius * 0.4;
      positions[i * 3] = Math.cos(branch + spin) * radius + rx;
      positions[i * 3 + 1] = ry;
      positions[i * 3 + 2] = Math.sin(branch + spin) * radius + rz;
      const mix = radius / 15;
      color.copy(core).lerp(arm, Math.min(mix * 1.6, 1));
      if (mix > 0.45) color.lerp(violet, (mix - 0.45) * 1.4);
      if (mix > 0.8) color.lerp(pink, (mix - 0.8) * 2.5);
      colors.set([color.r, color.g, color.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  }, []);
  useFrame((_, delta) => { if (ref.current) ref.current.rotation.y += delta * 0.12; });
  return (
    <points ref={ref} geometry={geometry} rotation={[0.35, 0, 0.1]}>
      <pointsMaterial size={0.07} vertexColors transparent opacity={0.95} depthWrite={false} blending={THREE.AdditiveBlending} sizeAttenuation />
    </points>
  );
}

// Star streaks that stretch with the camera's speed during the warp.
function Streaks({ clock }) {
  const ref = useRef();
  const count = 1400;
  const base = useMemo(() => Array.from({ length: count }, () => {
    const angle = Math.random() * Math.PI * 2;
    const radius = 2 + Math.random() * 14;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius, 20 - Math.random() * 85];
  }), []);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
    return g;
  }, []);
  useFrame(() => {
    const time = clock.current;
    const speed = Math.max(0, Math.sin(Math.PI * segment(time, 1.5, 3.6)));
    const length = 0.2 + speed * 9;
    const array = geometry.attributes.position.array;
    base.forEach(([x, y, z], i) => {
      array.set([x, y, z, x, y, z + length], i * 6);
    });
    geometry.attributes.position.needsUpdate = true;
    if (ref.current) ref.current.material.opacity = 0.15 + speed * 0.75;
  });
  return (
    <lineSegments ref={ref} geometry={geometry}>
      <lineBasicMaterial color="#CFE8FF" transparent opacity={0.2} blending={THREE.AdditiveBlending} depthWrite={false} />
    </lineSegments>
  );
}

const planetVertex = /* glsl */`
  varying vec3 vNormal; varying vec3 vPos;
  void main() { vNormal = normalize(normalMatrix * normal); vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const planetFragment = /* glsl */`
  uniform float uTime; varying vec3 vNormal; varying vec3 vPos;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  void main() {
    vec3 p = normalize(vPos);
    float n = noise(p * 3.0 + uTime * 0.05) * 0.6 + noise(p * 9.0) * 0.4;
    float bands = sin(p.y * 10.0 + n * 4.0) * 0.5 + 0.5;
    vec3 deep = vec3(0.09, 0.14, 0.38); vec3 teal = vec3(0.17, 0.80, 0.72); vec3 violet = vec3(0.56, 0.42, 1.0); vec3 pink = vec3(1.0, 0.55, 0.78);
    vec3 color = mix(deep, violet, bands * 0.7);
    color = mix(color, teal, smoothstep(0.55, 0.9, n));
    color = mix(color, pink, smoothstep(0.75, 1.0, bands) * 0.35);
    float light = clamp(dot(vNormal, normalize(vec3(-0.6, 0.4, 0.7))), 0.0, 1.0);
    float rim = pow(1.0 - abs(vNormal.z), 3.0);
    gl_FragColor = vec4(color * (0.25 + light * 0.95) + vec3(0.6, 0.95, 0.9) * rim * 0.6, 1.0);
  }
`;
const atmosphereFragment = /* glsl */`
  varying vec3 vNormal;
  void main() { float i = pow(0.75 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.0); gl_FragColor = vec4(0.45, 0.95, 0.9, 1.0) * i; }
`;

function NovaPrime({ clock }) {
  const planet = useRef();
  const uniforms = useMemo(() => ({ uTime: { value: 0 } }), []);
  useFrame((_, delta) => {
    uniforms.uTime.value = clock.current;
    if (planet.current) planet.current.rotation.y += delta * 0.08;
  });
  return (
    <group position={[0, 0, PLANET_Z]}>
      <mesh ref={planet}>
        <sphereGeometry args={[PLANET_RADIUS, 96, 96]} />
        <shaderMaterial vertexShader={planetVertex} fragmentShader={planetFragment} uniforms={uniforms} />
      </mesh>
      <mesh scale={1.13}>
        <sphereGeometry args={[PLANET_RADIUS, 64, 64]} />
        <shaderMaterial vertexShader={planetVertex} fragmentShader={atmosphereFragment} side={THREE.BackSide} blending={THREE.AdditiveBlending} transparent depthWrite={false} />
      </mesh>
      <mesh rotation={[Math.PI / 2.3, 0.25, 0]}>
        <ringGeometry args={[PLANET_RADIUS * 1.45, PLANET_RADIUS * 1.62, 128]} />
        <meshBasicMaterial color="#FFB48A" transparent opacity={0.45} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Director({ clock, onFinish }) {
  const { camera } = useThree();
  const position = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(), []);
  const finished = useRef(false);
  useFrame((_, delta) => {
    // Real time, so a slow computer skips frames instead of playing in slow motion.
    clock.current += Math.min(delta, 0.25);
    const time = clock.current;
    camera.position.copy(cameraAt(time, position));
    const towardPlanet = smooth(segment(time, 1.4, 3.0));
    look.set(0, 0, 0).lerp(new THREE.Vector3(0, 0, PLANET_Z), towardPlanet);
    camera.lookAt(look);
    if (!finished.current && time >= DURATION) { finished.current = true; onFinish(); }
  });
  return null;
}

export default function NovaIntro({ onDone }) {
  const clock = useRef(0);
  const [phase, setPhase] = useState('playing');
  const doneRef = useRef(false);

  function finish() {
    if (doneRef.current) return;
    doneRef.current = true;
    setPhase('leaving');
    window.setTimeout(onDone, 650);
  }

  // Safety net: whatever happens (slow GPU, lost WebGL context), the intro ends on time.
  useEffect(() => {
    const timer = window.setTimeout(finish, (DURATION + 1.5) * 1000);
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
      <Canvas dpr={[1, 1.5]} camera={{ fov: 60, near: 0.1, far: 400, position: [0, 6, 26] }} gl={{ antialias: true, powerPreference: 'high-performance' }}>
        <color attach="background" args={['#050A1C']} />
        <Stars radius={160} depth={60} count={5000} factor={4} saturation={0.6} fade speed={0.6} />
        <Galaxy />
        <Streaks clock={clock} />
        <NovaPrime clock={clock} />
        <Director clock={clock} onFinish={finish} />
        <EffectComposer>
          <Bloom intensity={1.15} luminanceThreshold={0.18} luminanceSmoothing={0.3} mipmapBlur />
        </EffectComposer>
      </Canvas>
      <div className="nova-intro-title" aria-hidden="true">
        {'NOVA'.split('').map((letter, index) => <span key={letter} style={{ '--i': index }}>{letter}</span>)}
      </div>
      <div className="nova-intro-flash" aria-hidden="true" />
      <button type="button" className="nova-intro-skip" onClick={finish}>Skip intro</button>
    </div>
  );
}
