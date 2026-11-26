import PendingWorkDashboard from './PendingWorkDashboard.jsx';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';
import { BusyButton, EmptyState, Skeleton } from '../pageKit.jsx';
import '../pageKit.css';
import './advising.css';

const initials = name => String(name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('');

function SearchIcon() {
  return <svg className="adv-search-icon" width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
}

async function authenticatedRequest(path, token, options = {}) {
  return apiRequest(path, { method: options.method || 'GET', body: options.body, token, signal: options.signal });
}

function CoordinatorDashboard({ token }) {
  const [advisorEmail, setAdvisorEmail] = useState('');
  const [studentId, setStudentId] = useState('');
  const [assignmentEmail, setAssignmentEmail] = useState('');
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState('');
  const [advisorLookup, setAdvisorLookup] = useState(null);

  useEffect(() => {
    const email = advisorEmail.trim().toLowerCase();
    if (!/^[^\s@]+@guc\.edu\.eg$/.test(email)) return;

    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(async () => {
      setAdvisorLookup({ email, loading: true });
      try {
        const result = await authenticatedRequest(
          `/coordinator/advisors/lookup?${new URLSearchParams({ email })}`,
          token,
          { signal: controller.signal }
        );
        if (active) setAdvisorLookup({ email, advisor: result.advisor });
      } catch (error) {
        if (active) setAdvisorLookup({ email, error: error.message });
      }
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [advisorEmail, token]);

  const currentLookup = advisorLookup?.email === advisorEmail.trim().toLowerCase()
    ? advisorLookup : null;

  async function manageAdvisor(event, action) {
    event.preventDefault();
    setBusy(action);
    setNotice(null);
    try {
      const result = await authenticatedRequest('/coordinator/advisors', token, {
        method: action === 'add' ? 'POST' : 'DELETE',
        body: { email: advisorEmail.trim() }
      });
      setNotice({ type: 'success', text: `${result.message} ${result.advisor.fullName}. An email was sent to ${result.advisor.email}.` });
      setAdvisorEmail('');
    } catch (error) {
      setNotice({ type: 'error', text: error.message });
    } finally {
      setBusy('');
    }
  }

  async function assignAdvisor(event) {
    event.preventDefault();
    setBusy('assign');
    setNotice(null);
    try {
      const result = await authenticatedRequest('/coordinator/advisor-assignments', token, {
        method: 'PUT',
        body: { studentId: studentId.trim(), email: assignmentEmail.trim() }
      });
      setNotice({ type: 'success', text: result.message });
      setStudentId('');
      setAssignmentEmail('');
    } catch (error) {
      setNotice({ type: 'error', text: error.message });
    } finally {
      setBusy('');
    }
  }

  return (
    <section className="role-dashboard" aria-label="Coordinator dashboard">
      <div className="dashboard-intro">
        <div><p className="eyebrow">Coordinator workspace</p><h2>Advising system management</h2></div>
        <span className="role-badge">Coordinator</span>
      </div>
      {notice && <div className={`notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>{notice.text}</div>}
      <PendingWorkDashboard token={token} />
      <div className="adv-grid">
        <article className="kit-card adv-panel">
          <p className="requirement-label">Requirements 11, 12, 13</p>
          <h3>Advisor membership</h3>
          <p>Add an existing advisor to the advising system or remove them. Each change sends the appropriate email automatically.</p>
          <form onSubmit={(event) => manageAdvisor(event, 'add')}>
            <label className="kit-field" htmlFor="adv-member-email"><span>Advisor GUC email</span>
              <span className="adv-search"><SearchIcon /><input id="adv-member-email" className="adv-search-input" type="email" value={advisorEmail} onChange={(event) => setAdvisorEmail(event.target.value)} placeholder="advisor@guc.edu.eg" required /></span>
            </label>
            <div className="adv-lookup" role="status" aria-live="polite">
              {currentLookup?.loading && <p>Looking up advisor...</p>}
              {currentLookup?.advisor && <div className="adv-person"><span className="adv-avatar" aria-hidden="true">{initials(currentLookup.advisor.fullName)}</span><div><small>Advisor</small><strong>{currentLookup.advisor.fullName}</strong></div></div>}
              {currentLookup?.error && <p className="is-error">{currentLookup.error}</p>}
            </div>
            <div className="adv-actions">
              <BusyButton type="submit" busy={busy === 'add'} busyLabel="Adding..." disabled={Boolean(busy)}>Add advisor</BusyButton>
              <BusyButton type="button" className="danger-button" busy={busy === 'remove'} busyLabel="Removing..." disabled={Boolean(busy) || !advisorEmail.trim()} onClick={(event) => manageAdvisor(event, 'remove')}>Remove advisor</BusyButton>
            </div>
          </form>
        </article>
        <article className="kit-card adv-panel">
          <p className="requirement-label">Requirement 14</p>
          <h3>Assign an advisor</h3>
          <p>Assign or reassign an advising student. The backend preserves schedule, requests, plans, and advisor history.</p>
          <form onSubmit={assignAdvisor}>
            <label className="kit-field" htmlFor="adv-assign-student"><span>Advising student ID</span>
              <span className="adv-search"><SearchIcon /><input id="adv-assign-student" className="adv-search-input" value={studentId} onChange={(event) => setStudentId(event.target.value)} placeholder="52-1234" required /></span>
            </label>
            <label className="kit-field" htmlFor="adv-assign-email"><span>Advisor GUC email</span>
              <span className="adv-search"><SearchIcon /><input id="adv-assign-email" className="adv-search-input" type="email" value={assignmentEmail} onChange={(event) => setAssignmentEmail(event.target.value)} placeholder="advisor@guc.edu.eg" required /></span>
            </label>
            <div className="adv-actions"><BusyButton type="submit" busy={busy === 'assign'} busyLabel="Saving..." disabled={Boolean(busy)}>Assign advisor</BusyButton></div>
          </form>
        </article>
      </div>
    </section>
  );
}

function AdvisorDashboard({ user }) {
  return <section className="role-dashboard" aria-label="Advisor dashboard">
    <div className="dashboard-intro"><div><p className="eyebrow">Advisor workspace</p><h2>Welcome, {user.fullName}</h2></div><span className="role-badge">Advisor</span></div>
    <article className="kit-card adv-panel">
      <p className="requirement-label">Requirement 13</p>
      <h3>Advising system membership</h3>
      <p>Your coordinator manages access to the advising system. You will receive an email at <strong>{user.email}</strong> whenever you are added or removed.</p>
    </article>
  </section>;
}

function AdvisingStudentDashboard({ token }) {
  const [advisor, setAdvisor] = useState(null);
  const [state, setState] = useState('loading');

  useEffect(() => {
    let active = true;
    authenticatedRequest('/advising-students/me/advisor', token)
      .then((result) => { if (active) { setAdvisor(result.advisor); setState('ready'); } })
      .catch((error) => { if (active) { setAdvisor(error.message); setState('error'); } });
    return () => { active = false; };
  }, [token]);

  return <section className="role-dashboard" aria-label="Advising student dashboard">
    <div className="dashboard-intro"><div><p className="eyebrow">Advising student workspace</p><h2>My advisor</h2></div><span className="role-badge">Advising student</span></div>
    <p className="requirement-label">Requirement 15</p>
    {state === 'loading' && <Skeleton lines={3} label="Loading your advisor" />}
    {state === 'ready' && <article className="adv-idcard advisor-card" aria-label="My advisor">
      <span className="adv-avatar is-large" aria-hidden="true">{initials(advisor.fullName)}</span>
      <div><p className="eyebrow">Your advisor</p><h3>{advisor.fullName}</h3><a href={`mailto:${advisor.email}`}>{advisor.email}</a></div>
      <p>Your coordinator maintains advisor assignments and the assignment history.</p>
    </article>}
    {state === 'error' && <article className="adv-idcard" aria-label="My advisor">
      <span className="adv-avatar is-large is-muted" aria-hidden="true">?</span>
      <div><p className="eyebrow">Your advisor</p><h3>No advisor assigned</h3></div>
      <p>{advisor}</p>
    </article>}
  </section>;
}

export default function RoleDashboard({ session }) {
  const { token, user } = session;
  if (user.role === 'coordinator') return <CoordinatorDashboard token={token} />;
  if (user.role === 'advisor') return <AdvisorDashboard user={user} />;
  if (user.role === 'advising_student') return <AdvisingStudentDashboard token={token} />;
  return <section className="role-dashboard"><div className="dashboard-intro"><div><p className="eyebrow">Your workspace</p><h2>Welcome, {user.fullName}</h2></div><span className="role-badge">{user.role.replaceAll('_', ' ')}</span></div><EmptyState title="No advising actions">There are no advising actions assigned to this role.</EmptyState></section>;
}
