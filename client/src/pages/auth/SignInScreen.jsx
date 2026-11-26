import React, { Suspense, lazy, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import CampusIllustration from '../dashboard/CampusIllustration.jsx';
import { hasWebGL, markIntroSeen, prefersReducedMotion, shouldPlayIntro } from '../../theme/intro/introSupport.js';
import './signIn.css';

// Sign-in, forgot-password and reset-password screen (Nova guide, Section 6). App.jsx keeps all the
// state and the handlers; this component only displays them. The 3D intro is loaded lazily, so
// three.js is only downloaded here, and only when the intro actually plays.
const NovaIntro = lazy(() => import('../../theme/intro/NovaIntro.jsx'));
// The campus at dusk in real-time 3D; the flat drawing stays as the fallback without WebGL.
const CampusScene = lazy(() => import('./CampusScene.jsx'));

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

function PlanetMark() {
  return (
    <svg className="signin-planet-mark" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <defs><linearGradient id="signin-mark" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9EF5E6" /><stop offset="1" stopColor="#B9A6FF" /></linearGradient></defs>
      <circle cx="20" cy="20" r="10" fill="url(#signin-mark)" />
      <ellipse cx="20" cy="20" rx="18" ry="5.5" fill="none" stroke="#FFB48A" strokeWidth="2" transform="rotate(-20 20 20)" />
    </svg>
  );
}

export default function SignInScreen({
  view, email, setEmail, password, setPassword, otp, setOtp, newPassword, setNewPassword,
  message, error, busy, onSubmit, moveTo
}) {
  const [introPlaying, setIntroPlaying] = useState(shouldPlayIntro);
  const [webgl] = useState(hasWebGL);
  // The campus is prepared (shaders compiled, one frame drawn) at the start, so nothing freezes later,
  // but it only animates once the intro descends into the atmosphere: one moving 3D scene at a time.
  const [campusReady, setCampusReady] = useState(() => !shouldPlayIntro());

  function introDone() {
    markIntroSeen();
    setCampusReady(true);
    setIntroPlaying(false);
  }

  return (
    <div className="signin-stage">
      <div className="signin-backdrop" aria-hidden="true">
        {webgl ? (
          <Suspense fallback={null}><CampusScene active={campusReady} /></Suspense>
        ) : (
          <CampusIllustration />
        )}
        <div className="signin-shade" />
      </div>

      <div className="signin-layout">
        <motion.div
          className="signin-hero"
          initial={{ opacity: 0, x: -24 }}
          animate={introPlaying ? { opacity: 0, x: -24 } : { opacity: 1, x: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1], delay: 0.1 }}
        >
          <p className="signin-kicker">Welcome to Nova Prime</p>
          <p className="signin-wordmark">NOVA</p>
          <p className="signin-university">University</p>
          <p className="signin-tagline">Your next chapter awaits.</p>
          <p className="signin-sub">Learn. Connect. Make an impact.</p>
        </motion.div>

        <motion.section
          className="auth-card signin-card nb-aurora-border"
          initial={{ opacity: 0, y: 24 }}
          animate={introPlaying ? { opacity: 0, y: 24 } : { opacity: 1, y: 0 }}
          transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1], delay: 0.25 }}
        >
          <div className="signin-card-brand"><PlanetMark /><span>Nova University</span></div>
          <p className="eyebrow">Nova · University Schedule Management</p>
          <h1>{view === 'login' ? 'Welcome back' : view === 'request' ? 'Reset your password' : 'Enter your code'}</h1>
          <p className="subheading">
            {view === 'login' && 'Sign in with your GUC account to continue.'}
            {view === 'request' && 'We’ll email a one-time password to your GUC email address.'}
            {view === 'reset' && <>Enter the six-digit code sent to <strong>{email}</strong>.</>}
          </p>
          {message && <div className="notice success" role="status">{message}</div>}
          {error && <div className="notice error" role="alert">{error}</div>}
          <form onSubmit={onSubmit}>
            {(view === 'login' || view === 'request') && <label className="field signin-field">
              <span>GUC email</span>
              <span className="signin-input"><Mail size={16} strokeWidth={1.75} aria-hidden="true" />
                <input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@guc.edu.eg" required />
              </span>
            </label>}
            {view === 'login' && <label className="field signin-field">
              <span>Password</span>
              <span className="signin-input"><Lock size={16} strokeWidth={1.75} aria-hidden="true" />
                <input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required />
              </span>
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
                  <input type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} required />
                </span>
                <small>Use at least 8 characters.</small>
              </label>
            </>}
            <button className="primary-button signin-submit" type="submit" disabled={busy}>
              {busy && <span className="signin-spinner" aria-hidden="true" />}
              {busy ? 'Please wait…' : view === 'login' ? 'Sign in' : view === 'request' ? 'Send one-time password' : 'Reset password'}
              {!busy && <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />}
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
          <p className="no-signup">Accounts are provided by the university. Sign-up is not available.</p>
          <footer><ShieldCheck size={14} strokeWidth={1.75} aria-hidden="true" /> Secure access for GUC students and staff</footer>
        </motion.section>
      </div>

      {introPlaying && (
        <Suspense fallback={<div className="nova-intro is-loading" aria-hidden="true" />}>
          <NovaIntro onDone={introDone} onLanding={() => setCampusReady(true)} />
        </Suspense>
      )}
    </div>
  );
}
