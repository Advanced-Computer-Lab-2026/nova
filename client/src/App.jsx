import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import { Toaster } from 'sonner';
import { Command } from 'cmdk';
import {
  ArrowLeftRight,
  BookOpen,
  Building2,
  CalendarDays,
  CalendarRange,
  CalendarSync,
  Circle,
  CirclePlus,
  FileCheck,
  GraduationCap,
  History,
  House,
  LayoutGrid,
  ListX,
  LogOut,
  MessageSquareText,
  Receipt,
  Repeat,
  SlidersHorizontal,
  UserCog,
  Users,
  UsersRound,
  Wallet,
  X,
  ChevronsUpDown,
  UserRound,
  Search,
  MessagesSquare,
  Contact,
  BookUser,
  PackageSearch,
  Calculator,
  CalendarClock
} from 'lucide-react';
import { PageTransition } from './theme/nebulaMotion.jsx';
import { ConfirmDialog, Skeleton } from './pages/pageKit.jsx';
import { apiRequest as authenticatedRequest } from './api/apiClient.js';
import './styles.css';
import './App.css';
import SchedulePanel from './pages/schedule/SchedulePanel.jsx';
import StudentDirectory from './pages/students/StudentDirectory.jsx';
import AcademicRecordPanel from './pages/academic/AcademicRecordPanel.jsx';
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
import { openCalendarAuthorization } from './api/calendarNavigation.js';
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
import SignInScreen, { liftOff } from './pages/auth/SignInScreen.jsx';
import Messages from './pages/messages/Messages.jsx';
import People from './pages/people/People.jsx';
import StudyGroups from './pages/studyGroups/StudyGroups.jsx';
import LostFound, { LostFoundReview } from './pages/lostFound/LostFound.jsx';
import GpaPlanner from './pages/gpaPlanner/GpaPlanner.jsx';
import Appointments from './pages/appointments/Appointments.jsx';
import { AuthImage } from './pages/sprint3Kit.jsx';

// Sidebar and command-palette icons: one lucide icon per page, 18px, stroke 1.75 (Nebula guide, Area A).
const NAV_ICONS = {
  dashboard: House,
  students: Users,
  'schedule-history': History,
  schedule: CalendarDays,
  swaps: Repeat,
  calendar: CalendarSync,
  templates: LayoutGrid,
  assignments: UsersRound,
  'exit-exams': FileCheck,
  'mandatory-removals': ListX,
  preferences: SlidersHorizontal,
  advising: MessageSquareText,
  'slot-changes': ArrowLeftRight,
  graduation: GraduationCap,
  'extra-hours': CirclePlus,
  payments: Receipt,
  wallet: Wallet,
  'extra-hours-finance': Receipt,
  accounts: UserCog,
  terms: CalendarRange,
  catalogue: BookOpen,
  offerings: Building2,
  messages: MessagesSquare,
  people: Contact,
  'study-groups': BookUser,
  'lost-found': PackageSearch,
  'gpa-planner': Calculator,
  appointments: CalendarClock
};

function NavIcon({ name }) {
  const Icon = NAV_ICONS[name] ?? Circle;
  return <Icon className="nav-icon" size={18} strokeWidth={1.75} aria-hidden="true" focusable="false" />;
}

// The brand mark: the gold 4-point "nova" star.
function PlanetLogo({ size = 26 }) {
  return (
    <svg className="planet-logo" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M10 0 L12 8 L20 10 L12 12 L10 20 L8 12 L0 10 L8 8 Z" style={{ fill: 'var(--nb-gold)' }} />
    </svg>
  );
}

