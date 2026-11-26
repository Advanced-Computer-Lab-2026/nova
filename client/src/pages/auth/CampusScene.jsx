import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, MeshReflectorMaterial } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette, Noise } from '@react-three/postprocessing';
import * as THREE from 'three';
import { NOISE_GLSL } from '../../theme/realism/planetGLSL.js';

// Nova University at dusk on Nova Prime: the backdrop of the sign-in screen and the place the intro lands.
// Real-time 3D, no image files: glass and metal towers with lit windows, the monumental ring gate,
// a wet plaza that reflects them, a skyline fading into the haze, a twilight sky in the NOVA colours
// and the planet's ring arching overhead. The camera drifts very slowly; with reduced motion it holds still.

const HAZE = '#5B5A9E';

// Window grids drawn once on a canvas: dark glass with a few warm (gold / peach) and cool (glacier) lights.
function windowTextures(seed = 1, columns = 24, rows = 96) {
  let s = seed;
  const random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const size = 512;
  const colour = document.createElement('canvas'); colour.width = size; colour.height = size * 2;
  const glow = document.createElement('canvas'); glow.width = size; glow.height = size * 2;
  const c = colour.getContext('2d'); const g = glow.getContext('2d');
  c.fillStyle = '#0C1430'; c.fillRect(0, 0, size, size * 2);
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size * 2);
  const w = size / columns; const h = (size * 2) / rows;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      const lit = random();
      c.fillStyle = `rgb(${18 + random() * 14},${30 + random() * 18},${64 + random() * 30})`;
      c.fillRect(x * w + 1, y * h + 1, w - 2, h - 2);
      if (lit > 0.8) {
        const warm = random() < 0.75;
        g.fillStyle = warm ? `rgba(242,${170 + random() * 40},${100 + random() * 40},${0.55 + random() * 0.45})` : `rgba(140,215,250,${0.4 + random() * 0.4})`;
        g.fillRect(x * w + 2, y * h + 2, w - 4, h - 3);
      }
    }
    // Floor slab lines catch the light.
    c.fillStyle = 'rgba(120,150,210,0.28)'; c.fillRect(0, y * h, size, 1);
  }
  const map = new THREE.CanvasTexture(colour); const emissiveMap = new THREE.CanvasTexture(glow);
  [map, emissiveMap].forEach((texture) => { texture.wrapS = THREE.RepeatWrapping; texture.wrapT = THREE.RepeatWrapping; texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8; });
  return { map, emissiveMap };
}

function useGlass(seed, repeatX, repeatY) {
  return useMemo(() => {
    const { map, emissiveMap } = windowTextures(seed);
    map.repeat.set(repeatX, repeatY); emissiveMap.repeat.set(repeatX, repeatY);
    return new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: new THREE.Color('#FFFFFF'), emissiveIntensity: 0.9, metalness: 0.9, roughness: 0.14, envMapIntensity: 1.25 });
  }, [seed, repeatX, repeatY]);
}

