import React, { Suspense, lazy, useState } from 'react';
import { motion } from 'motion/react';
import { KeyRound, Lock, Mail } from 'lucide-react';
import { markIntroSeen, prefersReducedMotion, shouldPlayIntro } from '../../theme/intro/introSupport.js';
import './signIn.css';

// Sign-in, forgot-password and reset-password screen (Nova guide, Section 6). App.jsx keeps all the
// state and the handlers; this component only displays them. Split screen (my-notes/signin-preview.html):
// the campus photo on the left, the white sign-in card on the twilight sky on the right; phones show
// only the card. The 3D intro is loaded lazily, so three.js is only downloaded when it actually plays.
const NovaIntro = lazy(() => import('../../theme/intro/NovaIntro.jsx'));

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
  const [introPlaying, setIntroPlaying] = useState(shouldPlayIntro);

  function introDone() {
    markIntroSeen();
    setIntroPlaying(false);
  }

  return (
    <div className="signin-stage">
      {/* Left: the real campus photo with a navy overlay, a few stars, the logo and one line (hidden on phones). */}
      <aside className="signin-photo-side" role="img" aria-label="Students walking on the GUC campus">
        <div className="signin-brand"><StarMark /><div><b>NOVA</b><small>University</small></div></div>
        <p className="signin-tag">Your schedule,<br /><em>all in one place.</em></p>
      </aside>

      {/* Right: the white sign-in card on the app's twilight sky (its gold stars and nova star show here). */}
      <div className="signin-form-side">
        <motion.section
          className="signin-card"
          aria-labelledby="signin-title"
          initial={{ opacity: 0, y: 24 }}
          animate={introPlaying ? { opacity: 0, y: 24 } : { opacity: 1, y: 0 }}
          transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1], delay: 0.15 }}
        >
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
                <input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@guc.edu.eg" aria-describedby="signin-email-hint" required />
              </span>
              <small id="signin-email-hint">e.g. name@student.guc.edu.eg</small>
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

      {introPlaying && (
        <Suspense fallback={<div className="nova-intro is-loading" aria-hidden="true" />}>
          <NovaIntro onDone={introDone} />
        </Suspense>
      )}
    </div>
  );
}
