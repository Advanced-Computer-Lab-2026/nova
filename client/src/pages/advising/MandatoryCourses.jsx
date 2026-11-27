import React, { useEffect, useRef, useState } from 'react';
import { BusyButton, Skeleton, EmptyState, Pill } from '../pageKit.jsx';
import { Expand } from '../../theme/nebulaMotion.jsx';
import '../pageKit.css';
import './advising.css';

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
  const removalCourse = data?.candidates.find(c => c._id === removal);
  return <section className="draft-action adv-mandatory">
    <div className="adv-mandatory-head">
      <div>
        <h3>Mandatory courses</h3>
        <p className="section-hint">Select mandatory courses before adding other courses. Pending removal requests do not change the mandatory list.</p>
      </div>
      <button className="secondary-button" type="button" disabled={busy || loading} onClick={() => { setSelected([]); setFeedback(null); setRefresh(n => n + 1); }}>Refresh courses</button>
    </div>
    {feedback && <div className={`notice ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</div>}
    {loading && <Skeleton rows lines={3} label="Loading mandatory courses" />}
    {data && <>
      {data.drafts.length ? <label className="kit-field mandatory-draft-label">Draft term
        <select value={scheduleId} disabled={busy || loading} onChange={e => { setScheduleId(e.target.value); setSelected([]); }}>
          {data.drafts.map(d => <option key={d.id} value={d.id}>{d.term}</option>)}
        </select>
      </label> : <EmptyState title="No editable draft">Create a draft above, then refresh the courses.</EmptyState>}
      {draft && <dl className="adv-hours" aria-label="Credit hours">
        <div><dt>Used</dt><dd>{draft.hours} h</dd></div>
        <div><dt>Selected</dt><dd>{addedHours} h</dd></div>
        <div><dt>Allowance</dt><dd>{draft.limit ?? 'Unavailable'}{draft.limit != null ? ' h' : ''}</dd></div>
      </dl>}
      {draft?.bachelorProject && <div className="notice">Bachelor-project limits apply. Courses alongside the project require the separate extra-hours approval and settlement workflow before they can be used.</div>}
      {!data.candidates.length ? <EmptyState title="No mandatory courses">There are no failed or unattended courses awaiting selection.</EmptyState> :
        <ul className="adv-checklist mandatory-course-list">{data.candidates.map(course => {
          const inDraft = draft?.courseIds.includes(course._id);
          const offered = draft?.availableCourseIds.includes(course._id);
          const checked = inDraft || selected.includes(course._id);
          const locked = busy || loading || !draft || inDraft || !offered;
          return <li key={course._id} className={`${checked ? 'is-checked' : ''}${locked ? ' is-locked' : ''}`}>
            <label><input className="adv-check" type="checkbox" checked={checked} disabled={locked} onChange={e => setSelected(ids => e.target.checked ? [...ids, course._id] : ids.filter(id => id !== course._id))} />
              <span><strong>{course.code} — {course.name}</strong><small>{course.creditHours} credit hours</small>
                {(inDraft || (draft && !offered) || course.pendingRemoval) && <span className="adv-tags">
                  {inDraft && <Pill tone="success">In draft</Pill>}
                  {draft && !offered && !inDraft && <Pill tone="muted">No published offering in this term</Pill>}
                  {course.pendingRemoval && <Pill tone="warning">Removal pending</Pill>}
                </span>}
              </span>
            </label>
            {data.canRequestRemoval && <button className="secondary-button" type="button" disabled={busy || loading || course.pendingRemoval} onClick={() => { setRemoval(course._id); setReason(''); }}>Request removal</button>}
          </li>;
        })}</ul>}
      {draft && addedHours > 0 && draft.limit != null && draft.hours + addedHours > draft.limit && <p role="status">The selection exceeds this draft’s allowance.</p>}
      {draft && <div><BusyButton busy={busy} busyLabel="Saving…" disabled={loading || !selected.length || draft.limit == null || draft.hours + addedHours > draft.limit} onClick={() => submit('add')}>Add selected mandatory courses</BusyButton></div>}
      <Expand open={Boolean(removal)}>
        <form ref={removalRef} className="adv-removal-form mandatory-removal-form" onSubmit={e => { e.preventDefault(); submit('remove'); }}>
          <h4>Request removal of {removalCourse?.code}</h4>
          <p>Explain the makeup eligibility correction or deferral. Deferral cases include more than 157 completed hours or restricted CS, Math or Physics course pairs. A first makeup is always available; a second is available only with one or two failed courses. The coordinator reviews your reason.</p>
          <label className="kit-field">Reason (required)<textarea required maxLength={1000} rows={4} value={reason} disabled={busy} onChange={e => setReason(e.target.value)} /></label>
          <div className="kit-actions"><button className="secondary-button" type="button" disabled={busy} onClick={() => setRemoval('')}>Cancel</button>
            <BusyButton type="submit" busy={busy} busyLabel="Submitting…" disabled={!reason.trim()}>Submit removal request</BusyButton></div>
        </form>
      </Expand>
    </>}
  </section>;
}
