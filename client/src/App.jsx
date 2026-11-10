import React, { useEffect, useMemo, useState } from 'react';
import { apiRequest as authenticatedRequest, API_BASE_URL } from './api/apiClient.js';
import './styles.css';
import './App.css';
import SchedulePanel from './pages/schedule/SchedulePanel.jsx';
import StudentDirectory from './pages/students/StudentDirectory.jsx';
import AcademicRecordPanel from './pages/academic/AcademicRecordPanel.jsx';
import CourseOfferingPublication from './pages/admin/CourseOfferingPublication.jsx';
import RoleDashboard from './pages/advising/RoleDashboard.jsx';
import AdvisorStudents from './AdvisorStudents.jsx';
import SchedulingPreferences from './SchedulingPreferences.jsx';
import { CoordinatorPreferenceLookup } from './StudentPreferencesView.jsx';
import AcademicTermUpdate from './pages/admin/AcademicTermUpdate.jsx';
import AcademicTermForm from './pages/admin/AcademicTermForm.jsx';
import CourseOfferingsView from './pages/admin/CourseOfferingsView.jsx';
import CreateCourseOfferingPage from './pages/admin/CreateCourseOfferingPage.jsx';
import EditCourseOfferingPage from './pages/admin/EditCourseOfferingPage.jsx';
import CourseCatalogue from './pages/admin/CourseCatalogue.jsx';
import UserAccounts from './pages/admin/UserAccounts.jsx';
import StudentWallet from './pages/advising/StudentWallet.jsx';
import ScheduleTemplates from './pages/coordinator/ScheduleTemplates.jsx';
import AssignStudentGroup from './pages/coordinator/AssignStudentGroup.jsx';
import ScheduleActivityHistory from './pages/advising/ScheduleActivityHistory.jsx';
import CalendarSettings from './pages/advising/CalendarSettings.jsx';

async function request(path, token, options = {}) {
  return authenticatedRequest(path, {
    method: options.method || 'GET', body: options.body, token
  });
}

const post = (path, body, token) => request(path, token, { method: 'POST', body });

