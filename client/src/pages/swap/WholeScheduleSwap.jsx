import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Check } from 'lucide-react';
import {
  completeSwapRequest,
  createSwapRequest,
  getEligibleGroups,
  getMySwapRequests,
  getOpenSwapRequests,
  withdrawSwapRequest
} from '../../api/wholeScheduleSwaps.js';
import { getMySchedule } from '../../api/schedules.js';
import { BusyButton, ConfirmDialog, EmptyState, formatDateTime, Pill, Skeleton } from '../pageKit.jsx';
import '../pageKit.css';
import './swap.css';

const TABS = [
  { id: 'request', label: 'Request a swap' },
  { id: 'open', label: 'Open requests' },
  { id: 'mine', label: 'My requests' }
];
const STATUS_TONE = { open: 'info', completed: 'success', withdrawn: 'muted', expired: 'warning' };
const typeLabel = (type) => `${type.charAt(0).toUpperCase()}${type.slice(1)}`;

function ErrorNotice({ message, onRetry }) {
  return (
    <div className="notice error swap-notice-error" role="alert">
      <span>{message}</span>
      {onRetry && <button type="button" className="text-button" onClick={onRetry}>Retry</button>}
    </div>
  );
}

// A session's place in the week, used to compare two groups: same course, type, day and start.
const sessionKey = (courseCode, slot) => `${courseCode}|${slot.type}|${slot.day}|${slot.startTime}`;
const sessionKeys = (courses) => new Set((courses ?? []).flatMap((course) => course.slots.map((slot) => sessionKey(course.courseCode, slot))));

// One group's courses with their lecture, tutorial and lab sessions (read-only).
// `courses` can come from a template or from a saved copy of a schedule; both use the same fields.
// With `compareTo` (the keys of another group), sessions at the same time glow teal and moved ones violet.
function GroupCourses({ courses, compareTo }) {
  if (!courses?.length) return <p className="swap-muted">No courses to show.</p>;
  // Same order (by course code) in every group, so two schedules line up when compared.
  return [...courses].sort((a, b) => String(a.courseCode).localeCompare(String(b.courseCode))).map((course) => (
    <div className="swap-course" key={course.courseCode}>
      <strong>{course.courseCode} <span className="swap-muted">{course.courseName}</span></strong>
      <div className="swap-slots">
        {course.slots.map((slot, index) => {
          const compared = compareTo ? (compareTo.has(sessionKey(course.courseCode, slot)) ? ' is-same' : ' is-diff') : '';
          return (
            <span className={`swap-slot is-${slot.type}${compared}`} key={`${slot.type}-${slot.day}-${slot.startTime}-${index}`}>
              <b>{typeLabel(slot.type)} {slot.groupNumber}</b> {slot.day.slice(0, 3)} {slot.startTime}–{slot.endTime} · {slot.room}
              {slot.remainingCapacity !== undefined && ` · ${slot.remainingCapacity} seats`}
            </span>
          );
        })}
      </div>
    </div>
  ));
}

function GroupBox({ title, group, yours, compareTo }) {
  return (
    <section className={`swap-group ${yours ? 'is-yours' : ''}`}>
      <h4>{title}{group?.groupNumber ? ` · Group ${group.groupNumber}` : ''}</h4>
      <GroupCourses courses={group?.courses} compareTo={compareTo} />
    </section>
  );
}

function CompareLegend() {
  return (
    <p className="swap-legend">
      <span className="is-same">Same time as now</span><span className="is-diff">Different time</span>
    </p>
  );
}

// Submitted, then open, then how it ended: a request's path as three dots on a line.
function RequestProgress({ status }) {
  const end = { completed: 'Completed', withdrawn: 'Withdrawn', expired: 'Expired' }[status] ?? 'Completed';
  const steps = [
    { label: 'Submitted', state: 'done' },
    { label: 'Open', state: status === 'open' ? 'current' : 'done' },
    { label: end, state: status === 'open' ? 'todo' : status === 'completed' ? 'done' : 'stopped' }
  ];
  return (
    <ol className="swap-progress" aria-label={`Request progress: ${status}`}>
      {steps.map((step) => (
        <li key={step.label} className={`is-${step.state}`}>
          <span className="swap-progress-dot" aria-hidden="true">{step.state === 'done' && <Check size={11} strokeWidth={3} />}</span>
          {step.label}
        </li>
      ))}
    </ol>
  );
}

