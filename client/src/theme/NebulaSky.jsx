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
      <div className="nebula-planet" />
      <canvas ref={canvasRef} className="nebula-stars" />
    </div>
  );
}
