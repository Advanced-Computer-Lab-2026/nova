import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest as authenticatedRequest } from './api/apiClient.js';
import './styles.css';
import './App.css';
import SchedulePanel from './pages/schedule/SchedulePanel.jsx';
import StudentDirectory from './pages/students/StudentDirectory.jsx';
import AcademicRecordPanel from './pages/academic/AcademicRecordPanel.jsx';
import CourseOfferingPublication from './pages/admin/CourseOfferingPublication.jsx';
import CourseOfferingsPage from './pages/admin/CourseOfferingsPage.jsx';
import RoleDashboard from './pages/advising/RoleDashboard.jsx';
import AdvisorStudents from './AdvisorStudents.jsx';
import SchedulingPreferences from './SchedulingPreferences.jsx';
import { CoordinatorPreferenceLookup } from './StudentPreferencesView.jsx';
import MandatoryRemovalRequests from './pages/coordinator/MandatoryRemovalRequests.jsx';
import AcademicTerms from './pages/admin/AcademicTerms.jsx';
import CreateCourseOfferingPage from './pages/admin/CreateCourseOfferingPage.jsx';
import EditCourseOfferingPage from './pages/admin/EditCourseOfferingPage.jsx';
import CourseCatalogue from './pages/admin/CourseCatalogue.jsx';
import UserAccounts from './pages/admin/UserAccounts.jsx';
import StudentWallet from './pages/advising/StudentWallet.jsx';
import ScheduleTemplates from './pages/coordinator/ScheduleTemplates.jsx';
import AssignStudentGroup from './pages/coordinator/AssignStudentGroup.jsx';
import ScheduleActivityHistory from './pages/advising/ScheduleActivityHistory.jsx';
import CalendarSettings from './pages/advising/CalendarSettings.jsx';
import WorkspaceDashboard from './pages/dashboard/WorkspaceDashboard.jsx';
import MemberOnePanels from './pages/dashboard/MemberOnePanels.jsx';
import MySlotChangeRequests from './pages/slotChange/MySlotChangeRequests.jsx';
import WholeScheduleSwap from './pages/swap/WholeScheduleSwap.jsx';
import StaffSlotChangeRequests from './pages/slotChange/StaffSlotChangeRequests.jsx';
import ExitExamRequests from './pages/exitExams/ExitExamRequests.jsx';
import ExtraHours from './pages/extraHours/ExtraHours.jsx';
import MyPayments, { RETURN_PARAM as PAYMENT_RETURN_PARAM } from './pages/extraHoursFinance/MyPayments.jsx';
import FinanceRecords from './pages/extraHoursFinance/FinanceRecords.jsx';
import AdvisorGraduationPlans from './pages/graduation/AdvisorGraduationPlans.jsx';
import CoordinatorGraduationPlans from './pages/graduation/CoordinatorGraduationPlans.jsx';

const NAV_ICONS = {
  dashboard: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
  students: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3 4.5V20"/></>,
  schedule: <><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 9h18M8 13h3M8 17h3M15 13h2"/></>,
  templates: <><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></>,
  assignments: <><path d="M4 5h16M4 12h16M4 19h16"/><circle cx="8" cy="5" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="19" r="2"/></>,
  preferences: <><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></>,
  advising: <><path d="M4 5h16v12H8l-4 3z"/><path d="M8 9h8M8 13h5"/></>,
  accounts: <><circle cx="12" cy="8" r="3"/><path d="M5 21v-2a7 7 0 0 1 14 0v2M19 7h3M20.5 5.5v3"/></>,
  terms: <><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 9h18M8 13h3M14 13h3M8 17h3"/></>,
  catalogue: <><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 4.5v15A2.5 2.5 0 0 1 6.5 17H20M8 7h8M8 11h8"/></>,
  offerings: <><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6"/><path d="M8 9h.01M12 9h.01M16 9h.01"/></>,
  'slot-changes': <><path d="M4 8h14l-3-3"/><path d="M20 16H6l3 3"/></>,
  swaps: <><path d="M4 8h14l-3-3"/><path d="M20 16H6l3 3"/></>,
  'extra-hours': <><circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/></>,
  graduation: <><path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5M22 9v6"/></>
};

