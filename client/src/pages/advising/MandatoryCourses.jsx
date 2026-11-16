import React, { useEffect, useRef, useState } from 'react';
import { BusyButton, Skeleton, EmptyState } from '../pageKit.jsx';

export default function MandatoryCourses({ studentId, token, request, revision = 0, onChanged }) {
  const [data, setData] = useState(null);
  const [scheduleId, setScheduleId] = useState('');
  const [selected, setSelected] = useState([]);
  const [removal, setRemoval] = useState('');
  const removalRef = useRef(null);
  useEffect(() => {
    if (removal) {
      removalRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      removalRef.current?.querySelector('textarea')?.focus({ preventScroll: true });
    }
  }, [removal]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const path = `/advising-students/${encodeURIComponent(studentId)}`;
  useEffect(() => {
    let active = true;
    setLoading(true);
    request(`${path}/mandatory-selection`, token).then(result => {
      if (!active) return;
      setData(result);
      setScheduleId(current => result.drafts.some(d => d.id === current) ? current : result.drafts[0]?.id || '');
    }).catch(error => { if (active) setFeedback({ type: 'error', message: error.message }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [path, token, request, refresh, revision]);
  const draft = data?.drafts.find(d => d.id === scheduleId);
  const addedHours = (data?.candidates || []).filter(c => selected.includes(c._id)).reduce((n, c) => n + c.creditHours, 0);
  async function submit(kind) {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await request(`${path}/${kind === 'add' ? 'mandatory-selection' : 'mandatory-removal-requests'}`, token, {
        method: 'POST', body: kind === 'add' ? { scheduleId, courseIds: selected } : { courseId: removal, reason }
      });
      setFeedback({ type: 'success', message: result.message });
      if (kind === 'add') setSelected([]);
      else { setRemoval(''); setReason(''); }
      setRefresh(n => n + 1);
      onChanged?.();
    } catch (error) { setFeedback({ type: 'error', message: error.message }); }
    finally { setBusy(false); }
  }
  return <section className="draft-action">
    <h3>Mandatory courses</h3>
    <p className="section-hint">Select mandatory courses before adding other courses. Pending removal requests do not change the mandatory list.</p>
    {feedback && <div className={`notice ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</div>}
    <button className="text-button" type="button" disabled={busy || loading} onClick={() => { setSelected([]); setFeedback(null); setRefresh(n => n + 1); }}>Refresh courses</button>
    {loading && <Skeleton rows lines={3} label="Loading mandatory courses" />}
    {data && <>
      {data.drafts.length ? <label className="mandatory-draft-label">Draft term
        <select value={scheduleId} disabled={busy || loading} onChange={e => { setScheduleId(e.target.value); setSelected([]); }}>
          {data.drafts.map(d => <option key={d.id} value={d.id}>{d.term}</option>)}
        </select>
      </label> : <EmptyState title="No editable draft">Create a draft above, then refresh the courses.</EmptyState>}
      {draft && <p>Used: {draft.hours} h · Selected: {addedHours} h · Allowance: {data.allowance.allowedHours ?? 'Unavailable'} h</p>}
      {draft?.bachelorProject && <div className="notice">Bachelor-project limits apply. Courses alongside the project require the separate extra-hours approval and settlement workflow before they can be used.</div>}
      {!data.candidates.length ? <EmptyState title="No mandatory courses">There are no failed or unattended courses awaiting selection.</EmptyState> :
        <ul className="mandatory-course-list">{data.candidates.map(course => {
          const inDraft = draft?.courseIds.includes(course._id);
          const offered = draft?.availableCourseIds.includes(course._id);
          return <li key={course._id}>
            <label><input type="checkbox" checked={inDraft || selected.includes(course._id)} disabled={busy || loading || !draft || inDraft || !offered} onChange={e => setSelected(ids => e.target.checked ? [...ids, course._id] : ids.filter(id => id !== course._id))} />
              <span><strong>{course.code} — {course.name}</strong><small>{course.creditHours} credit hours{inDraft ? ' · In draft' : draft && !offered ? ' · No published offering in this term' : ''}{course.pendingRemoval ? ' · Removal pending' : ''}</small></span>
            </label>
            {data.canRequestRemoval && <button className="secondary-button" type="button" disabled={busy || loading || course.pendingRemoval} onClick={() => { setRemoval(course._id); setReason(''); }}>Request removal</button>}
          </li>;
        })}</ul>}
      {draft && <BusyButton busy={busy} busyLabel="Saving…" disabled={loading || !selected.length} onClick={() => submit('add')}>Add selected mandatory courses</BusyButton>}
      {removal && <form ref={removalRef} className="mandatory-removal-form" onSubmit={e => { e.preventDefault(); submit('remove'); }}>
        <h4>Request removal of {data.candidates.find(c => c._id === removal)?.code}</h4>
        <p className="section-hint">Explain the makeup eligibility correction or deferral. Deferral cases include more than 157 completed hours or restricted CS, Math or Physics course pairs. A first makeup is always available; a second is available only with one or two failed courses. The coordinator reviews your reason.</p>
        <label>Reason (required)<textarea required maxLength={1000} rows={4} value={reason} disabled={busy} onChange={e => setReason(e.target.value)} /></label>
        <div className="kit-actions"><BusyButton type="submit" busy={busy} busyLabel="Submitting…" disabled={!reason.trim()}>Submit removal request</BusyButton>
          <button className="secondary-button" type="button" disabled={busy} onClick={() => setRemoval('')}>Cancel</button></div>
      </form>}
    </>}
  </section>;
}
