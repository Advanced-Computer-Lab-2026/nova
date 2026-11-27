import React, { useEffect, useRef, useState } from 'react';
import { kindLabel, valueLabel } from './SchedulingPreferences.jsx';
import MandatoryCourses from './pages/advising/MandatoryCourses.jsx';
import { BusyButton, EmptyState, formatDateTime, Pill, Skeleton } from './pages/pageKit.jsx';
import './pages/pageKit.css';
import './pages/advising/advising.css';

// Display only: the six teaching days, so a chosen day shows as the lit segment.
const WEEK = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday'];
const KIND_TONES = { preferred_day: 'success', avoided_day: 'warning', day_off: 'violet', preferred_time: 'success', avoided_time: 'warning', preferred_group: 'info' };

function PreferenceValue({ value }) {
  if (WEEK.includes(value)) {
    return <ul className="adv-segments" aria-label={valueLabel(value)}>
      {WEEK.map(day => <li key={day} className={day === value ? 'is-on' : undefined} aria-hidden={day === value ? undefined : 'true'}>{valueLabel(day).slice(0, 3)}</li>)}
    </ul>;
  }
  return <span className="adv-value">{valueLabel(value)}</span>;
}

function SearchIcon() {
  return <svg className="adv-search-icon" width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
}

// Req 58: an Advisor or Coordinator views a student's latest submitted preferences while preparing the draft schedule.
function StudentPreferencesView({ studentId, token, request, showStudent = false, onLoaded }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    setError('');
    request(`/scheduling-preferences/students/${encodeURIComponent(studentId)}`, token)
      .then(result => { setData(result); onLoaded?.(true); })
      .catch(fetchError => { setError(fetchError.message); onLoaded?.(false); });
    // onLoaded only reports the result; it does not need to re-run the request.
  }, [studentId, token, request]);

  if (error) return <div className="notice error" role="alert">{error}</div>;
  if (!data) return <Skeleton lines={3} label="Loading preferences" />;

  return (
    <div className="preferences-view adv-prefs">
      {showStudent && <p className="adv-pref-student"><strong>{data.student.fullName}</strong> · {data.student.studentId} · {data.student.email}</p>}
      {data.submitted ? <>
        <p className="section-hint">
          {data.term && <>For {data.term.season} {data.term.academicYear} · </>}
          Last updated {formatDateTime(data.updatedAt)}
        </p>
        {data.preferences.length > 0 && <p className="priority-label">Ranked by priority (1 = most important)</p>}
        {data.preferences.length ? <ol className="adv-pref-list">
          {data.preferences.map(item => (
            <li className="adv-pref-item" key={`${item.kind}-${item.value}`}>
              <span className="adv-pref-rank" title="Priority" aria-label={`Priority ${item.priority}`}>{item.priority}</span>
              <span className="adv-pref-body">
                <Pill tone={KIND_TONES[item.kind] ?? 'muted'}>{kindLabel(item.kind)}</Pill>
                <PreferenceValue value={item.value} />
              </span>
            </li>
          ))}
        </ol> : <EmptyState title="No ranked preferences">The student submitted a note but no ranked preferences.</EmptyState>}
        {data.note && <blockquote className="adv-pref-note"><strong>Note:</strong> {data.note}</blockquote>}
      </> : <EmptyState title="No preferences submitted">This student has not submitted scheduling preferences. A schedule can still be created.</EmptyState>}
      <p className="section-hint">Satisfy preferences only when feasible. All academic and scheduling rules still apply.</p>
    </div>
  );
}

export function CreateAdvisingDraft({ studentId, token, request, onChanged, existingDraft = false }) {
  const editorRef = useRef(null);
  const continueEditing = () => {
    editorRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    editorRef.current?.focus({ preventScroll: true });
  };
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  async function createDraft() {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await request(`/schedules/students/${encodeURIComponent(studentId)}/draft`, token, { method: 'POST' });
      setFeedback({ type: 'success', message: result.message });
      await onChanged?.();
      requestAnimationFrame(continueEditing);
    } catch (error) {
      setFeedback({ type: 'error', message: error.message });
    } finally {
      setBusy(false);
    }
  }
  return <><section className="draft-action adv-draft" aria-labelledby="draft-action-title">
    <h3 id="draft-action-title">Draft schedule</h3>
    <p className="section-hint">{existingDraft || feedback?.type === 'success' ? 'Continue selecting courses for this student’s draft.' : 'Create a draft for the advising term. The preferences above are optional.'}</p>
    {feedback && <div className={`notice ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
      <strong>{feedback.type === 'error' ? 'Draft not confirmed' : 'Draft created'}</strong>
      <div>{feedback.message}</div>
      {feedback.type === 'error' && <div>Check the student’s schedule before retrying if the connection was interrupted.</div>}
    </div>}
    <BusyButton className="primary-button draft-action-button" type="button" busy={busy} busyLabel="Creating…" onClick={existingDraft || feedback?.type === 'success' ? continueEditing : createDraft}>
      {existingDraft || feedback?.type === 'success' ? 'Continue editing' : 'Create draft schedule'}
    </BusyButton>
  </section><div ref={editorRef} tabIndex={-1} className="draft-editor-target"><MandatoryCourses key={studentId} studentId={studentId} token={token} request={request} onChanged={onChanged} revision={feedback?.type === 'success' ? 1 : 0} /></div></>;
}

// Coordinators have no student list, so they look a student up by GUC student ID.
export function CoordinatorPreferenceLookup({ token, request }) {
  const [input, setInput] = useState('');
  const [studentId, setStudentId] = useState('');
  // Whether the looked-up student exists; the draft tools only appear for a real student,
  // so an unknown ID shows one clear message instead of two errors.
  const [found, setFound] = useState(null);

  return (
    <div className="kit-page">
      <header className="kit-header">
        <div>
          <h1>Student scheduling preferences</h1>
          <p className="kit-hint">Enter an advising student’s ID (XX-XXXX) to view their latest submitted preferences.</p>
        </div>
      </header>
      <section className="kit-card" aria-label="Look up a student">
        <form className="adv-lookup-form" role="search" onSubmit={e => { e.preventDefault(); setFound(null); setStudentId(input.trim()); }}>
          <span className="adv-search"><SearchIcon /><input className="adv-search-input" aria-label="Student ID" value={input} onChange={e => setInput(e.target.value)} placeholder="e.g. 61-1001" required /></span>
          <button className="primary-button" type="submit">View preferences</button>
        </form>
        {studentId ? <div className="candidate-results adv-results"><StudentPreferencesView key={`prefs-${studentId}`} studentId={studentId} token={token} request={request} showStudent onLoaded={setFound} />
          {found === false && <p className="section-hint">Check the student ID (for example 61-1001) and try again.</p>}
          {found && <CreateAdvisingDraft key={`draft-${studentId}`} studentId={studentId} token={token} request={request} />}</div>
          : <EmptyState title="Look up a student">Enter a student ID above to see their ranked preferences and start a draft.</EmptyState>}
      </section>
    </div>
  );
}

export default StudentPreferencesView;