function NavIcon({ name }) {
  return <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{NAV_ICONS[name]}</svg>;
}

async function request(path, token, options = {}) {
  return authenticatedRequest(path, {
    method: options.method || 'GET', body: options.body, token
  });
}

const post = (path, body, token) => request(path, token, { method: 'POST', body });

// The open page is kept in the address (for example localhost:5173/#schedule-history), so refreshing
// stays on the same page and the browser's back and forward buttons move between pages.
const sectionFromAddress = () => decodeURIComponent(window.location.hash.replace(/^#\/?/, '')) || 'dashboard';
const userKey = (user) => user?.id ?? user?._id ?? user?.email ?? null;

function App() {
  const [accountStatusVersion, setAccountStatusVersion] = useState(0);
  const [session, setSession] = useState(() => {
    try { return JSON.parse(localStorage.getItem('novaSession')) || null; }
    catch { return null; }
  });
  const [view, setView] = useState('login');
  const [activeSection, setActiveSection] = useState(sectionFromAddress);
  // Whose pages are open: a different user signing in starts on the dashboard, a refresh does not.
  const sectionUser = useRef(userKey(session?.user));
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [studentId, setStudentId] = useState('');
  const [candidates, setCandidates] = useState(null);
  const [dashboardError, setDashboardError] = useState('');
  const [candidateBusy, setCandidateBusy] = useState(false);
  const [calendarStatus, setCalendarStatus] = useState(null);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarMessage, setCalendarMessage] = useState('');
  const [calendarError, setCalendarError] = useState('');
  const [pendingWork, setPendingWork] = useState(null);
  const [pendingSearch, setPendingSearch] = useState('');
  const [pendingType, setPendingType] = useState('');
  const [pendingRequestType, setPendingRequestType] = useState('');
  const [pendingAdvisor, setPendingAdvisor] = useState('');
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState('');
  const [activities, setActivities] = useState([]);
  const [activityStudentId, setActivityStudentId] = useState('');
  const [activityCursor, setActivityCursor] = useState(null);
  const [activityHasMore, setActivityHasMore] = useState(false);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState('');

  const [status, setStatus] = useState({ ok: false, state: 'checking', message: 'Checking connection' });

  const sessionRole = session?.user?.role;
  const navigation = useMemo(() => {
    const items = [{ id: 'dashboard', label: 'Dashboard' }];
    if (['coordinator', 'administrator'].includes(sessionRole)) items.push({ id: 'students', label: 'Students' }, { id: 'schedule-history', label: 'Schedule History' });
    if (sessionRole) items.push({ id: 'schedule', label: ['advisor', 'coordinator', 'administrator'].includes(sessionRole) ? 'Student Schedule' : 'My Schedule' });
    if (sessionRole === 'normal_student') items.push({ id: 'swaps', label: 'Schedule Swaps' });
    if (['normal_student', 'advising_student'].includes(sessionRole)) items.push({ id: 'calendar', label: 'Calendar' });
    if (sessionRole === 'coordinator') items.push({ id: 'templates', label: 'Schedule Templates' }, { id: 'assignments', label: 'Assign Groups' }, { id: 'exit-exams', label: 'Exit Exams' });
    if (sessionRole === 'coordinator') items.push({ id: 'mandatory-removals', label: 'Course Removals' });
    if (['advising_student', 'coordinator'].includes(sessionRole)) items.push({ id: 'preferences', label: 'Preferences' });
    if (['coordinator', 'advisor', 'advising_student'].includes(sessionRole)) items.push({ id: 'advising', label: 'Advising' });
    if (sessionRole === 'advising_student') items.push({ id: 'slot-changes', label: 'Change Requests' });
    if (['advisor', 'coordinator'].includes(sessionRole)) items.push({ id: 'slot-changes', label: 'Slot Changes' });
    if (['advisor', 'coordinator'].includes(sessionRole)) items.push({ id: 'graduation', label: 'Graduation Plans' });
    if (['advisor', 'coordinator', 'advising_student'].includes(sessionRole)) items.push({ id: 'extra-hours', label: 'Extra Hours' });
    if (sessionRole === 'advising_student') items.push({ id: 'payments', label: 'My Payments' });
    if (['coordinator', 'administrator'].includes(sessionRole)) items.push({ id: 'extra-hours-finance', label: 'Extra-Hours Finance' });
    if (sessionRole === 'administrator') items.push(
      { id: 'accounts', label: 'User Accounts' },
      { id: 'terms', label: 'Academic Terms' },
      { id: 'catalogue', label: 'Course Catalogue' },
      { id: 'offerings', label: 'Course Offerings' }
    );
    return items;
  }, [sessionRole]);

  const checkConnection = useCallback(async (restored = false) => {
    try {
      await authenticatedRequest('/health');
      setStatus({ ok: true, state: restored ? 'restored' : 'connected', message: restored ? 'Connection restored' : 'Connected' });
    } catch {
      setStatus({ ok: false, state: navigator.onLine ? 'unavailable' : 'offline', message: navigator.onLine ? 'API unavailable' : 'Browser offline' });
    }
  }, []);

  useEffect(() => {
    const onOffline = () => setStatus({ ok: false, state: 'offline', message: 'Browser offline' });
    const onOnline = () => { setStatus({ ok: false, state: 'checking', message: 'Checking connection' }); checkConnection(true); };
    checkConnection();
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [checkConnection]);

  useEffect(() => {
    if (status.ok) return undefined;
    const recoveryPoll = setInterval(() => {
      if (navigator.onLine) checkConnection(true);
    }, 15000);
    return () => clearInterval(recoveryPoll);
  }, [status.ok, checkConnection]);

  useEffect(() => {
    if (status.state !== 'restored') return undefined;
    const timer = setTimeout(() => setStatus({ ok: true, state: 'connected', message: 'Connected' }), 4500);
    return () => clearTimeout(timer);
  }, [status.state]);

  useEffect(() => {
    if (!navigationOpen) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setNavigationOpen(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [navigationOpen]);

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

  // A page this user cannot open (an old link, or a page of another role) falls back to the dashboard.
  useEffect(() => {
    if (session?.user && !navigation.some((item) => item.id === activeSection)) setActiveSection('dashboard');
  }, [session, navigation, activeSection]);

  // Keep the address in step with the open page; signed out, the address has no page in it.
  useEffect(() => {
    const base = `${window.location.pathname}${window.location.search}`;
    if (!session?.user) {
      sectionUser.current = null;
      if (window.location.hash) window.history.replaceState(null, '', base);
      return;
    }
    const target = activeSection === 'dashboard' ? '' : `#${activeSection}`;
    if (window.location.hash !== target) window.history.pushState(null, '', `${base}${target}`);
  }, [session, activeSection]);

  useEffect(() => {
    const followAddress = () => setActiveSection(sectionFromAddress());
    window.addEventListener('popstate', followAddress);
    return () => window.removeEventListener('popstate', followAddress);
  }, []);

  useEffect(() => {
    if (!session?.user) return;
    // Returning from the payment gateway (Reqs 91 and 93) opens My Payments with the result.
    // Otherwise a different user signing in starts on the dashboard, while a refresh stays on the open page.
    if (session.user.role === 'advising_student' && new URLSearchParams(window.location.search).has(PAYMENT_RETURN_PARAM)) {
      sectionUser.current = userKey(session.user);
      setActiveSection('payments');
    } else if (sectionUser.current !== userKey(session.user)) {
      sectionUser.current = userKey(session.user);
      setActiveSection('dashboard');
    }
    setProfile(session.user);
    setNotifications([]);
    setProfileLoading(true);
    setDashboardError('');
    Promise.all([request('/me', session.token), request('/notifications', session.token)])
      .then(([profileResult, notificationResult]) => {
        setProfile(profileResult.profile);
        setNotifications(notificationResult.notifications || []);
      })
      .catch(fetchError => setDashboardError(fetchError.message))
      .finally(() => setProfileLoading(false));
  }, [session]);

  useEffect(() => {
    if (!session?.token || !['normal_student', 'advising_student'].includes(session.user.role)) return;
    const callbackStatus = new URLSearchParams(window.location.search).get('calendar');
    if (callbackStatus) {
      setCalendarMessage(callbackStatus === 'connected' ? 'Google Calendar connected. Sync your processed schedule when you are ready.' : 'Google Calendar could not be connected. Please try again.');
      window.history.replaceState({}, '', window.location.pathname);
    }
    request('/calendar/status', session.token).then(setCalendarStatus).catch(fetchError => setCalendarError(fetchError.message));
  }, [session?.token]);

  useEffect(() => {
    if (!session?.token || session.user.role !== 'coordinator') return;
    setPendingLoading(true);
    const params = new URLSearchParams();
    if (pendingSearch.trim()) params.set('search', pendingSearch.trim());
    if (pendingType) params.set('studentType', pendingType);
    if (pendingRequestType) params.set('requestType', pendingRequestType);
    if (pendingAdvisor) params.set('advisor', pendingAdvisor);
    request(`/coordinator/pending-work${params.size ? `?${params}` : ''}`, session.token)
      .then(result => { setPendingWork(result); setPendingError(''); })
      .catch(fetchError => setPendingError(fetchError.message))
      .finally(() => setPendingLoading(false));
  }, [session?.token, session?.user?.role, pendingSearch, pendingType, pendingRequestType, pendingAdvisor]);

  useEffect(() => {
    if (!session?.token || !['coordinator', 'administrator'].includes(session.user.role)) return;
    setActivityLoading(true);
    request('/schedule-activity', session.token)
      .then(result => { setActivities(result.activities); setActivityCursor(result.nextCursor); setActivityHasMore(result.hasMore); setActivityError(''); })
      .catch(fetchError => setActivityError(fetchError.message))
      .finally(() => setActivityLoading(false));
  }, [session?.token, session?.user?.role]);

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
    setCandidateBusy(true);
    try {
      const result = await request(`/advising-students/${encodeURIComponent(studentId.trim())}/mandatory-course-candidates`, session.token);
      setCandidates(result);
    } catch (fetchError) {
      setDashboardError(fetchError.message);
    } finally {
      setCandidateBusy(false);
    }
  }

  async function startCalendarConnect() {
    setCalendarBusy(true); setCalendarError('');
    try {
      const result = await post('/calendar/google/connect', {}, session.token);
      window.location.assign(result.authorizationUrl);
    } catch (fetchError) { setCalendarError(fetchError.message); setCalendarBusy(false); }
  }

  async function syncCalendar() {
    setCalendarBusy(true); setCalendarError(''); setCalendarMessage('');
    try {
      const result = await post('/calendar/sync', {}, session.token);
      setCalendarMessage(`${result.message} ${result.synchronizedEvents} recurring events updated.`);
      const status = await request('/calendar/status', session.token);
      setCalendarStatus(status);
    } catch (fetchError) { setCalendarError(fetchError.message); }
    finally { setCalendarBusy(false); }
  }

  async function disconnectCalendar() {
    setCalendarBusy(true); setCalendarError('');
    try {
      const result = await request('/calendar/google', session.token, { method: 'DELETE' });
      setCalendarMessage(result.message);
      setCalendarStatus(current => ({ ...current, connected: false, lastSyncedAt: null }));
    } catch (fetchError) { setCalendarError(fetchError.message); }
    finally { setCalendarBusy(false); }
  }

  async function loadScheduleActivity(event, cursor = null) {
    event?.preventDefault();
    setActivityLoading(true); setActivityError('');
    try {
      const params = new URLSearchParams();
      if (activityStudentId.trim()) params.set('studentId', activityStudentId.trim());
      if (cursor) params.set('cursor', cursor);
      const query = params.size ? `?${params}` : '';
      const result = await request(`/schedule-activity${query}`, session.token);
      setActivities(current => cursor ? [...current, ...result.activities] : result.activities);
      setActivityCursor(result.nextCursor);
      setActivityHasMore(result.hasMore);
    } catch (fetchError) { setActivityError(fetchError.message); }
    finally { setActivityLoading(false); }
  }


  return (
    <div className={`app-shell nova-theme ${session ? 'is-authenticated' : 'is-public'} ${session && sidebarCollapsed ? 'is-sidebar-collapsed' : ''}`}>
      {session && <aside className={`app-navigation ${navigationOpen ? 'is-open' : ''}`} aria-label="Workspace sidebar">
        <div className="sidebar-brand">
          <span className="sidebar-mark" aria-hidden="true"><i /><i /></span>
          <span><strong>NOVA <span>/</span> GUC</strong><small>Schedule Management</small></span>
          <button type="button" className="sidebar-close" aria-label="Close navigation" onClick={() => setNavigationOpen(false)}>×</button>
        </div>
        <p className="nav-section-label">Workspace</p>
        <nav className="nav-items" aria-label="Main navigation">
          {navigation.map(item => <button key={item.id} type="button" title={sidebarCollapsed ? item.label : undefined} className={`nav-item ${activeSection === item.id ? 'is-active' : ''}`} aria-current={activeSection === item.id ? 'page' : undefined} onClick={() => { setActiveSection(item.id); setNavigationOpen(false); }}>
            <NavIcon name={item.id} /><span>{item.label}</span>
          </button>)}
        </nav>
        <div className="sidebar-account">
          <span className="account-avatar" aria-hidden="true">{(session.user.fullName || 'N').split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</span>
          <span className="account-copy"><strong>{session.user.fullName}</strong><small>{session.user.role.replaceAll('_', ' ')}</small></span>
        </div>
      </aside>}
      {session && navigationOpen && <button className="sidebar-scrim" type="button" aria-label="Close navigation" onClick={() => setNavigationOpen(false)} />}
      <header className="topbar">
        {session && <button type="button" className={`sidebar-toggle ${navigationOpen ? 'is-open' : ''}`} aria-label={window.matchMedia('(max-width: 920px)').matches ? (navigationOpen ? 'Close navigation' : 'Open navigation') : (sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar')} aria-expanded={window.matchMedia('(max-width: 920px)').matches ? navigationOpen : !sidebarCollapsed} onClick={() => {
          if (window.matchMedia('(max-width: 920px)').matches) setNavigationOpen(open => !open);
          else setSidebarCollapsed(collapsed => !collapsed);
        }}><span /><span /><span /></button>}
        <div className="topbar-brand"><span className="topbar-slashes" aria-hidden="true">//</span><div><strong>{session ? 'Workspace' : 'NOVA / GUC'}</strong><small>{session ? navigation.find(item => item.id === activeSection)?.label ?? 'Workspace' : 'University Schedule Management'}</small></div></div>
        <div className="topbar-actions">
          <span className={`connection-status is-${status.state}`} role="status"><i aria-hidden="true" />{status.message}</span>
          {session && <button className="header-logout" onClick={handleLogout}>Log out</button>}
        </div>
      </header>

      <main className={`container ${session ? 'has-session' : 'public-content'}`}>
        {!status.ok && status.state !== 'checking' && <div className={`connection-banner is-${status.state}`} role="alert"><span className="connection-banner-icon" aria-hidden="true">!</span><span><strong>{status.state === 'offline' ? 'You appear to be offline.' : 'NOVA could not reach the server.'}</strong> Your current page stays available, but changes may not save until the connection is restored.</span></div>}
        {status.state === 'restored' && <div className="connection-restored" role="status">Connection restored. You can continue.</div>}

        {session && activeSection === 'dashboard' ? (
          <>
            <WorkspaceDashboard
              session={session} profile={profile} notifications={notifications} dashboardError={dashboardError}
              onMarkRead={markNotificationRead} navigation={navigation}
              onNavigate={setActiveSection} onOpenSchedule={() => setActiveSection('schedule')}
              studentId={studentId} setStudentId={setStudentId} candidates={candidates} onLoadCandidates={loadCandidates}
              candidateBusy={candidateBusy}
            />
            <MemberOnePanels
              session={session}
              calendar={{ status: calendarStatus, busy: calendarBusy, message: calendarMessage, error: calendarError, onConnect: startCalendarConnect, onSync: syncCalendar, onDisconnect: disconnectCalendar }}
              pending={{ data: pendingWork, search: pendingSearch, setSearch: setPendingSearch, studentType: pendingType, setStudentType: setPendingType, requestType: pendingRequestType, setRequestType: setPendingRequestType, advisor: pendingAdvisor, setAdvisor: setPendingAdvisor, loading: pendingLoading, error: pendingError }}
              activity={{ activities, studentId: activityStudentId, setStudentId: setActivityStudentId, cursor: activityCursor, hasMore: activityHasMore, loading: activityLoading, error: activityError, onLoad: loadScheduleActivity }}
            />
          </>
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
        {sessionRole === 'normal_student' && activeSection === 'swaps' && <WholeScheduleSwap session={session} />}
        {['normal_student', 'advising_student'].includes(sessionRole) && activeSection === 'calendar' && <CalendarSettings token={session.token} />}
        {['coordinator', 'administrator'].includes(sessionRole) && activeSection === 'schedule-history' && <ScheduleActivityHistory token={session.token} />}
        {session?.user?.role === 'advising_student' && activeSection === 'slot-changes' && <MySlotChangeRequests session={session} />}
        {['advisor', 'coordinator'].includes(session?.user?.role) && activeSection === 'slot-changes' && <StaffSlotChangeRequests session={session} />}
        {session?.user?.role === 'advisor' && activeSection === 'graduation' && <AdvisorGraduationPlans session={session} />}
        {session?.user?.role === 'coordinator' && activeSection === 'graduation' && <CoordinatorGraduationPlans session={session} />}
        {session?.user?.role === 'coordinator' && activeSection === 'templates' && <ScheduleTemplates session={session} />}
        {session?.user?.role === 'coordinator' && activeSection === 'assignments' && <AssignStudentGroup session={session} />}
        {session?.user?.role === 'coordinator' && activeSection === 'exit-exams' && <ExitExamRequests session={session} />}
        {sessionRole === 'coordinator' && activeSection === 'mandatory-removals' && <MandatoryRemovalRequests session={session} />}

        {['advisor', 'coordinator', 'advising_student'].includes(session?.user?.role) && activeSection === 'extra-hours' && <ExtraHours session={session} />}
        {sessionRole === 'advising_student' && activeSection === 'payments' && <MyPayments session={session} onNavigate={setActiveSection} />}
        {['coordinator', 'administrator'].includes(sessionRole) && activeSection === 'extra-hours-finance' && <FinanceRecords session={session} />}

        {sessionRole === 'coordinator' && activeSection === 'mandatory-removals' && <MandatoryRemovalRequests session={session} />}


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
          <AcademicTerms session={session} />
        )}

        {session?.user?.role === 'administrator' && activeSection === 'catalogue' && <CourseCatalogue session={session} />}

        {session?.user?.role === 'administrator' && activeSection === 'offerings' && (
          <div className="kit-page">
            <CourseOfferingsPage session={session} />
            <CourseOfferingPublication session={session} />
            <section className="panel-grid">
              <CreateCourseOfferingPage session={session} />
              <EditCourseOfferingPage session={session} />
            </section>
          </div>
        )}

        {session?.user?.role === 'advising_student' && activeSection === 'preferences' && <SchedulingPreferences token={session.token} request={request} />}
        {session?.user?.role === 'coordinator' && activeSection === 'preferences' && <CoordinatorPreferenceLookup token={session.token} request={request} />}

      </main>
    </div>
  );
}

export default App;
