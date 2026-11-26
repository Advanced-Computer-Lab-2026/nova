import React, { useEffect, useRef } from 'react';
import SkyPlanet from './realism/SkyPlanet.jsx';

// The Nebula sky: a fixed layer behind the whole app. Stars are drawn on a canvas and scintillate
// gently like real stars; the aurora ribbons and nebula clouds are CSS/SVG; Nova Prime is rendered
// (theme/realism/SkyPlanet.jsx).
// It never captures clicks, pauses when the tab is hidden, and stays still for reduced motion.
export default function NebulaSky() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    let stars = [];
    let frame = 0;

    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * ratio;
      canvas.height = window.innerHeight * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.round((window.innerWidth * window.innerHeight) / 5200);
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        size: Math.random() < 0.04 ? 1.1 + Math.random() * 0.6 : 0.3 + Math.random() ** 2 * 0.7,
        depth: 0.2 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2,
        speed: 0.3 + Math.random() * 0.9,
        // Star colours by temperature: mostly white, some blue, some warm.
        tint: (() => { const t = Math.random(); return t < 0.62 ? '234,242,255' : t < 0.8 ? '190,215,255' : t < 0.94 ? '255,226,196' : '255,196,170'; })()
      }));
    }

    function draw(time = 0) {
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;
      for (const star of stars) {
        const twinkle = reduceMotion ? 0.85 : 0.82 + 0.18 * Math.sin(time / 1000 * star.speed + star.phase);
        const x = star.x + pointer.x * star.depth * 14;
        const y = star.y + pointer.y * star.depth * 10;
        context.beginPath();
        context.fillStyle = `rgba(${star.tint},${(twinkle * (0.35 + star.depth * 0.65)).toFixed(3)})`;
        context.arc(x, y, star.size, 0, Math.PI * 2);
        context.fill();
        if (star.size > 1.1) {
          const halo = context.createRadialGradient(x, y, 0, x, y, star.size * 5);
          halo.addColorStop(0, `rgba(${star.tint},${(twinkle * 0.16).toFixed(3)})`);
          halo.addColorStop(1, `rgba(${star.tint},0)`);
          context.fillStyle = halo;
          context.beginPath();
          context.arc(x, y, star.size * 5, 0, Math.PI * 2);
          context.fill();
        }
      }
      if (!reduceMotion && !document.hidden) frame = requestAnimationFrame(draw);
    }

    function onPointer(event) {
      pointer.tx = event.clientX / window.innerWidth - 0.5;
      pointer.ty = event.clientY / window.innerHeight - 0.5;
    }
    function onVisibility() {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(draw);
    }

    resize();
    draw();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <div className="nebula-sky" aria-hidden="true">
      <div className="nebula-aurora nebula-aurora-one" />
      <div className="nebula-aurora nebula-aurora-two" />
      {/* Wispy nebula clouds: fractal noise tinted pink and violet (drawn once, drifts slowly). */}
      <svg className="nebula-clouds" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <filter id="nebula-cloud-noise" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.0016 0.0042" numOctaves="5" seed="7" />
            <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 2.4 -1.15" />
          </filter>
          <linearGradient id="nebula-cloud-tint" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7FE8FF" />
            <stop offset=".35" stopColor="#B79BFF" />
            <stop offset=".7" stopColor="#FF8AC6" />
            <stop offset="1" stopColor="#FFC29A" />
          </linearGradient>
          <mask id="nebula-cloud-mask"><rect width="1600" height="900" filter="url(#nebula-cloud-noise)" /></mask>
        </defs>
        <rect width="1600" height="900" fill="url(#nebula-cloud-tint)" mask="url(#nebula-cloud-mask)" />
      </svg>
      <SkyPlanet />
      <canvas ref={canvasRef} className="nebula-stars" />
    </div>
  );
}