// Twilight sky: deep blue at the top, violet, then pink and peach at the horizon; faint stars; the ring.
const skyVertex = /* glsl */`varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const skyFragment = /* glsl */`
  varying vec3 vDir;
  ${NOISE_GLSL}
  void main() {
    float y = vDir.y;
    vec3 zenith = vec3(0.045, 0.085, 0.215); vec3 upper = vec3(0.20, 0.20, 0.45); vec3 band = vec3(0.62, 0.36, 0.56); vec3 horizon = vec3(0.98, 0.66, 0.52);
    vec3 col = mix(horizon, band, smoothstep(-0.02, 0.10, y));
    col = mix(col, upper, smoothstep(0.08, 0.30, y));
    col = mix(col, zenith, smoothstep(0.28, 0.75, y));
    // The setting sun's glow, low on the left.
    vec3 sunDir = normalize(vec3(-0.75, 0.04, -0.65));
    float sun = max(dot(vDir, sunDir), 0.0);
    col += vec3(1.0, 0.62, 0.42) * pow(sun, 14.0) * 0.55 + vec3(1.0, 0.78, 0.58) * pow(sun, 260.0) * 1.4;
    // High thin clouds lit from below.
    float cloud = smoothstep(0.55, 0.85, nbFbm(vec3(vDir.x * 3.0, vDir.y * 14.0, vDir.z * 3.0)));
    col = mix(col, vec3(0.98, 0.70, 0.66), cloud * smoothstep(0.02, 0.12, y) * (1.0 - smoothstep(0.18, 0.4, y)) * 0.35);
    // Stars, only where the sky is dark enough.
    float star = step(0.9965, nbHash(floor(vDir * 520.0)));
    col += vec3(0.9, 0.93, 1.0) * star * smoothstep(0.32, 0.7, y) * 0.8;
    // Nova Prime's ring seen from the surface: a pale arc across the sky with fine bands and a shadowed gap.
    vec3 ringNormal = normalize(vec3(0.18, 0.42, 1.0));
    float d = dot(vDir, ringNormal);
    float arc = exp(-pow(d * 34.0, 2.0)) * smoothstep(0.05, 0.35, y);
    float bands = 0.6 + 0.4 * nbNoise(vec3(atan(vDir.x, vDir.z) * 60.0, 0.0, 0.0));
    float gap = smoothstep(0.004, 0.012, abs(d - 0.004));
    col += vec3(0.96, 0.86, 0.80) * arc * bands * gap * 0.42;
    gl_FragColor = vec4(col, 1.0);
  }
