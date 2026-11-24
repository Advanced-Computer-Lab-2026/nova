import React, { useEffect, useRef } from 'react';

// The Nebula sky: a fixed layer behind the whole app. Stars are drawn on a canvas and twinkle;
// the aurora ribbons and the planet rim are pure CSS (see nebula.css, .nebula-sky).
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
        size: Math.random() < 0.08 ? 1.6 + Math.random() : 0.4 + Math.random() * 0.9,
        depth: 0.2 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2,
        speed: 0.4 + Math.random() * 1.4,
        tint: Math.random() < 0.18 ? '142,107,255' : Math.random() < 0.3 ? '69,200,245' : '234,242,255'
      }));
    }

    function draw(time = 0) {
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;
      for (const star of stars) {
        const twinkle = reduceMotion ? 0.8 : 0.55 + 0.45 * Math.sin(time / 1000 * star.speed + star.phase);
        const x = star.x + pointer.x * star.depth * 14;
        const y = star.y + pointer.y * star.depth * 10;
        context.beginPath();
        context.fillStyle = `rgba(${star.tint},${(twinkle * (0.35 + star.depth * 0.65)).toFixed(3)})`;
        context.arc(x, y, star.size, 0, Math.PI * 2);
        context.fill();
        if (star.size > 1.5) {
          context.fillStyle = `rgba(${star.tint},${(twinkle * 0.12).toFixed(3)})`;
          context.beginPath();
          context.arc(x, y, star.size * 4, 0, Math.PI * 2);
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
      <div className="nebula-planet" />
      {/* Light trails along the horizon, like reflections on a wet plaza. */}
      <svg className="nebula-trails" viewBox="0 0 1600 300" preserveAspectRatio="none">
        <defs>
          <linearGradient id="nebula-trail" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#FF8AC6" stopOpacity="0" />
            <stop offset=".35" stopColor="#FF9ACB" />
            <stop offset=".7" stopColor="#FFC98F" />
            <stop offset="1" stopColor="#FFC98F" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M-40 250 C 380 150, 900 120, 1640 210" />
        <path d="M-40 290 C 420 190, 1000 170, 1640 260" />
        <path d="M200 300 C 640 230, 1120 220, 1640 290" />
      </svg>
      <canvas ref={canvasRef} className="nebula-stars" />
      <span className="nebula-shooting-star" />
      <span className="nebula-shooting-star is-late" />
    </div>
  );
}
