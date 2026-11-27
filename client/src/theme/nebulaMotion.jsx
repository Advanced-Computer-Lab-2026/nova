// NOVA Nebula motion kit - client/src/theme/nebulaMotion.jsx
// Everyone imports animations from HERE so the whole site moves the same way.
import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion, animate } from 'motion/react';
import confetti from 'canvas-confetti';

export const ease = [0.22, 1, 0.36, 1];

// 1. Page transition: wrap each page's top-level content. Key = section id.
export function PageTransition({ id, children }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={id}
        initial={reduce ? false : { opacity: 0, y: 10, filter: 'blur(6px)' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
        exit={reduce ? undefined : { opacity: 0, y: -6, filter: 'blur(4px)' }}
        transition={{ duration: 0.28, ease }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

// 2. Staggered reveal for lists / table rows on FIRST load only (max 12 items animate).
export function StaggerList({ as = 'ul', children, className }) {
  const reduce = useReducedMotion();
  const Tag = motion[as];
  return (
    <Tag className={className} initial={reduce ? false : 'hidden'} animate="show"
      variants={{ show: { transition: { staggerChildren: 0.03 } } }}>
      {children}
    </Tag>
  );
}
export const staggerItem = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.32, ease } }
};

// 3. Spotlight: a soft light follows the cursor on a glass card (add class "nb-spotlight").
export function useSpotlight() {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const move = (event) => {
      const box = node.getBoundingClientRect();
      node.style.setProperty('--mx', `${event.clientX - box.left}px`);
      node.style.setProperty('--my', `${event.clientY - box.top}px`);
    };
    node.addEventListener('pointermove', move);
    return () => node.removeEventListener('pointermove', move);
  }, []);
  return ref;
}

// 4. Magnetic primary button: pulls up to 4px toward the cursor. Only for the ONE main action of a page.
export function MagneticButton({ children, className = 'primary-button', ...props }) {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const onMove = (event) => {
    if (reduce) return;
    const box = ref.current.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width - 0.5) * 8;
    const y = ((event.clientY - box.top) / box.height - 0.5) * 8;
    animate(ref.current, { x, y }, { duration: 0.2 });
  };
  const reset = () => animate(ref.current, { x: 0, y: 0 }, { type: 'spring', stiffness: 300, damping: 18 });
  return <button ref={ref} className={className} onPointerMove={onMove} onPointerLeave={reset} {...props}>{children}</button>;
}

// 5. Count-up for numbers (credit hours, totals, counts).
export function CountUp({ value, decimals = 0 }) {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) { ref.current.textContent = Number(value).toFixed(decimals); return undefined; }
    const controls = animate(0, Number(value) || 0, {
      duration: 0.9, ease,
      onUpdate: (latest) => { if (ref.current) ref.current.textContent = latest.toFixed(decimals); }
    });
    return () => controls.stop();
  }, [value, decimals, reduce]);
  return <span ref={ref}>{Number(value).toFixed(decimals)}</span>;
}

// 6. Celebrate: ONLY for big wins (schedule processed, payment completed, plan approved, account created).
export function celebrate() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  confetti({ particleCount: 90, spread: 70, startVelocity: 38, origin: { y: 0.3 },
    colors: ['#F2C14E', '#F7D77F', '#2F63B8', '#B9A4F2'] });
}

// 7. Expand/collapse panel with height animation (details rows, filters, accordions).
export function Expand({ open, children }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease }} style={{ overflow: 'hidden' }}>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