`;

function Sky() {
  return (
    <mesh scale={600}>
      <sphereGeometry args={[1, 64, 32]} />
      <shaderMaterial vertexShader={skyVertex} fragmentShader={skyFragment} side={THREE.BackSide} depthWrite={false} fog={false} />
    </mesh>
  );
}

// One tower: a glass shaft with vertical metal fins and a lit crown.
function Tower({ position, size, seed, fins = 8, crown = '#FFB48A' }) {
  const [w, h, d] = size;
  const glass = useGlass(seed, Math.max(1, w / 9), Math.max(1, h / 36));
  const finMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#8A95B8', metalness: 1, roughness: 0.28, envMapIntensity: 1.2 }), []);
  return (
    <group position={position}>
      <mesh position={[0, h / 2, 0]} material={glass}><boxGeometry args={[w, h, d]} /></mesh>
      {Array.from({ length: fins }, (_, i) => (
        <mesh key={i} position={[-w / 2 + (w / (fins - 1)) * i, h / 2, d / 2 + 0.12]} material={finMaterial}><boxGeometry args={[0.16, h, 0.3]} /></mesh>
      ))}
      <mesh position={[0, h + 0.15, 0]}><boxGeometry args={[w * 0.92, 0.3, d * 0.92]} /><meshStandardMaterial color={crown} emissive={crown} emissiveIntensity={1.6} /></mesh>
    </group>
  );
}

// The central spire: a tapered, faceted glass needle.
function Spire() {
  const glass = useGlass(7, 2, 3);
  return (
    <group position={[10, 0, -78]}>
      <mesh position={[0, 48, 0]} material={glass}><cylinderGeometry args={[1.6, 7.5, 96, 6, 1]} /></mesh>
      <mesh position={[0, 98, 0]}><cylinderGeometry args={[0.1, 1.6, 4, 6]} /><meshStandardMaterial color="#EAF2FF" emissive="#45C8F5" emissiveIntensity={2.2} /></mesh>
    </group>
  );
}

// The ring gate: brushed metal, standing on the plaza, lit on its inner edge.
function RingGate() {
  const metal = useMemo(() => new THREE.MeshStandardMaterial({ color: '#A3ABC8', metalness: 1, roughness: 0.22, envMapIntensity: 1.4 }), []);
  return (
    <group position={[8, 0, -30]}>
      <mesh position={[0, 11, 0]} material={metal}><torusGeometry args={[12, 0.75, 32, 160]} /></mesh>
      <mesh position={[0, 11, 0]}><torusGeometry args={[11.15, 0.07, 8, 200]} /><meshStandardMaterial color="#2CE5C7" emissive="#2CE5C7" emissiveIntensity={1.4} /></mesh>
      <mesh position={[0, -0.6, 0]} material={metal}><boxGeometry args={[30, 1.4, 2.4]} /></mesh>
    </group>
  );
}

// A distant skyline fading into the haze (one draw call).
function Skyline() {
  const ref = useRef();
  const material = useGlass(23, 1, 2);
  const count = 140;
  useLayoutEffect(() => {
    {
      const matrix = new THREE.Matrix4(); let s = 11;
      const random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < count; i += 1) {
        const angle = -0.55 * Math.PI + random() * 1.1 * Math.PI;
        const radius = 160 + random() * 180;
        const h = 10 + random() ** 2 * 70; const w = 6 + random() * 12;
        matrix.compose(new THREE.Vector3(Math.sin(angle) * radius, h / 2, -Math.cos(angle) * radius), new THREE.Quaternion(), new THREE.Vector3(w, h, w));
        ref.current.setMatrixAt(i, matrix);
      }
      ref.current.instanceMatrix.needsUpdate = true;
    }
  }, []);
  return <instancedMesh ref={ref} args={[null, material, count]}><boxGeometry args={[1, 1, 1]} /></instancedMesh>;
}

// Walkway lights leading to the gate.
function Walkway() {
  const lights = useMemo(() => Array.from({ length: 18 }, (_, i) => i), []);
  return (
    <group>
      {lights.map((i) => [-1, 1].map((side) => (
        <mesh key={`${i}-${side}`} position={[8 + side * 3.2, 0.12, 22 - i * 3]}>
          <boxGeometry args={[0.12, 0.12, 1.1]} />
          <meshStandardMaterial color="#45C8F5" emissive="#45C8F5" emissiveIntensity={2.4} />
        </mesh>
      )))}
    </group>
  );
}

function Drift({ still }) {
  useFrame(({ camera, clock }) => {
    const t = still ? 0 : clock.elapsedTime;
    camera.position.set(-8 + Math.sin(t * 0.035) * 2.5, 3.6 + Math.sin(t * 0.05) * 0.3, 40 - Math.sin(t * 0.025) * 3);
    camera.lookAt(6, 16, -60);
  });
  return null;
}

export default function CampusScene({ active = true }) {
  const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <Canvas className="campus-scene" frameloop={still || !active ? 'demand' : 'always'} dpr={[1, 1.5]}
      camera={{ fov: 42, near: 0.5, far: 1400, position: [-8, 3.6, 40] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}>
      <fog attach="fog" args={[HAZE, 70, 420]} />
      <Sky />
      <hemisphereLight args={['#7FA8E8', '#1A1F45', 0.55]} />
      <directionalLight position={[-60, 18, -50]} intensity={1.6} color="#FFB48A" />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={2.2} color="#FFB48A" position={[-12, 2, -10]} scale={[20, 3, 1]} />
        <Lightformer form="rect" intensity={1.2} color="#8E6BFF" position={[0, 12, -12]} scale={[30, 8, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#45C8F5" position={[12, 6, 6]} scale={[10, 10, 1]} />
        <Lightformer form="ring" intensity={1.4} color="#FF7AD9" position={[-6, 4, 10]} scale={6} />
      </Environment>
      <Spire />
      <RingGate />
      <Tower position={[42, 0, -96]} size={[14, 70, 14]} seed={3} />
      <Tower position={[-30, 0, -110]} size={[16, 54, 12]} seed={5} crown="#45C8F5" />
      <Tower position={[66, 0, -70]} size={[12, 40, 12]} seed={9} />
      <Tower position={[-58, 0, -72]} size={[13, 30, 16]} seed={13} crown="#F2C46B" />
      <Tower position={[-6, 0, -140]} size={[18, 44, 14]} seed={17} />
      <Skyline />
      <Walkway />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -60]}>
        <planeGeometry args={[600, 600]} />
        <MeshReflectorMaterial blur={[400, 120]} resolution={512} mixBlur={1} mixStrength={18} roughness={0.85} depthScale={1.1}
          minDepthThreshold={0.4} maxDepthThreshold={1.3} color="#0E1533" metalness={0.6} mirror={0.6} />
      </mesh>
      <Drift still={still} />
      <EffectComposer>
        <Bloom intensity={0.45} luminanceThreshold={0.7} luminanceSmoothing={0.2} mipmapBlur />
        <Noise opacity={0.03} premultiply />
        <Vignette offset={0.3} darkness={0.6} />
      </EffectComposer>
    </Canvas>
  );
}
