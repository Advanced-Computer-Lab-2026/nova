import React from 'react';

// Sign-in, forgot-password and reset-password screen, MOVED unchanged out of App.jsx by the Nebula
// foundation. Farah owns its design and the intro (Nebula guide, Section 6). App.jsx keeps all the
// state and the handlers; this component only displays them.

// The logout "lift-off" animation (Section 6). App.jsx awaits it at the start of handleLogout.
// Farah fills it in; until then it finishes at once.
export async function liftOff() {}

export default function SignInScreen({
  view, email, setEmail, password, setPassword, otp, setOtp, newPassword, setNewPassword,
  message, error, busy, onSubmit, moveTo
}) {
  return (
    <section className="auth-card" style={{ margin: '0 auto 1.5rem' }}>
      <div className="brand-mark" aria-hidden="true">N</div>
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
        {(view === 'login' || view === 'request') && <label className="field">
          <span>GUC email</span>
          <input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@guc.edu.eg" required />
        </label>}
        {view === 'login' && <label className="field">
          <span>Password</span>
          <input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required />
        </label>}
        {view === 'reset' && <>
          <label className="field">
            <span>One-time password</span>
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit code" required />
          </label>
          <label className="field">
            <span>New password</span>
            <input type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={event => setNewPassword(event.target.value)} required />
            <small>Use at least 8 characters.</small>
          </label>
        </>}
        <button className="primary-button" type="submit" disabled={busy}>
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
      <p className="no-signup">Accounts are provided by the university. Sign-up is not available.</p>
      <footer>Secure access for GUC students and staff</footer>
    </section>
  );
}
