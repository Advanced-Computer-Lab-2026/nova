// When the sign-in intro may play: once per browser session, never with reduced motion or without WebGL.
const SEEN_KEY = 'nova-intro-seen';

export function introAlreadySeen() {
  try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch { return true; }
}

export function markIntroSeen() {
  try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* private mode: just don't replay */ }
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function hasWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function shouldPlayIntro() {
  return !introAlreadySeen() && !prefersReducedMotion() && hasWebGL();
}