// Req 35: the current schedule is read-only; the student only picks the groups they want.
function RequestTab({ token, onSubmitted }) {
  const [state, setState] = useState({ loading: true, error: '' });
  const [schedule, setSchedule] = useState(null);
  const [eligible, setEligible] = useState(null);
  const [hasOpen, setHasOpen] = useState(false);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState({ error: '', success: '' });

  const load = useCallback(async () => {
    setState({ loading: true, error: '' });
    try {
      const [mine, groups, requests] = await Promise.all([getMySchedule(token), getEligibleGroups(token), getMySwapRequests(token)]);
      setSchedule(mine.schedule);
      setEligible(groups);
      setHasOpen(requests.requests.some((item) => item.role === 'submitted' && item.status === 'open'));
      setSelected([]);
      setState({ loading: false, error: '' });
    } catch (error) {
      setState({ loading: false, error: error.message });
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const toggle = (templateId) =>
    setSelected((current) => (current.includes(templateId) ? current.filter((id) => id !== templateId) : [...current, templateId]));

  async function submit() {
    setBusy(true);
    setResult({ error: '', success: '' });
    try {
      const response = await createSwapRequest(token, selected);
      setConfirming(false);
      setResult({ error: '', success: response.message });
      setHasOpen(true);
      setSelected([]);
      onSubmitted?.();
    } catch (error) {
      setConfirming(false);
      setResult({ error: error.message, success: '' });
    } finally {
      setBusy(false);
    }
  }

  if (state.loading) return <Skeleton lines={5} label="Loading your schedule and eligible groups" />;
  if (state.error) return <ErrorNotice message={state.error} onRetry={load} />;

  const currentCourses = (schedule?.courses ?? []).map((course) => ({ courseCode: course.code, courseName: course.name, slots: course.slots }));
  const currentKeys = sessionKeys(currentCourses);
  const swapOpen = eligible?.swapOpen !== false;
  const groups = eligible?.groups ?? [];
  const blocked = !swapOpen ? 'The whole-schedule swap deadline has passed.'
    : hasOpen ? 'You already have an open swap request. Withdraw it in “My requests” before submitting a new one.' : '';

  return (
    <div className="swap-compare">
      <section className="kit-card">
        <div className="kit-card-heading">
          <div><h2>Your current schedule</h2></div>
          <Pill tone="muted">Group {schedule?.groupNumber ?? '—'}</Pill>
        </div>
        <p className="swap-note">This is taken from your processed schedule and cannot be edited here.</p>
        <div className="swap-group" style={{ marginTop: 12 }}>
          <GroupCourses courses={currentCourses} />
        </div>
      </section>

      <span className="swap-arrow" aria-hidden="true"><ArrowRight size={22} /></span>

      <section className="kit-card">
        <div className="kit-card-heading">
          <div><h2>Groups you would move to</h2></div>
          {eligible?.swapDeadline && <span className="swap-muted">Swap deadline: {formatDateTime(eligible.swapDeadline)}</span>}
        </div>
        {result.success && <div className="notice success" role="status">{result.success}</div>}
        {result.error && <ErrorNotice message={result.error} />}
        {blocked && <div className="notice" role="status">{blocked}</div>}
        {groups.length === 0 ? (
          <EmptyState title="No eligible groups">
            A swap needs another group with exactly the same courses as yours, and there is none this term. You can still see who wants your group under “Open requests”.
          </EmptyState>
        ) : (
          <div className="swap-list">
            <CompareLegend />
            {groups.map((group) => (
              <label key={group.templateId} className={`swap-choice ${selected.includes(group.templateId) ? 'is-selected' : ''}`}>
                <input type="checkbox" checked={selected.includes(group.templateId)} disabled={Boolean(blocked) || busy} onChange={() => toggle(group.templateId)} />
                <GroupBox title={`${group.major} · Semester ${group.semester}`} group={group} compareTo={currentKeys} />
              </label>
            ))}
          </div>
        )}
        <div className="kit-actions">
          <BusyButton type="button" busy={busy} busyLabel="Submitting…" disabled={Boolean(blocked) || selected.length === 0} onClick={() => setConfirming(true)}>
            Submit swap request
          </BusyButton>
          <span className="kit-save-state">{selected.length} group{selected.length === 1 ? '' : 's'} selected</span>
        </div>
      </section>

      {confirming && (
        <ConfirmDialog title="Submit this swap request?" confirmLabel="Submit request" busyLabel="Submitting…" busy={busy} tone="primary" onConfirm={submit} onCancel={() => setConfirming(false)}>
          Another student in one of your {selected.length} chosen group{selected.length === 1 ? '' : 's'} can complete it and you will move to their group. You can withdraw it until someone completes it or the deadline passes.
        </ConfirmDialog>
      )}
    </div>
  );
}

// Reqs 36 and 37: requests from other students that match the student's group, and completing one.
function OpenTab({ token }) {
  const [data, setData] = useState(null);
  const [state, setState] = useState({ loading: true, error: '' });
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState({ error: '', success: '' });

  const load = useCallback(async () => {
    setState({ loading: true, error: '' });
    try {
      setData(await getOpenSwapRequests(token));
      setState({ loading: false, error: '' });
    } catch (error) {
      setState({ loading: false, error: error.message });
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  async function complete() {
    setBusy(true);
    try {
      const response = await completeSwapRequest(token, target.id);
      setResult({ error: '', success: response.message });
    } catch (error) {
      setResult({ error: error.message, success: '' });
    } finally {
      setBusy(false);
      setTarget(null);
      load();
    }
  }

  if (state.loading) return <Skeleton lines={5} rows label="Loading open requests" />;
  if (state.error) return <ErrorNotice message={state.error} onRetry={load} />;

  const requests = data?.requests ?? [];
  return (
    <div className="swap-list">
      <section className="kit-card">
        <div className="kit-card-heading">
          <div><h2>Open swap requests you can complete</h2></div>
          <span className="swap-muted">Your group: {data?.yourGroupNumber ?? '—'}</span>
        </div>
        <p className="swap-note">These students want a group you are in. Their names are never shown. Completing a request exchanges both schedules at once and cannot be undone.</p>
        {result.success && <div className="notice success" role="status" style={{ marginTop: 12 }}>{result.success}</div>}
        {result.error && <div style={{ marginTop: 12 }}><ErrorNotice message={result.error} /></div>}
        {data && !data.swapOpen && <div className="notice" role="status" style={{ marginTop: 12 }}>The whole-schedule swap deadline has passed.</div>}
      </section>
      {requests.length === 0 ? (
        <EmptyState title="No open requests for your group" action={<button type="button" className="secondary-button" onClick={load}>Refresh</button>}>
          When another student asks for your group, the request appears here.
        </EmptyState>
      ) : requests.map((request) => (
        <article className="swap-card" key={request.id}>
          <header>
            <h3>Request from {formatDateTime(request.submittedAt)}</h3>
            <BusyButton type="button" busy={busy && target?.id === request.id} busyLabel="Completing…" disabled={busy} onClick={() => setTarget(request)}>
              Complete swap
            </BusyButton>
          </header>
          <div className="swap-columns has-arrow">
            <GroupBox title="You would move to" group={request.requesterGroup} />
            <span className="swap-arrow is-inline" aria-hidden="true"><ArrowRight size={20} style={{ transform: 'scaleX(-1)' }} /></span>
            {request.desiredGroups.map((group) => (
              <GroupBox key={group.templateId} title={String(group.groupNumber) === String(data.yourGroupNumber) ? 'Your current group' : 'Also accepted'} group={group} yours={String(group.groupNumber) === String(data.yourGroupNumber)} />
            ))}
          </div>
        </article>
      ))}
      {target && (
        <ConfirmDialog title="Complete this swap?" confirmLabel="Complete swap" busyLabel="Completing…" busy={busy} tone="primary" onConfirm={complete} onCancel={() => setTarget(null)}>
          You will move to group {target.requesterGroup.groupNumber} and the other student will take your current group. This cannot be undone.
        </ConfirmDialog>
      )}
    </div>
  );
}

// Reqs 38 and 39: the student's own requests with their statuses, and withdrawing an open one.
function MineTab({ token, refreshKey }) {
  const [requests, setRequests] = useState(null);
  const [state, setState] = useState({ loading: true, error: '' });
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState({ error: '', success: '' });

  const load = useCallback(async () => {
    setState({ loading: true, error: '' });
    try {
      setRequests((await getMySwapRequests(token)).requests);
      setState({ loading: false, error: '' });
    } catch (error) {
      setState({ loading: false, error: error.message });
    }
  }, [token]);

  useEffect(() => { load(); }, [load, refreshKey]);

  async function withdraw() {
    setBusy(true);
    try {
      const response = await withdrawSwapRequest(token, target.id);
      setResult({ error: '', success: response.message });
    } catch (error) {
      setResult({ error: error.message, success: '' });
    } finally {
      setBusy(false);
      setTarget(null);
      load();
    }
  }

  if (state.loading) return <Skeleton lines={5} rows label="Loading your swap requests" />;
  if (state.error) return <ErrorNotice message={state.error} onRetry={load} />;

  return (
    <div className="swap-list">
      <section className="kit-card">
        <div className="kit-card-heading">
          <div><h2>My swap requests</h2></div>
        </div>
        {result.success && <div className="notice success" role="status">{result.success}</div>}
        {result.error && <ErrorNotice message={result.error} />}
        <p className="swap-note">Requests you submitted, and requests you completed for another student.</p>
      </section>
      {requests.length === 0 ? (
        <EmptyState title="No swap requests yet">Use “Request a swap” to ask for another group with the same courses.</EmptyState>
      ) : requests.map((request) => (
        <article className="swap-card" key={request.id}>
          <header>
            <div>
              <h3>{request.role === 'submitted' ? 'Request you submitted' : 'Swap you completed'}</h3>
              <small>{formatDateTime(request.submittedAt)}</small>
            </div>
            <Pill tone={STATUS_TONE[request.status]}>{request.statusLabel}</Pill>
          </header>
          {request.role === 'submitted' && <RequestProgress status={request.status} />}
          <div className="swap-columns">
            <GroupBox title={request.role === 'submitted' ? 'Your group when requested' : 'Your previous group'} group={request.fromGroup} />
            {request.toGroup && <GroupBox title={request.role === 'completed' || request.status === 'completed' ? 'Your new group' : 'Group'} group={request.toGroup} yours />}
            {request.status !== 'completed' && request.desiredGroups.map((group) => <GroupBox key={group.templateId} title="Desired group" group={group} />)}
          </div>
          {request.status === 'completed' && <small>Completed {formatDateTime(request.completedAt)}</small>}
          {request.status === 'withdrawn' && <small>Withdrawn {formatDateTime(request.withdrawnAt)}{request.withdrawnReason ? ` · ${request.withdrawnReason}` : ''}</small>}
          {request.status === 'expired' && <small>Expired {formatDateTime(request.expiredAt)} because the swap deadline passed.</small>}
          {request.groupChanged && <div className="notice" role="status">Your group changed after you submitted this request, so no one can complete it. Withdraw it and submit a new one.</div>}
          {request.role === 'submitted' && request.status === 'open' && (
            <div className="kit-actions" style={{ marginTop: 0 }}>
              <button type="button" className="danger-button" disabled={busy} onClick={() => setTarget(request)}>Withdraw request</button>
            </div>
          )}
        </article>
      ))}
      {target && (
        <ConfirmDialog title="Withdraw this swap request?" confirmLabel="Withdraw request" busyLabel="Withdrawing…" busy={busy} onConfirm={withdraw} onCancel={() => setTarget(null)}>
          No one will be able to complete it any more. You can submit a new request afterwards.
        </ConfirmDialog>
      )}
    </div>
  );
}

// Reqs 35-39: whole-schedule swaps for normal students.
function WholeScheduleSwap({ session }) {
  const { token } = session;
  const [tab, setTab] = useState('request');
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="kit-page">
      <header className="kit-header">
        <div>
          <h1>Schedule swaps</h1>
          <p className="kit-hint">Swap your whole standard schedule with another student who has exactly the same courses, before the swap deadline.</p>
        </div>
      </header>
      <div className="swap-tabs" role="tablist" aria-label="Schedule swap sections">
        {TABS.map((item) => (
          <button key={item.id} type="button" role="tab" id={`swap-tab-${item.id}`} aria-selected={tab === item.id} aria-controls="swap-panel" onClick={() => setTab(item.id)}>
            {tab === item.id && <motion.span layoutId="swap-tab-pill" className="swap-tab-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <span className="swap-tab-label">{item.label}</span>
          </button>
        ))}
      </div>
      <div id="swap-panel" role="tabpanel" aria-labelledby={`swap-tab-${tab}`}>
        {tab === 'request' && <RequestTab token={token} onSubmitted={() => setRefreshKey((key) => key + 1)} />}
        {tab === 'open' && <OpenTab token={token} />}
        {tab === 'mine' && <MineTab token={token} refreshKey={refreshKey} />}
      </div>
    </div>
  );
}

export default WholeScheduleSwap;