function App() {
  const [accountStatusVersion, setAccountStatusVersion] = useState(0);
  const [session, setSession] = useState(() => {
    try { return JSON.parse(localStorage.getItem('novaSession')) || null; }
    catch { return null; }
  });
  const [view, setView] = useState('login');
  const [activeSection, setActiveSection] = useState('dashboard');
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
  const [status, setStatus] = useState({ ok: false, message: 'Checking backend...' });

  const sessionRole = session?.user?.role;
  const navigation = useMemo(() => {
    const items = [{ id: 'dashboard', label: 'Dashboard' }];
    if (['coordinator', 'administrator'].includes(sessionRole)) items.push({ id: 'students', label: 'Students' }, { id: 'schedule-history', label: 'Schedule History' });
    if (sessionRole) items.push({ id: 'schedule', label: 'My Schedule' });
    if (['normal_student', 'advising_student'].includes(sessionRole)) items.push({ id: 'calendar', label: 'Calendar' });
    if (sessionRole === 'coordinator') items.push({ id: 'templates', label: 'Schedule Templates' }, { id: 'assignments', label: 'Assign Groups' });
    if (['advising_student', 'coordinator'].includes(sessionRole)) items.push({ id: 'preferences', label: 'Preferences' });
    if (['coordinator', 'advisor', 'advising_student'].includes(sessionRole)) items.push({ id: 'advising', label: 'Advising' });
    if (sessionRole === 'administrator') items.push(
      { id: 'accounts', label: 'User Accounts' },
      { id: 'terms', label: 'Academic Terms' },
      { id: 'catalogue', label: 'Course Catalogue' },
      { id: 'offerings', label: 'Course Offerings' }
    );
    return items;
  }, [sessionRole]);

  useEffect(() => {
    authenticatedRequest('/health')
      .then((healthResponse) => setStatus({
        ok: true,
        message: `${healthResponse.status}: ${healthResponse.message}`
      }))
      .catch(() => setStatus({ ok: false, message: 'Backend unavailable.' }));
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      localStorage.removeItem('novaSession');
      setSession(null);
      setPassword('');
      setError('Your session has expired. Sign in again to continue.');
      setView('login');
    };
    window.addEventListener('nova:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('nova:unauthorized', handleUnauthorized);
  }, []);

  useEffect(() => {
    if (!session?.user) return;
    setActiveSection('dashboard');
    setProfile(session.user);
    setNotifications([]);
    Promise.all([request('/me', session.token), request('/notifications', session.token)])
      .then(([profileResult, notificationResult]) => {
        setProfile(profileResult.profile);
        setNotifications(notificationResult.notifications || []);
      })
      .catch(fetchError => setDashboardError(fetchError.message));
    setDashboardError('');
  }, [session]);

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
      try { await post('/auth/logout', {}, session.token); } catch { /* Clear local session if the server is unavailable. */ }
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

  return (
    <div className="app-shell">
      <header className="topbar">
        <h1>Nova · University Schedule Management</h1>
        <div className="topbar-actions">
          <span className={`status ${status.ok ? 'good' : 'bad'}`} role="status">{status.message}</span>
          {session && <><span className="user-chip">{session.user.fullName} · {session.user.role.replaceAll('_', ' ')}</span><button className="header-logout" onClick={handleLogout}>Log out</button></>}
        </div>
      </header>

      <main className="container">
        {session && <nav className="app-navigation" aria-label="Main navigation">{navigation.map(item => <button key={item.id} type="button" className={activeSection === item.id ? 'is-active' : ''} onClick={() => setActiveSection(item.id)}>{item.label}</button>)}</nav>}

        {session && activeSection === 'dashboard' ? (
          <section className={session.user.role === 'advisor' ? 'auth-card dashboard-card wide' : 'auth-card dashboard-card'} style={{ margin: '0 auto 1.5rem' }}>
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
                {profile.studentType && <>
                  {profile.studentId && <><dt>Student ID</dt><dd>{profile.studentId}</dd></>}
                  {profile.major && <><dt>Major</dt><dd>{profile.major}</dd></>}
                  {profile.currentSemester && <><dt>Current semester</dt><dd>{profile.currentSemester}</dd></>}
                  {profile.academicStanding && <><dt>Academic standing</dt><dd>{profile.academicStanding}</dd></>}
                  {profile.assignedAdvisor && <><dt>Assigned advisor</dt><dd>{profile.assignedAdvisor.fullName} · {profile.assignedAdvisor.email}</dd></>}
                  <dt>Schedule status</dt><dd>{profile.scheduleStatus || 'Not Started'}</dd>
                  {profile.blockingStep && <><dt>Next step</dt><dd>{profile.blockingStep}</dd></>}
                </>}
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
            {['advisor', 'coordinator'].includes(session.user.role) && <section className="dashboard-section">
              <h2>Mandatory course candidates</h2>
              <p className="section-hint">Enter an advising student&apos;s student ID or account ID to view failed and unattended courses.</p>
              <form className="lookup-form" onSubmit={loadCandidates}>
                <input aria-label="Advising student ID or account ID" value={studentId} onChange={event => setStudentId(event.target.value)} placeholder="Student ID or account ID" required />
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
          </section>
        ) : !session ? (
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
            <form onSubmit={handleSubmit}>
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
        ) : null}

        {session && activeSection === 'advising' && <>
          <RoleDashboard session={session} />
          {session.user.role === 'advisor' && <AdvisorStudents token={session.token} request={request} />}
        </>}

        {session?.user?.role === 'advising_student' && activeSection === 'advising' && <AcademicRecordPanel token={session.token} title="My academic history" card />}

        {session && activeSection === 'schedule' && <SchedulePanel session={session} />}
        {['normal_student', 'advising_student'].includes(sessionRole) && activeSection === 'calendar' && <CalendarSettings token={session.token} />}
        {['coordinator', 'administrator'].includes(sessionRole) && activeSection === 'schedule-history' && <ScheduleActivityHistory token={session.token} />}
        {session?.user?.role === 'coordinator' && activeSection === 'templates' && <ScheduleTemplates session={session} />}
        {session?.user?.role === 'coordinator' && activeSection === 'assignments' && <AssignStudentGroup session={session} />}

        {session?.user?.role === 'advising_student' && (
          <StudentWallet token={session.token} />
        )}

        {['coordinator', 'administrator'].includes(session?.user?.role) && activeSection === 'students' && (
          <StudentDirectory
            session={session}
            accountStatusVersion={accountStatusVersion}
          />
        )}

        {session?.user?.role === 'administrator' && activeSection === 'accounts' && (
          <UserAccounts
            session={session}
            onAccountChange={user => {
              setAccountStatusVersion(version => version + 1);
              if (user._id === session.user.id && !user.isActive) {
                localStorage.removeItem('novaSession');
                setSession(null);
                setView('login');
              }
            }}
          />
        )}

        {session?.user?.role === 'administrator' && activeSection === 'terms' && (
          <section className="panel-grid">
            <AcademicTermForm session={session} />
            <AcademicTermUpdate session={session} />
          </section>
        )}

        {session?.user?.role === 'administrator' && activeSection === 'catalogue' && <CourseCatalogue session={session} />}

        {session?.user?.role === 'administrator' && activeSection === 'offerings' && (
          <section className="panel-grid">
            <CreateCourseOfferingPage session={session} />
            <EditCourseOfferingPage session={session} />
            <CourseOfferingPublication session={session} />
            <CourseOfferingsView session={session} />
          </section>
        )}

        {session?.user?.role === 'advising_student' && activeSection === 'preferences' && <SchedulingPreferences token={session.token} request={request} />}
        {session?.user?.role === 'coordinator' && activeSection === 'preferences' && <CoordinatorPreferenceLookup token={session.token} request={request} />}

      </main>
    </div>
  );
}

export default App;
