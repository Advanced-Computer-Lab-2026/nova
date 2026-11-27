import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Eye, EyeOff, KeyRound, Lock, Mail } from 'lucide-react';
import { prefersReducedMotion } from '../../theme/intro/introSupport.js';
import CampusDepthPhoto from './CampusDepthPhoto.jsx';
import './signIn.css';

// Sign-in, forgot-password and reset-password screen (Nova guide, Section 6). App.jsx keeps all the
// state and the handlers; this component only displays them. The campus photo fills the page and moves
// with real depth as the mouse moves (CampusDepthPhoto); the glass card sits in the middle; phones show only the card.

// The logout "lift-off": the workspace pulls away into the stars before the sign-in screen returns.
// App.jsx awaits it at the start of handleLogout.
export async function liftOff() {
  if (prefersReducedMotion()) return;
  const shell = document.querySelector('.app-shell');
  if (!shell?.animate) return;
  const veil = document.createElement('div');
  veil.className = 'liftoff-veil';
  document.body.appendChild(veil);
  const leaving = shell.animate(
    [{ transform: 'none', filter: 'none', opacity: 1 }, { transform: 'scale(.82) translateY(-6%)', filter: 'blur(8px)', opacity: 0 }],
    { duration: 800, easing: 'cubic-bezier(.6, 0, .8, .2)', fill: 'forwards' }
  );
  veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 800, easing: 'ease-in', fill: 'forwards' });
  await leaving.finished.catch(() => {});
  // After the sign-out renders, uncover the sign-in screen.
  window.setTimeout(() => {
    leaving.cancel();
    veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, easing: 'ease-out', fill: 'forwards' }).finished
      .catch(() => {}).finally(() => veil.remove());
  }, 60);
}

// The gold 4-point "nova" star (the app logo).
function StarMark({ size = 28 }) {
  return (
    <svg className="signin-star-mark" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M10 0 L12 8 L20 10 L12 12 L10 20 L8 12 L0 10 L8 8 Z" />
    </svg>
  );
}

export default function SignInScreen({
  view, email, setEmail, password, setPassword, otp, setOtp, newPassword, setNewPassword,
  message, error, busy, onSubmit, moveTo
}) {
  // The logo and line drift very slightly with the mouse (the photo's depth is in CampusDepthPhoto).
  const stageRef = useRef(null);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || prefersReducedMotion() || !window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return undefined;
    let frame = 0;
    function onMove(event) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        stage.style.setProperty('--px', ((event.clientX / window.innerWidth) * 2 - 1).toFixed(3));
        stage.style.setProperty('--py', ((event.clientY / window.innerHeight) * 2 - 1).toFixed(3));
      });
    }
    function onLeave() { stage.style.setProperty('--px', '0'); stage.style.setProperty('--py', '0'); }
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerleave', onLeave);
    return () => { cancelAnimationFrame(frame); stage.removeEventListener('pointermove', onMove); stage.removeEventListener('pointerleave', onLeave); };
  }, []);
  // Show/hide the password, and warn when Caps Lock is on (both help avoid typing mistakes).
  const [showPassword, setShowPassword] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  function checkCaps(event) { setCapsOn(Boolean(event.getModifierState?.('CapsLock'))); }
  const passwordType = showPassword ? 'text' : 'password';
  const eye = (
    <button type="button" className="signin-eye" onClick={() => setShowPassword(shown => !shown)}
      aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>
      {showPassword ? <EyeOff size={17} strokeWidth={1.75} aria-hidden="true" /> : <Eye size={17} strokeWidth={1.75} aria-hidden="true" />}
    </button>
  );
  const capsWarning = capsOn && <small className="signin-caps" role="status">Caps Lock is on.</small>;
  // The card's star makes a quarter turn for every character typed (a 4-point star always lands upright).
  const typed = (email?.length || 0) + (password?.length || 0) + (otp?.length || 0) + (newPassword?.length || 0);

  return (
    <div className="signin-stage" ref={stageRef}>
      {/* The campus photo across the whole page, with the logo and one line (hidden on phones). */}
      <aside className="signin-photo-side" role="img" aria-label="Students walking on the GUC campus">
        <CampusDepthPhoto />
        <div className="signin-brand"><StarMark /><div><b>NOVA</b></div></div>
        <p className="signin-tag">Everything your <em>semester</em> needs.</p>
      </aside>

      {/* The glass sign-in card, centered over the photo. */}
      <div className="signin-form-side">
        <motion.section
          className="signin-card"
          aria-labelledby="signin-title"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1], delay: 0.15 }}
        >
          <span className={`signin-card-star${busy ? ' is-busy' : ''}`} style={{ '--turn': `${typed * 90}deg` }} aria-hidden="true"><StarMark size={22} /></span>
          <div className="signin-mobile-brand"><StarMark size={20} /><span>NOVA</span></div>
          <h1 id="signin-title">{view === 'login' ? 'Sign in' : view === 'request' ? 'Reset your password' : 'Enter your code'}</h1>
          <p className="signin-lead">
            {view === 'login' && 'Use your GUC account.'}
            {view === 'request' && 'We’ll email a one-time password to your GUC email address.'}
            {view === 'reset' && <>Enter the six-digit code sent to <strong>{email}</strong>.</>}
          </p>
          {message && <div className="notice success" role="status">{message}</div>}
          {error && <div className="notice error" role="alert">{error}</div>}
          <form onSubmit={onSubmit}>
            {(view === 'login' || view === 'request') && <label className="field signin-field">
              <span>GUC email</span>
              <span className="signin-input"><Mail size={16} strokeWidth={1.75} aria-hidden="true" />
                <input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@student.guc.edu.eg" required />
              </span>
            </label>}
            {view === 'login' && <label className="field signin-field">
              <span>Password</span>
              <span className="signin-input"><Lock size={16} strokeWidth={1.75} aria-hidden="true" />
                <input type={passwordType} autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} onKeyDown={checkCaps} onKeyUp={checkCaps} required />
                {eye}
              </span>
              {capsWarning}
            </label>}
            {view === 'reset' && <>
              <label className="field signin-field">
                <span>One-time password</span>
                <span className="signin-input"><KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
                  <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit code" required />
                </span>
              </label>
              <label className="field signin-field">
                <span>New password</span>
                <span className="signin-input"><Lock size={16} strokeWidth={1.75} aria-hidden="true" />
                  <input type={passwordType} autoComplete="new-password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} onKeyDown={checkCaps} onKeyUp={checkCaps} required />
                  {eye}
                </span>
                {capsWarning}
                <small>Use at least 8 characters.</small>
              </label>
            </>}
            <button className="primary-button signin-submit" type="submit" disabled={busy}>
              {busy && <span className="signin-spinner" aria-hidden="true" />}
              {busy ? 'Please wait…' : view === 'login' ? 'Sign in' : view === 'request' ? 'Send one-time password' : 'Reset password'}
            </button>
          </form>
          <div className="secondary-actions">
            {view === 'login' && <button className="text-button" onClick={() => moveTo('request')}>Forgot password?</button>}
            {view === 'request' && <button className="text-button" onClick={() => moveTo('login')}>Back to sign in</button>}
            {view === 'reset' && <>
              <button className="text-button" onClick={() => { setOtp(''); moveTo('request'); }}>Request a new code</button>
              <button className="text-button muted-link" onClick={() => moveTo('login')}>Back to sign in</button>
            </>}
          </div>
          <p className="no-signup">Accounts are provided by the university.</p>
        </motion.section>
      </div>

    </div>
  );
}