// The current term from today's date (GUC calendar: Winter Sep-Jan, Spring Feb-Jun, Summer Jul-Aug),
// e.g. "Winter 26/27". There is no current-term API for every role, so it is worked out here.
function currentTermLabel(date = new Date()) {
  const month = date.getMonth(); // 0 = January
  const year = date.getFullYear();
  const pair = (first) => `${String(first).slice(-2)}/${String(first + 1).slice(-2)}`;
  if (month >= 8) return `Winter ${pair(year)}`;
  if (month === 0) return `Winter ${pair(year - 1)}`;
  if (month <= 5) return `Spring ${pair(year - 1)}`;
  return `Summer ${pair(year - 1)}`;
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

// ---- Account menu and profile (Req 4) ----
const STUDENT_ROLES = ['normal_student', 'advising_student'];
const initialsOf = (name) => (name || 'N').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
// "advising_student" -> "Advising student" (sentence case).
const sentence = (text) => { const value = String(text ?? '').replaceAll('_', ' ').trim(); return value ? value.charAt(0).toUpperCase() + value.slice(1) : ''; };

// "View profile": the signed-in user's own profile, from the /me data App already loads.
// Label / value rows and a Close button; Esc or a click outside also close it. Uses the pageKit dialog
// classes and is rendered into the app shell, like ConfirmDialog.
function ProfileDialog({ profile, user, loading, error, onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const data = profile ?? user ?? {};
  const isStudent = STUDENT_ROLES.includes(data.role);
  const shown = (value) => (value === undefined || value === null || value === '' ? 'Not recorded' : value);
  const rows = [['Full name', data.fullName], ['GUC email', data.email], ['Role', sentence(data.role)]];
  if (isStudent) {
    rows.push(['Student ID', data.studentId], ['Student type', sentence(data.studentType)], ['Major', data.major],
      ['Current semester', data.currentSemester], ['Academic standing', sentence(data.academicStanding)]);
    if (data.role === 'advising_student') {
      rows.push(['Assigned advisor', data.assignedAdvisor ? `${data.assignedAdvisor.fullName} · ${data.assignedAdvisor.email}` : 'Not assigned yet']);
    }
    rows.push(['Schedule status', data.scheduleStatus]);
  }

  const host = document.querySelector('.app-shell') || document.body;
  return createPortal(
    <div className="kit-dialog-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="kit-dialog profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-dialog-title">
        <div className="profile-dialog-header">
          <span className="account-avatar is-large" aria-hidden="true">{initialsOf(data.fullName)}</span>
          <div>
            <h2 id="profile-dialog-title">My profile</h2>
            <p>{sentence(data.role) || 'Your account'}</p>
          </div>
        </div>
        {error && <div className="notice error" role="alert">Some profile details could not be loaded: {error} Reload the page to try again.</div>}
        {loading ? (
          <Skeleton lines={6} label="Loading your profile" />
        ) : (
          <dl className="profile-rows">
            {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{shown(value)}</dd></div>)}
          </dl>
        )}
        <div className="kit-actions">
          <button ref={closeRef} type="button" className="secondary-button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>,
    host
  );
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

// onBeforeLogout: the logout animation (liftOff from SignInScreen.jsx), awaited before signing out.
function App({ onBeforeLogout = liftOff }) {
  const [accountStatusVersion, setAccountStatusVersion] = useState(0);
  const [session, setSession] = useState(() => {
    try { return JSON.parse(localStorage.getItem('novaSession')) || null; }
    catch { return null; }
  });
  const [view, setView] = useState('login');
  const [activeSection, setActiveSection] = useState(sectionFromAddress);
  // A conversation to open on the Messages page (from a notification, People or Lost and Found).
  const [messageFocus, setMessageFocus] = useState(null);
  const openConversation = useCallback((conversationId) => { setMessageFocus({ conversationId }); setActiveSection('messages'); }, []);
  const clearMessageFocus = useCallback(() => setMessageFocus(null), []);
  // My profile picture for the sidebar account avatar (Feature 2.1).
  const [myPhoto, setMyPhoto] = useState(null);
  const [lostFoundTab, setLostFoundTab] = useState('browse');
  useEffect(() => { if (activeSection !== 'lost-found') setLostFoundTab('browse'); }, [activeSection]);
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

  // Nebula shell: the Ctrl+K "Jump to..." palette and the page-transition layer.
  const reduceMotion = useReducedMotion();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const pageStageRef = useRef(null);

  // Account menu (sidebar user block), "View profile" and the log-out confirmation.
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const accountRef = useRef(null);
  const accountTriggerRef = useRef(null);
  const returnFocusRef = useRef(null);
  const restoreFocus = () => { const target = returnFocusRef.current; requestAnimationFrame(() => target?.focus?.()); };

  // Close the account menu on a click outside it; focus its first item when it opens.
  useEffect(() => {
    if (!accountMenuOpen) return undefined;
    accountRef.current?.querySelector('[role="menuitem"]')?.focus();
    const onPointer = (event) => { if (!accountRef.current?.contains(event.target)) setAccountMenuOpen(false); };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [accountMenuOpen]);

  function onAccountMenuKey(event) {
    const items = [...(accountRef.current?.querySelectorAll('[role="menuitem"]') ?? [])];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation();
      setAccountMenuOpen(false); accountTriggerRef.current?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault(); items[event.key === 'Home' ? 0 : items.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      setAccountMenuOpen(false);
    }
  }

  // Every "Log out" (account menu, Ctrl+K palette) asks first; focus comes back afterwards.
  function requestLogout(returnTo) {
    returnFocusRef.current = returnTo ?? document.activeElement;
    setLogoutConfirmOpen(true);
  }
  function cancelLogout() {
    setLogoutConfirmOpen(false);
    restoreFocus();
  }
  async function confirmLogout() {
    setLogoutBusy(true);
    try { await handleLogout(); } finally { setLogoutBusy(false); setLogoutConfirmOpen(false); }
  }
  function openProfile() {
    returnFocusRef.current = accountTriggerRef.current;
    setAccountMenuOpen(false);
    setProfileOpen(true);
  }
  const closeProfile = useCallback(() => { setProfileOpen(false); restoreFocus(); }, []);

  // Ctrl+K (Cmd+K on Mac) opens or closes the palette while signed in.
  useEffect(() => {
    if (!session) { setPaletteOpen(false); return undefined; }
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(open => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session]);

  // PageTransition finishes with "filter: blur(0px)" on its wrapper. Any filter makes position:fixed
  // elements inside a page (confirm dialogs, backdrops) stick to the page instead of the screen, so
  // the moment that final value is written, it is cleared (the animation itself is untouched).
  useEffect(() => {
    const stage = pageStageRef.current;
    if (!stage) return undefined;
    const clearFinishedBlur = () => {
      const layer = stage.firstElementChild;
      if (layer && layer.style.filter === 'blur(0px)') layer.style.filter = '';
    };
    const observer = new MutationObserver(clearFinishedBlur);
    observer.observe(stage, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    clearFinishedBlur();
    return () => observer.disconnect();
  }, [session]);

  const sessionRole = session?.user?.role;
  const navigation = useMemo(() => {
    const items = [{ id: 'dashboard', label: 'Dashboard' }];
    if (['coordinator', 'administrator'].includes(sessionRole)) items.push({ id: 'students', label: 'Students' }, { id: 'schedule-history', label: 'Schedule history' });
    if (sessionRole) items.push({ id: 'schedule', label: ['advisor', 'coordinator', 'administrator'].includes(sessionRole) ? 'Student schedule' : 'My schedule' });
    if (sessionRole === 'normal_student') items.push({ id: 'swaps', label: 'Schedule swaps' });
    if (['normal_student', 'advising_student'].includes(sessionRole)) items.push({ id: 'calendar', label: 'Calendar' });
    if (sessionRole === 'coordinator') items.push({ id: 'templates', label: 'Schedule templates' }, { id: 'assignments', label: 'Assign groups' }, { id: 'exit-exams', label: 'Exit exams' });
    if (sessionRole === 'coordinator') items.push({ id: 'mandatory-removals', label: 'Course removals' });
    if (['advising_student', 'coordinator'].includes(sessionRole)) items.push({ id: 'preferences', label: 'Preferences' });
    if (['coordinator', 'advisor', 'advising_student'].includes(sessionRole)) items.push({ id: 'advising', label: 'Advising' });
    if (sessionRole === 'advising_student') items.push({ id: 'slot-changes', label: 'Change requests' });
    if (['advisor', 'coordinator'].includes(sessionRole)) items.push({ id: 'slot-changes', label: 'Slot changes' });
    if (['advisor', 'coordinator'].includes(sessionRole)) items.push({ id: 'graduation', label: 'Graduation plans' });
    if (['advisor', 'coordinator', 'advising_student'].includes(sessionRole)) items.push({ id: 'extra-hours', label: 'Extra hours' });
    if (sessionRole === 'advising_student') items.push({ id: 'payments', label: 'My payments' }, { id: 'wallet', label: 'My wallet' });
    if (['coordinator', 'administrator'].includes(sessionRole)) items.push({ id: 'extra-hours-finance', label: 'Extra-hours finance' });
    // Sprint 3 features.
    if (sessionRole) items.push({ id: 'messages', label: 'Messages' }, { id: 'people', label: 'People' });
    if (['advisor', 'coordinator', 'advising_student'].includes(sessionRole)) items.push({ id: 'appointments', label: 'Appointments' });
    if (['normal_student', 'advising_student'].includes(sessionRole)) items.push({ id: 'study-groups', label: 'Study groups' }, { id: 'gpa-planner', label: 'GPA planner' });
    if (['normal_student', 'advising_student', 'administrator'].includes(sessionRole)) items.push({ id: 'lost-found', label: 'Lost and Found' });
    if (sessionRole === 'administrator') items.push(
      { id: 'accounts', label: 'User accounts' },
      { id: 'terms', label: 'Academic terms' },
      { id: 'catalogue', label: 'Course catalogue' },
      { id: 'offerings', label: 'Course offerings' }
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
    // The logout "lift-off" animation (Farah, Section 6); an empty async function until then.
    await onBeforeLogout?.();
    if (session?.token) {
      try { await post('/auth/logout', {}, session.token); } catch { /* Clear local session if the server is unavailable. */ }
    }
    localStorage.removeItem('novaSession');
    setSession(null);
    setEmail('');
    moveTo('login');
  }

  useEffect(() => {
    if (!session?.token) { setMyPhoto(null); return undefined; }
    let cancelled = false;
    authenticatedRequest('/people/me/profile', { token: session.token })
      .then((result) => { if (!cancelled) setMyPhoto(result.profile); })
      .catch(() => {});
    const onChange = (event) => setMyPhoto(event.detail);
    window.addEventListener('nova:profile-photo', onChange);
    return () => { cancelled = true; window.removeEventListener('nova:profile-photo', onChange); };
  }, [session?.token]);

  // Notifications for the Sprint 3 features link to the page (and conversation) they are about.
  const NOTIFICATION_SECTIONS = { Conversation: 'messages', Connection: 'people', User: 'people', LostFoundItem: 'lost-found', AdvisingAppointment: 'appointments', StudyGroup: 'study-groups' };
  const notificationOpener = {
    canOpen: (item) => Boolean(NOTIFICATION_SECTIONS[item.relatedEntity?.model]) && navigation.some((nav) => nav.id === NOTIFICATION_SECTIONS[item.relatedEntity.model]),
    open: (item) => {
      if (!item.isRead) markNotificationRead(item._id);
      if (item.relatedEntity.model === 'Conversation') { openConversation(String(item.relatedEntity.id)); return; }
      if (item.relatedEntity.model === 'LostFoundItem') setLostFoundTab('mine');
      setActiveSection(NOTIFICATION_SECTIONS[item.relatedEntity.model]);
    }
  };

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
      openCalendarAuthorization(result.authorizationUrl, () => setCalendarBusy(false));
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
          <PlanetLogo />
          <span><strong className="nova-wordmark">NOVA</strong></span>
          <button type="button" className="sidebar-close" aria-label="Close navigation" onClick={() => setNavigationOpen(false)}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
        </div>
        <p className="nav-section-label">Workspace</p>
        <nav className="nav-items" aria-label="Main navigation">
          {navigation.map(item => {
            const active = activeSection === item.id;
            return (
              <button key={item.id} type="button" aria-label={sidebarCollapsed ? item.label : undefined} data-tooltip={sidebarCollapsed ? item.label : undefined} className={`nav-item ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => { setActiveSection(item.id); setNavigationOpen(false); }}>
                {/* The aurora light glides to the active item (one shared layoutId). */}
                {active && <motion.i className="nav-indicator" layoutId="nav-indicator" aria-hidden="true" transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 36 }} />}
                <NavIcon name={item.id} /><span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        {/* The user block opens an account menu (like Google / GitHub): profile and log out. */}
        <div className="sidebar-account" ref={accountRef}>
          <button
            type="button"
            ref={accountTriggerRef}
            className="account-trigger"
            aria-haspopup="menu"
            aria-expanded={accountMenuOpen}
            aria-controls={accountMenuOpen ? 'account-menu' : undefined}
            aria-label={`Account menu for ${session.user.fullName}`}
            data-tooltip={sidebarCollapsed ? 'Account' : undefined}
            onClick={() => setAccountMenuOpen(open => !open)}
          >
            <span className="account-avatar" aria-hidden="true">{myPhoto?.hasPhoto ? <AuthImage path={`/people/users/${myPhoto.id}/photo`} token={session.token} alt="" version={myPhoto.photoVersion} fallback={initialsOf(session.user.fullName)} /> : initialsOf(session.user.fullName)}</span>
            <span className="account-copy"><strong>{session.user.fullName}</strong><small>{sentence(session.user.role)}</small></span>
            <ChevronsUpDown className="account-chevron" size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
          {accountMenuOpen && (
            <div id="account-menu" className="account-menu" role="menu" aria-label="Account" onKeyDown={onAccountMenuKey}>
              <div className="account-menu-head" role="presentation">
                <span className="account-avatar is-large" aria-hidden="true">{myPhoto?.hasPhoto ? <AuthImage path={`/people/users/${myPhoto.id}/photo`} token={session.token} alt="" version={myPhoto.photoVersion} fallback={initialsOf(session.user.fullName)} /> : initialsOf(session.user.fullName)}</span>
                <span className="account-menu-who">
                  <strong>{profile?.fullName ?? session.user.fullName}</strong>
                  <small>{profile?.email ?? session.user.email}</small>
                  <span className="nb-pill is-violet account-menu-role">{sentence(session.user.role)}</span>
                </span>
              </div>
              <div className="account-menu-divider" role="separator" />
              <button type="button" role="menuitem" className="account-menu-item" onClick={openProfile}>
                <UserRound size={18} strokeWidth={1.75} aria-hidden="true" />View profile
              </button>
              <button type="button" role="menuitem" className="account-menu-item" onClick={() => { setAccountMenuOpen(false); requestLogout(accountTriggerRef.current); }}>
                <LogOut size={18} strokeWidth={1.75} aria-hidden="true" />Log out
              </button>
            </div>
          )}
        </div>
      </aside>}
      {session && navigationOpen && <button className="sidebar-scrim" type="button" aria-label="Close navigation" onClick={() => setNavigationOpen(false)} />}
      <header className="topbar">
        {session && <button type="button" className={`sidebar-toggle ${navigationOpen ? 'is-open' : ''}`} aria-label={window.matchMedia('(max-width: 920px)').matches ? (navigationOpen ? 'Close navigation' : 'Open navigation') : (sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar')} aria-expanded={window.matchMedia('(max-width: 920px)').matches ? navigationOpen : !sidebarCollapsed} onClick={() => {
          if (window.matchMedia('(max-width: 920px)').matches) setNavigationOpen(open => !open);
          else setSidebarCollapsed(collapsed => !collapsed);
        }}><span /><span /><span /></button>}
        {session ? (
          // Signed in: the page title (for screen readers) and the "Jump to a page" box that opens the Ctrl+K palette.
          <div className="topbar-brand topbar-page">
            <strong className="topbar-title visually-hidden">{navigation.find(item => item.id === activeSection)?.label ?? 'Workspace'}</strong>
            <button type="button" className="command-hint topbar-jump" onClick={() => setPaletteOpen(true)} title="Jump to a page" aria-label={`Jump to a page (${IS_MAC ? 'Cmd' : 'Ctrl'}+K)`}>
              <Search size={16} strokeWidth={1.75} aria-hidden="true" />
              <span className="command-hint-label">Jump to a page</span>
              <span className="command-hint-keys" aria-hidden="true"><kbd>{IS_MAC ? '⌘' : 'Ctrl'}</kbd><kbd>K</kbd></span>
            </button>
          </div>
        ) : (
          <div className="topbar-brand"><PlanetLogo size={30} /><div><strong className="nova-wordmark">NOVA</strong><small>University Schedule Management</small></div></div>
        )}
        <div className="topbar-actions">
          {session && <span className="nb-pill is-gold topbar-term" title="Current term">{currentTermLabel()}</span>}
          {/* The connection as a small star plus a word (never colour alone): green "Connected",
              amber "Checking...", red "Offline". The full status stays in the label and tooltip. */}
          <span className={`connection-status is-${status.state}`} role="status" aria-label={`Connection: ${status.message}`} title={status.message}>
            <svg className="status-star" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 1.5 9.6 6.4 14.5 8 9.6 9.6 8 14.5 6.4 9.6 1.5 8 6.4 6.4z" /></svg>
            <span className="status-text" aria-hidden="true">{{ connected: 'Connected', restored: 'Connected', checking: 'Checking...' }[status.state] ?? 'Offline'}</span>
          </span>
        </div>
      </header>

      <main className={`container ${session ? 'has-session' : 'public-content'}`}>
        {!status.ok && status.state !== 'checking' && <div className={`connection-banner is-${status.state}`} role="alert"><span className="connection-banner-icon" aria-hidden="true">!</span><span><strong>{status.state === 'offline' ? 'You appear to be offline.' : 'NOVA could not reach the server.'}</strong> Your current page stays available, but changes may not save until the connection is restored.</span></div>}
        {status.state === 'restored' && <div className="connection-restored" role="status">Connection restored. You can continue.</div>}

        {!session && (
          <SignInScreen
            view={view} email={email} setEmail={setEmail} password={password} setPassword={setPassword}
            otp={otp} setOtp={setOtp} newPassword={newPassword} setNewPassword={setNewPassword}
            message={message} error={error} busy={busy} onSubmit={handleSubmit} moveTo={moveTo}
          />
        )}

        {/* Every signed-in page, with the page-warp transition when switching pages. */}
        {session && <div className="page-stage" ref={pageStageRef}><PageTransition id={activeSection}>
        {activeSection === 'dashboard' && (
          <>
            <WorkspaceDashboard
              session={session} profile={profile} notifications={notifications} dashboardError={dashboardError}
              onMarkRead={markNotificationRead} onOpenNotification={notificationOpener} navigation={navigation}
              onNavigate={setActiveSection} onOpenSchedule={() => setActiveSection('schedule')}
              studentId={studentId} setStudentId={setStudentId} candidates={candidates} onLoadCandidates={loadCandidates}
              candidateBusy={candidateBusy}
              // The staff dashboard shows pending work and schedule activity in its own layout (same data).
              pending={{ data: pendingWork, search: pendingSearch, setSearch: setPendingSearch, studentType: pendingType, setStudentType: setPendingType, requestType: pendingRequestType, setRequestType: setPendingRequestType, advisor: pendingAdvisor, setAdvisor: setPendingAdvisor, loading: pendingLoading, error: pendingError }}
              activity={{ activities, studentId: activityStudentId, setStudentId: setActivityStudentId, cursor: activityCursor, hasMore: activityHasMore, loading: activityLoading, error: activityError, onLoad: loadScheduleActivity }}
            />
            <MemberOnePanels
              session={session}
              calendar={{ status: calendarStatus, busy: calendarBusy, message: calendarMessage, error: calendarError, onConnect: startCalendarConnect, onSync: syncCalendar, onDisconnect: disconnectCalendar }}
              pending={{ data: pendingWork, search: pendingSearch, setSearch: setPendingSearch, studentType: pendingType, setStudentType: setPendingType, requestType: pendingRequestType, setRequestType: setPendingRequestType, advisor: pendingAdvisor, setAdvisor: setPendingAdvisor, loading: pendingLoading, error: pendingError }}
              activity={{ activities, studentId: activityStudentId, setStudentId: setActivityStudentId, cursor: activityCursor, hasMore: activityHasMore, loading: activityLoading, error: activityError, onLoad: loadScheduleActivity }}
            />
          </>
        )}

        {session && activeSection === 'advising' && <>
          <RoleDashboard session={session} />
          {session.user.role === 'advisor' && <AdvisorStudents token={session.token} request={request} />}
        </>}

        {session?.user?.role === 'advising_student' && activeSection === 'advising' && <AcademicRecordPanel token={session.token} title="My academic history" card />}

        {session && activeSection === 'schedule' && <SchedulePanel session={session} />}
        {session && activeSection === 'messages' && <Messages session={session} focus={messageFocus} onFocusHandled={clearMessageFocus} onNavigate={setActiveSection} />}
        {session && activeSection === 'people' && <People session={session} onNavigate={setActiveSection} onOpenConversation={openConversation} />}
        {['advisor', 'coordinator', 'advising_student'].includes(sessionRole) && activeSection === 'appointments' && <Appointments session={session} />}
        {['normal_student', 'advising_student'].includes(sessionRole) && activeSection === 'study-groups' && <StudyGroups session={session} />}
        {['normal_student', 'advising_student'].includes(sessionRole) && activeSection === 'gpa-planner' && <GpaPlanner session={session} />}
        {['normal_student', 'advising_student'].includes(sessionRole) && activeSection === 'lost-found' && <LostFound key={lostFoundTab} session={session} onOpenConversation={openConversation} initialTab={lostFoundTab} />}
        {sessionRole === 'administrator' && activeSection === 'lost-found' && <LostFoundReview session={session} />}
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



        {/* Req 89: the wallet has its own menu item instead of repeating under every page. */}
        {session?.user?.role === 'advising_student' && activeSection === 'wallet' && (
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
            <section className="panel-grid">
              <CreateCourseOfferingPage session={session} />
              <EditCourseOfferingPage session={session} />
            </section>
          </div>
        )}

        {session?.user?.role === 'advising_student' && activeSection === 'preferences' && <SchedulingPreferences token={session.token} request={request} />}
        {session?.user?.role === 'coordinator' && activeSection === 'preferences' && <CoordinatorPreferenceLookup token={session.token} request={request} />}
        </PageTransition></div>}

      </main>

      {/* Toasts after saves and decisions (sonner), mounted once; restyled with tokens in design-system.css. */}
      <Toaster theme="light" richColors position="top-right" />

      {/* Ctrl+K "Jump to...": the pages of this role, plus Log out. Esc closes it. */}
      {session && (
        <Command.Dialog open={paletteOpen} onOpenChange={setPaletteOpen} label="Jump to" className="nb-command" overlayClassName="nb-command-overlay">
          <Command.Input placeholder="Jump to…" />
          <Command.List>
            <Command.Empty>No page matches.</Command.Empty>
            <Command.Group heading="Pages">
              {navigation.map(item => (
                <Command.Item key={item.id} value={item.label} onSelect={() => { setActiveSection(item.id); setNavigationOpen(false); setPaletteOpen(false); }}>
                  <NavIcon name={item.id} /><span>{item.label}</span>
                  {activeSection === item.id && <span className="nb-command-current">Current</span>}
                </Command.Item>
              ))}
            </Command.Group>
            <Command.Group heading="Account">
              {/* Ask after the palette has closed and handed focus back, so focus returns there. */}
              <Command.Item value="Log out" onSelect={() => { setPaletteOpen(false); setTimeout(() => requestLogout(document.activeElement), 30); }}>
                <LogOut className="nav-icon" size={18} strokeWidth={1.75} aria-hidden="true" /><span>Log out</span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command.Dialog>
      )}

      {/* "Log out?" confirmation (pageKit): Cancel focused, Esc or a click outside cancels. */}
      {session && logoutConfirmOpen && (
        <ConfirmDialog
          title="Log out?"
          confirmLabel="Log out"
          busyLabel="Logging out…"
          busy={logoutBusy}
          tone="primary"
          onConfirm={confirmLogout}
          onCancel={cancelLogout}
        >
          Are you sure you want to log out of NOVA?
        </ConfirmDialog>
      )}

      {/* Req 4: my profile, from the /me data loaded after sign-in. */}
      {session && profileOpen && (
        <ProfileDialog
          profile={profile}
          user={session.user}
          loading={profileLoading}
          error={!profileLoading && profile === session.user ? dashboardError : ''}
          onClose={closeProfile}
        />
      )}
    </div>
  );
}

export default App;
