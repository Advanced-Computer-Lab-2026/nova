import React, { useEffect, useState } from 'react';
import './App.css';
import AdvisorStudents from './AdvisorStudents.jsx';
import SchedulingPreferences from './SchedulingPreferences.jsx';
import { CoordinatorPreferenceLookup } from './StudentPreferencesView.jsx';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

async function request(path, token, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method: options.method || 'GET',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Something went wrong. Please try again.');
  return data;
}

const post = (path, body, token) => request(path, token, { method: 'POST', body });

function App() {
  const [session, setSession] = useState(() => {
    try { return JSON.parse(localStorage.getItem('novaSession')) || null; }
    catch { return null; }
  });
  const [view, setView] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [studentId, setStudentId] = useState('');
  const [candidates, setCandidates] = useState(null);
  const [dashboardError, setDashboardError] = useState('');

  useEffect(() => {
    if (!session?.token) return;
    Promise.all([
      request('/auth/me', session.token),
      request('/notifications', session.token)
    ]).then(([profileResult, notificationResult]) => {
      setProfile(profileResult.profile);
      setNotifications(notificationResult.notifications);
    }).catch(fetchError => setDashboardError(fetchError.message));
  }, [session?.token]);

  function moveTo(next) {
    setView(next);
    setMessage('');
    setError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');
    try {
      if (view === 'login') {
        const data = await post('/auth/login', { email, password });
        const nextSession = { token: data.token, user: data.user };
        localStorage.setItem('novaSession', JSON.stringify(nextSession));
        setSession(nextSession);
        setPassword('');
      } else if (view === 'request') {
        const data = await post('/auth/password-reset/request', { email });
        setMessage(data.message);
        setView('reset');
      } else {
        const data = await post('/auth/password-reset/confirm', { email, otp, newPassword });
        setMessage(data.message);
        setOtp('');
        setNewPassword('');
        setPassword('');
        setView('login');
      }
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    if (session?.token) {
      try { await post('/auth/logout', {}, session.token); } catch { /* Clear the local session even if the server is unavailable. */ }
    }
    localStorage.removeItem('novaSession');
    setSession(null);
    setEmail('');
    moveTo('login');
  }

  async function markNotificationRead(id) {
    try {
      await request(`/notifications/${id}/read`, session.token, { method: 'PATCH', body: {} });
      setNotifications(current => current.map(item => item._id === id ? { ...item, isRead: true } : item));
    } catch (fetchError) {
      setDashboardError(fetchError.message);
    }
  }

  async function loadCandidates(event) {
    event.preventDefault();
    setDashboardError('');
    setCandidates(null);
    try {
      const result = await request(`/advising-students/${encodeURIComponent(studentId.trim())}/mandatory-course-candidates`, session.token);
      setCandidates(result);
    } catch (fetchError) {
      setDashboardError(fetchError.message);
    }
  }

  if (session) {
    return (
      <main className="page-shell">
        <section className={session.user.role === 'advisor' ? 'auth-card dashboard-card wide' : 'auth-card dashboard-card'}>
          <div className="brand-mark" aria-hidden="true">N</div>
          <p className="eyebrow">Nova · University Schedule Management</p>
          <h1>Welcome, {profile?.fullName || session.user.fullName}</h1>
          <p className="subheading">Your account and notifications</p>
          {dashboardError && <div className="notice error" role="alert">{dashboardError}</div>}
          <section className="dashboard-section">
            <h2>My profile</h2>
            {profile ? <dl className="profile-grid">
              <dt>Full name</dt><dd>{profile.fullName}</dd>
              <dt>GUC email</dt><dd>{profile.email}</dd>
              <dt>Role</dt><dd>{profile.studentType || profile.role.replaceAll('_', ' ')}</dd>
              {profile.studentId && <><dt>Student ID</dt><dd>{profile.studentId}</dd></>}
              {profile.major && <><dt>Major</dt><dd>{profile.major}</dd></>}
              {profile.currentSemester && <><dt>Current semester</dt><dd>{profile.currentSemester}</dd></>}
              {profile.academicStanding && <><dt>Academic standing</dt><dd>{profile.academicStanding}</dd></>}
              {profile.assignedAdvisor && <><dt>Assigned advisor</dt><dd>{profile.assignedAdvisor.fullName} · {profile.assignedAdvisor.email}</dd></>}
              {profile.scheduleStatus && <><dt>Schedule status</dt><dd>{profile.scheduleStatus}</dd></>}
            </dl> : <p className="empty-state">Loading profile…</p>}
          </section>
          <section className="dashboard-section">
            <h2>Notifications <span className="count-pill">{notifications.filter(item => !item.isRead).length} new</span></h2>
            {notifications.length ? <ul className="notification-list">
              {notifications.map(item => <li className={item.isRead ? 'notification read' : 'notification'} key={item._id}>
                <div><strong>{item.title}</strong><p>{item.message}</p><small>{new Date(item.createdAt).toLocaleString()}</small></div>
                {!item.isRead && <button className="text-button read-button" onClick={() => markNotificationRead(item._id)}>Mark read</button>}
              </li>)}
            </ul> : <p className="empty-state">No notifications yet.</p>}
          </section>
          {session.user.role === 'advisor' && <AdvisorStudents token={session.token} request={request} />}
          {session.user.role === 'advising_student' && <SchedulingPreferences token={session.token} request={request} />}
          {session.user.role === 'coordinator' && <CoordinatorPreferenceLookup token={session.token} request={request} />}
          {['advisor', 'coordinator'].includes(session.user.role) && <section className="dashboard-section">
            <h2>Mandatory course candidates</h2>
            <p className="section-hint">Enter an advising student’s account ID to view failed and unattended courses.</p>
            <form className="lookup-form" onSubmit={loadCandidates}>
              <input aria-label="Advising student account ID" value={studentId} onChange={e => setStudentId(e.target.value)} placeholder="Student account ID" required />
              <button className="primary-button" type="submit">View courses</button>
            </form>
            {candidates && <div className="candidate-results">
              <p><strong>{candidates.student.fullName}</strong> · {candidates.student.email}</p>
              {candidates.candidates.length ? <ul className="candidate-list">{candidates.candidates.map(item => <li key={item.course._id}>
                <strong>{item.course.code}</strong> — {item.course.name} <span className="mandatory-tag">Mandatory</span>
                <small>{item.attempts.map(attempt => `${attempt.status} · ${attempt.academicYear}${attempt.season ? ` · ${attempt.season}` : ''}`).join('; ')}</small>
              </li>)}</ul> : <p className="empty-state">No failed or unattended courses found.</p>}
            </div>}
          </section>}
          <button className="primary-button logout-button" onClick={handleLogout}>Log out</button>
        </section>
      </main>
    );
  }

  return (
    <main className="page-shell">
      <section className="auth-card">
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

        <form onSubmit={handleSubmit}>
          {(view === 'login' || view === 'request') && (
            <label className="field">
              <span>GUC email</span>
              <input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@guc.edu.eg" required />
            </label>
          )}
          {view === 'login' && (
            <label className="field">
              <span>Password</span>
              <input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
            </label>
          )}
          {view === 'reset' && <>
            <label className="field">
              <span>One-time password</span>
              <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit code" required />
            </label>
            <label className="field">
              <span>New password</span>
              <input type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={e => setNewPassword(e.target.value)} required />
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
      </section>
      <footer>Secure access for GUC students and staff</footer>
    </main>
  );
}

export default App;
