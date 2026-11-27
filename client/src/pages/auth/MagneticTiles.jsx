import React, { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../../theme/intro/introSupport.js';

// The floating "magnetic" tiles on the left side of the sign-in screen (decoration only).
// On load the tiles fly in from a loose scatter and settle around the word NOVA (about 1.4 s).
// After that each tile floats on its own and is pushed away when the mouse comes near; a spring
// brings it back home. Everything is moved with CSS transforms from one requestAnimationFrame loop,
// so React never re-renders while it runs. Reduced motion: the tiles just sit still.

// x, y: the tile's home (percent of the panel); s: size in px at a 620px wide panel; r: resting tilt.
const TILES = [
  { x: 22, y: 42, s: 78, r: -6, kind: 'letter', text: 'N' },
  { x: 40, y: 46, s: 72, r: 4, kind: 'letter', text: 'O' },
  { x: 58, y: 41, s: 78, r: -3, kind: 'letter', text: 'V' },
  { x: 76, y: 45, s: 72, r: 6, kind: 'letter', text: 'A' },
  { x: 15, y: 24, s: 48, r: 10, kind: 'gold', symbol: 'star' },
  { x: 85, y: 25, s: 42, r: -12, kind: 'navy', symbol: 'star' },
  { x: 33, y: 27, s: 30, r: 18, kind: 'lavender', symbol: 'ring' },
  { x: 63, y: 21, s: 24, r: -8, kind: 'glass' },
  { x: 49, y: 64, s: 46, r: -10, kind: 'blue', symbol: 'diamond' },
  { x: 87, y: 63, s: 34, r: 14, kind: 'lavender', symbol: 'plus' },
  { x: 17, y: 63, s: 28, r: 22, kind: 'gold' },
  { x: 70, y: 70, s: 52, r: 8, kind: 'glass', symbol: 'ring' },
  { x: 93, y: 45, s: 22, r: -18, kind: 'navy' },
  { x: 33, y: 73, s: 30, r: -14, kind: 'lavender' },
  { x: 7, y: 47, s: 20, r: 12, kind: 'glass' },
  { x: 59, y: 30, s: 20, r: 26, kind: 'gold' },
];

const INTRO_MS = 1400;
const REACH = 170;   // px: how close the cursor must be before a tile moves
const PUSH = 78;     // px: the furthest a tile is pushed
const SPRING = 0.075;
const DAMPING = 0.82;

function Symbol({ name }) {
  if (name === 'star') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 0 L12 8 L20 10 L12 12 L10 20 L8 12 L0 10 L8 8 Z" /></svg>;
  if (name === 'diamond') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3 L17 10 L10 17 L3 10 Z" /></svg>;
  if (name === 'plus') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8.5 3h3v5.5H17v3h-5.5V17h-3v-5.5H3v-3h5.5z" /></svg>;
  if (name === 'ring') return <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="5.5" fill="none" strokeWidth="2.4" /></svg>;
  return null;
}

function MagneticTiles() {
  const fieldRef = useRef(null);
  const tileRefs = useRef([]);

  useEffect(() => {
    const field = fieldRef.current;
    const panel = field?.parentElement;
    if (!field || !panel) return undefined;
    const reduced = prefersReducedMotion();
    const finePointer = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? true;

    let width = 0;
    let height = 0;
    let scale = 1;
    const state = TILES.map((tile, index) => ({
      x: 0, y: 0, vx: 0, vy: 0,
      // The scatter each tile flies in from (fixed per tile so it looks composed, not random).
      sx: Math.cos(index * 2.4) * (90 + (index % 4) * 30),
      sy: Math.sin(index * 2.4) * (70 + (index % 3) * 30),
      sr: (index % 2 ? 1 : -1) * (18 + (index % 5) * 6),
      phase: index * 1.7,
      speed: 0.00055 + (index % 5) * 0.00012,
    }));
    const cursor = { x: 0, y: 0, active: false };

    function measure() {
      const box = field.getBoundingClientRect();
      width = box.width;
      height = box.height;
      scale = Math.min(1.25, Math.max(0.7, width / 620));
      field.style.setProperty('--tile-scale', scale.toFixed(3));
    }

    function place(tile, el, dx, dy, tilt, lift, opacity) {
      el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) rotate(${(tile.r + tilt).toFixed(2)}deg) scale(${lift.toFixed(4)})`;
      if (opacity !== undefined) el.style.opacity = opacity;
    }

    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(field);

    if (reduced) {
      TILES.forEach((tile, i) => tileRefs.current[i] && place(tile, tileRefs.current[i], 0, 0, 0, 1, 1));
      return () => resize.disconnect();
    }

    function onMove(event) {
      const box = field.getBoundingClientRect();
      cursor.x = event.clientX - box.left;
      cursor.y = event.clientY - box.top;
      cursor.active = true;
      field.style.setProperty('--light-x', `${cursor.x}px`);
      field.style.setProperty('--light-y', `${cursor.y}px`);
      field.classList.add('is-lit');
    }
    function onLeave() {
      cursor.active = false;
      field.classList.remove('is-lit');
    }
    if (finePointer) {
      panel.addEventListener('pointermove', onMove);
      panel.addEventListener('pointerleave', onLeave);
    }

    const start = performance.now();
    let frame = 0;
    function tick(now) {
      const intro = Math.min(1, (now - start) / INTRO_MS);
      const eased = 1 - Math.pow(1 - intro, 4);
      TILES.forEach((tile, i) => {
        const el = tileRefs.current[i];
        if (!el) return;
        const s = state[i];
        const t = now * s.speed + s.phase;
        // Gentle independent float.
        let targetX = Math.sin(t) * 6 * scale;
        let targetY = Math.cos(t * 0.8) * 8 * scale;
        let push = 0;
        if (cursor.active) {
          const cx = (tile.x / 100) * width + s.x;
          const cy = (tile.y / 100) * height + s.y;
          const dx = cx - cursor.x;
          const dy = cy - cursor.y;
          const distance = Math.hypot(dx, dy) || 1;
          const reach = REACH * scale;
          if (distance < reach) {
            push = Math.pow(1 - distance / reach, 2);
            targetX += (dx / distance) * PUSH * scale * push;
            targetY += (dy / distance) * PUSH * scale * push;
          }
          // Shadow falls away from the cursor light.
          el.style.setProperty('--shadow-x', `${Math.max(-14, Math.min(14, dx / 18)).toFixed(1)}px`);
          el.style.setProperty('--shadow-y', `${Math.max(-6, Math.min(20, dy / 18 + 8)).toFixed(1)}px`);
          el.style.setProperty('--gloss-x', `${Math.max(0, Math.min(100, 50 - dx / 3)).toFixed(0)}%`);
          el.style.setProperty('--gloss-y', `${Math.max(0, Math.min(100, 50 - dy / 3)).toFixed(0)}%`);
        }
        // Spring toward the target (smooth, barely any overshoot).
        s.vx = (s.vx + (targetX - s.x) * SPRING) * DAMPING;
        s.vy = (s.vy + (targetY - s.y) * SPRING) * DAMPING;
        s.x += s.vx;
        s.y += s.vy;
        const tilt = s.vx * 0.9 + Math.sin(t * 0.6) * 1.5;
        const lift = 1 + push * 0.06;
        if (intro < 1) {
          const left = 1 - eased;
          place(tile, el, s.x + s.sx * left, s.y + s.sy * left, tilt + s.sr * left, lift * (1 - 0.25 * left), Math.min(1, intro * 1.8));
        } else {
          place(tile, el, s.x, s.y, tilt, lift, 1);
        }
      });
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);

    function onVisibility() {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(tick);
    }
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      panel.removeEventListener('pointermove', onMove);
      panel.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  // A small light pulse where the tile was clicked.
  function pulse(event) {
    const tile = event.currentTarget;
    const box = tile.getBoundingClientRect();
    const ring = document.createElement('span');
    ring.className = 'mt-pulse';
    ring.style.left = `${event.clientX - box.left}px`;
    ring.style.top = `${event.clientY - box.top}px`;
    tile.appendChild(ring);
    ring.addEventListener('animationend', () => ring.remove(), { once: true });
  }

  return (
    <div className="mt-field" ref={fieldRef} aria-hidden="true">
      {TILES.map((tile, i) => (
        <div
          key={i}
          ref={el => { tileRefs.current[i] = el; }}
          className={`mt-tile mt-kind-${tile.kind}`}
          style={{ left: `${tile.x}%`, top: `${tile.y}%`, '--size': tile.s, opacity: 0 }}
          onPointerDown={pulse}
        >
          {tile.text ? <span className="mt-letter">{tile.text}</span> : tile.symbol && <Symbol name={tile.symbol} />}
        </div>
      ))}
    </div>
  );
}

export default React.memo(MagneticTiles);
