import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { appointments as api } from '../../api/sprint3.js';
import { BusyButton, ConfirmDialog, EmptyState, FieldError, Pill, Skeleton, formatDateTime } from '../pageKit.jsx';
import { FormDialog, Tabs, formatCampusDate, timeRange, todayInput } from '../sprint3Kit.jsx';

const STATUS_TONE = { booked: 'info', attended: 'success', no_show: 'danger', cancelled: 'muted', rescheduled: 'violet' };
const STATUS_LABEL = { booked: 'Booked', attended: 'Attended', no_show: 'No-show', cancelled: 'Cancelled', rescheduled: 'Rescheduled' };
const StatusPill = ({ status }) => <Pill tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Pill>;
const placeOf = (item) => (item.mode === 'online'
  ? <a href={item.onlineLink} target="_blank" rel="noreferrer noopener">Online meeting link</a>
  : item.location);
const when = (item) => `${formatCampusDate(item.date)}, ${timeRange(item.startTime, item.endTime)}`;

function groupByDate(slots) {
  const groups = new Map();
  slots.forEach((slot) => { if (!groups.has(slot.date)) groups.set(slot.date, []); groups.get(slot.date).push(slot); });
  return [...groups.entries()];
}

// Extra feature: advising appointment booking. One page, three views by role.
export default function Appointments({ session }) {
  const role = session.user.role;
  return (
    <div className="kit-page s3-page">
      <header className="kit-header">
        <div>
          <p className="eyebrow">Advising</p>
          <h1>Advising appointments</h1>
          <p className="kit-hint">
            {role === 'advisor' && 'Publish meeting slots, see who booked them, and record the outcome with private notes.'}
            {role === 'advising_student' && 'Book a meeting with your advisor in the next two weeks. You can cancel or reschedule up to 2 hours before.'}
            {role === 'coordinator' && 'Every advising meeting across advisors, with filters and statistics.'}
          </p>
        </div>
      </header>
      {role === 'advisor' && <AdvisorView token={session.token} />}
      {role === 'advising_student' && <StudentView token={session.token} />}
      {role === 'coordinator' && <CoordinatorView token={session.token} />}
    </div>
  );
}

// ---------------- Advisor (E1, E2, E6, E8) ----------------
function AdvisorView({ token }) {
  const [tab, setTab] = useState('upcoming');
  const [slots, setSlots] = useState(null);
  const [durations, setDurations] = useState([15, 30]);
  const [upcoming, setUpcoming] = useState(null);
  const [past, setPast] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [editingSlot, setEditingSlot] = useState(null);
  const [deletingSlot, setDeletingSlot] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [notesFor, setNotesFor] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, b, c] = await Promise.all([api.mySlots(token), api.advisorMeetings(token, 'upcoming'), api.advisorMeetings(token, 'past')]);
      setSlots(a.slots); setDurations(a.durations); setUpcoming(b.meetings); setPast(c.meetings);
      setLoadError('');
    } catch (error) {
      setLoadError(error.message);
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function run(fn, after) {
    setBusy(true);
    try {
      const result = await fn();
      toast.success(result.message);
      after?.();
      await load();
      return result;
    } catch (error) {
      toast.error(error.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  const needsOutcome = (past ?? []).filter((meeting) => meeting.status === 'booked');
  const tabs = [
    { value: 'upcoming', label: 'Upcoming meetings', count: upcoming?.length ?? 0 },
    { value: 'slots', label: 'My slots', count: slots?.length ?? 0 },
    { value: 'past', label: 'Past meetings', count: past?.length ?? 0 },
    { value: 'history', label: 'Student history' }
  ];

  return (
    <>
      <div className="kit-toolbar s3-inline" style={{ justifyContent: 'space-between' }}>
        <Tabs tabs={tabs} value={tab} onChange={setTab} label="Appointment views" />
        <button type="button" className="primary-button" onClick={() => setPublishing(true)}>Publish slots</button>
      </div>
      {loadError && <div className="notice error" role="alert">{loadError} <button type="button" className="kit-link-button" onClick={load}>Retry</button></div>}
      {needsOutcome.length > 0 && tab !== 'past' && (
        <div className="notice warning" role="status">
          {needsOutcome.length} past meeting{needsOutcome.length === 1 ? '' : 's'} still need{needsOutcome.length === 1 ? 's' : ''} attended / no-show.{' '}
          <button type="button" className="kit-link-button" onClick={() => setTab('past')}>Record outcomes</button>
        </div>
      )}

      {tab === 'upcoming' && (
        <section className="kit-card" aria-labelledby="ap-upcoming-title">
          <div className="kit-card-heading"><h2 id="ap-upcoming-title">Upcoming meetings</h2></div>
          {!upcoming && <Skeleton rows lines={3} label="Loading meetings" />}
          {upcoming?.length === 0 && <EmptyState title="No upcoming meetings">When a student books one of your slots it appears here.</EmptyState>}
          {upcoming?.length > 0 && (
            <div className="kit-table-wrap">
              <table className="kit-table">
                <thead><tr><th scope="col">When</th><th scope="col">Student</th><th scope="col">Reason</th><th scope="col">Where</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
                <tbody>
                  {upcoming.map((meeting) => (
                    <tr key={meeting.id}>
                      <td className="is-nowrap"><strong>{when(meeting)}</strong></td>
                      <td>{meeting.student?.fullName}<small>{meeting.student?.studentId}</small></td>
                      <td>{meeting.reasonLabel}{meeting.note && <small>{meeting.note}</small>}</td>
                      <td>{placeOf(meeting)}</td>
                      <td>
                        <div className="kit-row-actions">
                          {meeting.started && <button type="button" className="secondary-button" onClick={() => setTab('past')}>Record outcome</button>}
                          <button type="button" className="secondary-button" onClick={() => setNotesFor(meeting)}>Notes</button>
                          {!meeting.started && <button type="button" className="danger-button" onClick={() => setCancelling(meeting)}>Cancel</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'slots' && (
        <section className="kit-card" aria-labelledby="ap-slots-title">
          <div className="kit-card-heading"><h2 id="ap-slots-title">My published slots</h2></div>
          {!slots && <Skeleton rows lines={3} label="Loading slots" />}
          {slots?.length === 0 && <EmptyState title="No slots published" action={<button type="button" className="primary-button" onClick={() => setPublishing(true)}>Publish slots</button>}>Students only see your free future slots.</EmptyState>}
          {slots?.length > 0 && groupByDate(slots).map(([date, items]) => (
            <div key={date} className="s3-day-group">
              <h3>{formatCampusDate(date)}</h3>
              <div className="kit-table-wrap">
                <table className="kit-table">
                  <thead><tr><th scope="col">Time</th><th scope="col">Length</th><th scope="col">Where</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
                  <tbody>
                    {items.map((slot) => (
                      <tr key={slot.id}>
                        <td className="is-nowrap"><strong>{timeRange(slot.startTime, slot.endTime)}</strong></td>
                        <td>{slot.durationMinutes} min</td>
                        <td>{placeOf(slot)}</td>
                        <td>{slot.isBooked ? <><Pill tone="info">Booked</Pill><small>{slot.booking?.student?.fullName} · {slot.booking?.reasonLabel}</small></> : <Pill tone="success">Free</Pill>}</td>
                        <td>
                          <div className="kit-row-actions">
                            {!slot.isBooked && <button type="button" className="secondary-button" onClick={() => setEditingSlot(slot)}>Edit</button>}
                            <button type="button" className="danger-button" onClick={() => setDeletingSlot(slot)}>Delete</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>
      )}

      {tab === 'past' && (
        <section className="kit-card" aria-labelledby="ap-past-title">
          <div className="kit-card-heading"><h2 id="ap-past-title">Past meetings</h2></div>
          {!past && <Skeleton rows lines={3} label="Loading meetings" />}
          {past?.length === 0 && <EmptyState title="No past meetings yet">After a meeting starts you can mark it attended or no-show here.</EmptyState>}
          {past?.length > 0 && (
            <div className="kit-table-wrap">
              <table className="kit-table">
                <thead><tr><th scope="col">When</th><th scope="col">Student</th><th scope="col">Reason</th><th scope="col">Outcome</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
                <tbody>
                  {past.map((meeting) => (
                    <tr key={meeting.id}>
                      <td className="is-nowrap"><strong>{when(meeting)}</strong></td>
                      <td>{meeting.student?.fullName}<small>{meeting.student?.studentId}</small></td>
                      <td>{meeting.reasonLabel}</td>
                      <td>{meeting.status === 'booked' ? <Pill tone="warning">Not recorded</Pill> : <StatusPill status={meeting.status} />}</td>
                      <td>
                        <div className="kit-row-actions">
                          <button type="button" className={meeting.status === 'attended' ? 'primary-button' : 'secondary-button'} disabled={busy} onClick={() => run(() => api.markOutcome(token, meeting.id, 'attended'))}>Attended</button>
                          <button type="button" className={meeting.status === 'no_show' ? 'danger-button' : 'secondary-button'} disabled={busy} onClick={() => run(() => api.markOutcome(token, meeting.id, 'no_show'))}>No-show</button>
                          <button type="button" className="secondary-button" onClick={() => setNotesFor(meeting)}>{meeting.meetingNotes ? 'Edit notes' : 'Add notes'}</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'history' && <HistoryLookup token={token} />}

      {publishing && <SlotDialog token={token} durations={durations} onClose={() => setPublishing(false)} onSaved={() => { setPublishing(false); setTab('slots'); load(); }} />}
      {editingSlot && <SlotDialog token={token} durations={durations} slot={editingSlot} onClose={() => setEditingSlot(null)} onSaved={() => { setEditingSlot(null); load(); }} />}
      {deletingSlot?.isBooked && (
        <FormDialog title="This slot is booked" onClose={() => setDeletingSlot(null)} wide={false}>
          <p>{deletingSlot.booking?.student?.fullName ?? 'A student'} booked {formatCampusDate(deletingSlot.date)}, {timeRange(deletingSlot.startTime, deletingSlot.endTime)}. Cancel the meeting first (Upcoming meetings), then delete the slot.</p>
          <div className="kit-actions">
            <button type="button" className="secondary-button" onClick={() => setDeletingSlot(null)}>Close</button>
            <button type="button" className="primary-button" onClick={() => { setDeletingSlot(null); setTab('upcoming'); }}>Go to upcoming meetings</button>
          </div>
        </FormDialog>
      )}
      {deletingSlot && !deletingSlot.isBooked && (
        <ConfirmDialog title="Delete this slot?" confirmLabel="Delete slot" busyLabel="Deleting" busy={busy}
          onConfirm={() => run(() => api.deleteSlot(token, deletingSlot.id), () => setDeletingSlot(null))} onCancel={() => setDeletingSlot(null)}>
          {`${formatCampusDate(deletingSlot.date)}, ${timeRange(deletingSlot.startTime, deletingSlot.endTime)} will no longer be bookable.`}
        </ConfirmDialog>
      )}
      {cancelling && <CancelDialog token={token} meeting={cancelling} asAdvisor onClose={() => setCancelling(null)} onDone={() => { setCancelling(null); load(); }} />}
      {notesFor && <NotesDialog token={token} meeting={notesFor} onClose={() => setNotesFor(null)} onSaved={() => { setNotesFor(null); load(); }} />}
    </>
  );
}

function SlotDialog({ token, durations, slot, onClose, onSaved }) {
  const [form, setForm] = useState(slot
    ? { date: slot.date, startTime: slot.startTime, endTime: slot.endTime, mode: slot.mode, location: slot.location, onlineLink: slot.onlineLink }
    : { date: '', startTime: '', endTime: '', durationMinutes: durations.includes(30) ? 30 : durations[0], mode: 'in_person', location: '', onlineLink: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const count = useMemo(() => {
    if (slot || !form.startTime || !form.endTime) return null;
    const minutes = (Number(form.endTime.slice(0, 2)) * 60 + Number(form.endTime.slice(3))) - (Number(form.startTime.slice(0, 2)) * 60 + Number(form.startTime.slice(3)));
    return minutes > 0 && minutes % form.durationMinutes === 0 ? minutes / form.durationMinutes : null;
  }, [form, slot]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const result = slot ? await api.updateSlot(token, slot.id, form) : await api.publish(token, { ...form, durationMinutes: Number(form.durationMinutes) });
      toast.success(result.message);
      onSaved();
    } catch (error) {
      setErrors({ ...(error.response?.fields ?? {}), form: error.response?.fields ? '' : error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog title={slot ? 'Edit slot' : 'Publish meeting slots'} onClose={onClose} busy={busy}>
      {!slot && <p className="s3-muted">The time range is split into back-to-back slots of the chosen length. Slots cannot overlap or be in the past.</p>}
      <form onSubmit={submit} noValidate>
        {errors.form && <div className="notice error" role="alert">{errors.form}</div>}
        <div className="kit-form-grid">
          <div className="kit-field">
            <label htmlFor="slot-date">Date</label>
            <input id="slot-date" type="date" min={todayInput()} value={form.date} onChange={set('date')} aria-invalid={Boolean(errors.date)} />
            <FieldError message={errors.date} />
          </div>
          {!slot && (
            <div className="kit-field">
              <label htmlFor="slot-duration">Slot length</label>
              <select id="slot-duration" value={form.durationMinutes} onChange={(event) => setForm({ ...form, durationMinutes: Number(event.target.value) })}>
                {durations.map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
              </select>
              <FieldError message={errors.durationMinutes} />
            </div>
          )}
          <div className="kit-field">
            <label htmlFor="slot-start">Start time</label>
            <input id="slot-start" type="time" value={form.startTime} onChange={set('startTime')} aria-invalid={Boolean(errors.startTime)} />
            <FieldError message={errors.startTime} />
          </div>
          <div className="kit-field">
            <label htmlFor="slot-end">End time</label>
            <input id="slot-end" type="time" value={form.endTime} onChange={set('endTime')} aria-invalid={Boolean(errors.endTime)} />
            <FieldError message={errors.endTime} />
          </div>
          <div className="kit-field">
            <label htmlFor="slot-mode">Meeting type</label>
            <select id="slot-mode" value={form.mode} onChange={set('mode')}>
              <option value="in_person">In person</option>
              <option value="online">Online</option>
            </select>
          </div>
          {form.mode === 'in_person' ? (
            <div className="kit-field">
              <label htmlFor="slot-location">Room or office</label>
              <input id="slot-location" value={form.location} onChange={set('location')} placeholder="e.g. C3.204" aria-invalid={Boolean(errors.location)} />
              <FieldError message={errors.location} />
            </div>
          ) : (
            <div className="kit-field">
              <label htmlFor="slot-link">Meeting link</label>
              <input id="slot-link" type="url" value={form.onlineLink} onChange={set('onlineLink')} placeholder="https://meet.google.com/..." aria-invalid={Boolean(errors.onlineLink)} />
              <FieldError message={errors.onlineLink} />
            </div>
          )}
        </div>
        {count && <p className="s3-muted">This publishes {count} slot{count === 1 ? '' : 's'}.</p>}
        <div className="kit-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Cancel</button>
          <BusyButton type="submit" busy={busy} busyLabel="Saving">{slot ? 'Save slot' : 'Publish'}</BusyButton>
        </div>
      </form>
    </FormDialog>
  );
}

function CancelDialog({ token, meeting, asAdvisor, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await api.cancel(token, meeting.id, reason);
      toast.success(result.message);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormDialog title="Cancel this meeting?" onClose={onClose} busy={busy}>
      <p>{when(meeting)} with {asAdvisor ? meeting.student?.fullName : meeting.advisor?.fullName}. The slot becomes free again and {asAdvisor ? 'the student' : 'your advisor'} is notified.</p>
      <form onSubmit={submit}>
        <div className="kit-field">
          <label htmlFor="cancel-reason">{asAdvisor ? 'Reason (sent to the student)' : 'Reason (optional)'}</label>
          <textarea id="cancel-reason" className="s3-notes" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} aria-invalid={Boolean(error)} />
          <FieldError message={error} />
        </div>
        <div className="kit-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Keep meeting</button>
          <BusyButton type="submit" className="danger-button" busy={busy} busyLabel="Cancelling">Cancel meeting</BusyButton>
        </div>
      </form>
    </FormDialog>
  );
}

function NotesDialog({ token, meeting, onClose, onSaved }) {
  const [notes, setNotes] = useState(meeting.meetingNotes ?? '');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await api.saveNotes(token, meeting.id, notes);
      toast.success(result.message);
      onSaved();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormDialog title={`Meeting notes: ${meeting.student?.fullName}`} onClose={onClose} busy={busy}>
      <p className="s3-muted">{when(meeting)} · {meeting.reasonLabel}. Only advisors and the coordinator can read these notes.</p>
      <form onSubmit={submit}>
        <div className="kit-field">
          <label htmlFor="meeting-notes">Private notes</label>
          <textarea id="meeting-notes" className="s3-notes" style={{ minHeight: 160 }} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={4000} />
        </div>
        <div className="kit-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Cancel</button>
          <BusyButton type="submit" busy={busy} busyLabel="Saving">Save notes</BusyButton>
        </div>
      </form>
    </FormDialog>
  );
}

// ---------------- E9: meeting history (advisor / coordinator) ----------------
export function MeetingHistory({ token, studentId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!studentId) return;
    setData(null);
    setError('');
    api.studentHistory(token, studentId).then(setData).catch((err) => setError(err.message));
  }, [token, studentId]);
  if (error) return <div className="notice error" role="alert">{error}</div>;
  if (!data) return <Skeleton rows lines={2} label="Loading meeting history" />;
  if (data.meetings.length === 0) return <EmptyState title="No advising meetings yet">Booked, attended and missed meetings appear here, newest first.</EmptyState>;
  return (
    <div className="kit-table-wrap">
      <table className="kit-table">
        <thead><tr><th scope="col">When</th><th scope="col">Advisor</th><th scope="col">Reason</th><th scope="col">Status</th><th scope="col">Private notes</th></tr></thead>
        <tbody>
          {data.meetings.map((meeting) => (
            <tr key={meeting.id}>
              <td className="is-nowrap"><strong>{when(meeting)}</strong></td>
              <td>{meeting.advisor?.fullName}</td>
              <td>{meeting.reasonLabel}{meeting.note && <small>{meeting.note}</small>}</td>
              <td><StatusPill status={meeting.status} />{meeting.cancelReason && <small>{meeting.cancelReason}</small>}</td>
              <td style={{ whiteSpace: 'pre-wrap', maxWidth: 360 }}>{meeting.meetingNotes || <span className="s3-muted">—</span>}{meeting.notesUpdatedAt && <small>Updated {formatDateTime(meeting.notesUpdatedAt)}</small>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HistoryLookup({ token }) {
  const [input, setInput] = useState('');
  const [studentId, setStudentId] = useState('');
  return (
    <section className="kit-card" aria-labelledby="ap-history-title">
      <div className="kit-card-heading"><h2 id="ap-history-title">Student meeting history</h2></div>
      <form className="s3-inline" onSubmit={(event) => { event.preventDefault(); setStudentId(input.trim()); }}>
        <div className="kit-field" style={{ margin: 0, minWidth: 240 }}>
          <label htmlFor="history-student" className="visually-hidden">GUC student ID</label>
          <input id="history-student" value={input} onChange={(event) => setInput(event.target.value)} placeholder="GUC student ID, e.g. 61-1234" />
        </div>
        <button type="submit" className="primary-button" disabled={!input.trim()}>Show history</button>
      </form>
      {studentId && <div style={{ marginTop: 16 }}><MeetingHistory token={token} studentId={studentId} /></div>}
    </section>
  );
}

// ---------------- Advising student (E3, E4, E5) ----------------
function StudentView({ token }) {
  const [data, setData] = useState(null);
  const [mine, setMine] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [cancelling, setCancelling] = useState(null);

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([api.booking(token), api.myMeetings(token)]);
      setData(a); setMine(b.meetings); setLoadError('');
    } catch (error) {
      setLoadError(error.message);
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function book(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const result = rescheduling
        ? await api.reschedule(token, data.upcoming.id, selected.id)
        : await api.book(token, { slotId: selected.id, reason, note });
      toast.success(result.message);
      setSelected(null); setReason(''); setNote(''); setRescheduling(false);
      await load();
    } catch (error) {
      setErrors({ ...(error.response?.fields ?? {}), form: error.response?.fields ? '' : error.message });
      if (error.status === 409) load();
    } finally {
      setBusy(false);
    }
  }

  if (loadError) return <div className="notice error" role="alert">{loadError} <button type="button" className="kit-link-button" onClick={load}>Retry</button></div>;
  if (!data) return <section className="kit-card"><Skeleton rows lines={4} label="Loading appointments" /></section>;

  const canPick = !data.block.blocked && data.advisor && (!data.upcoming || rescheduling);
  const history = mine.filter((meeting) => meeting.id !== data.upcoming?.id);

  return (
    <>
      {data.block.blocked && (
        <div className="notice error" role="alert">
          You missed {data.block.noShows} meetings, so booking is paused until {new Date(data.block.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.
        </div>
      )}
      {!data.advisor && <div className="notice warning">You do not have an assigned advisor yet, so there is nothing to book.</div>}

      {data.upcoming && (
        <section className="kit-card" aria-labelledby="ap-my-upcoming">
          <div className="kit-card-heading"><h2 id="ap-my-upcoming">My upcoming meeting</h2><StatusPill status="booked" /></div>
          <dl className="kit-details">
            <div><dt>When</dt><dd>{when(data.upcoming)}</dd></div>
            <div><dt>Advisor</dt><dd>{data.upcoming.advisor?.fullName}</dd></div>
            <div><dt>Where</dt><dd>{placeOf(data.upcoming)}</dd></div>
            <div><dt>Reason</dt><dd>{data.upcoming.reasonLabel}{data.upcoming.note ? ` · ${data.upcoming.note}` : ''}</dd></div>
          </dl>
          <div className="kit-actions">
            {data.upcoming.canChange ? (
              <>
                <button type="button" className="danger-button" onClick={() => setCancelling(data.upcoming)}>Cancel meeting</button>
                <button type="button" className="secondary-button" onClick={() => { setRescheduling(!rescheduling); setSelected(null); }}>{rescheduling ? 'Keep current time' : 'Reschedule'}</button>
              </>
            ) : <span className="s3-muted">Changes are closed 2 hours before the meeting.</span>}
          </div>
        </section>
      )}

      {canPick && (
        <section className="kit-card" aria-labelledby="ap-slots-free">
          <div className="kit-card-heading">
            <h2 id="ap-slots-free">{rescheduling ? 'Pick a new time' : `Free slots with ${data.advisor.fullName}`}</h2>
            <span className="count-pill">next {data.windowDays} days</span>
          </div>
          {data.slots.length === 0 ? <EmptyState title="No free slots">Your advisor has no free slots in the next two weeks. Check back later.</EmptyState> : (
            groupByDate(data.slots).map(([date, items]) => (
              <div key={date} className="s3-day-group">
                <h3>{formatCampusDate(date)}</h3>
                <div className="s3-slot-grid" role="radiogroup" aria-label={formatCampusDate(date)}>
                  {items.map((slot) => (
                    <button key={slot.id} type="button" role="radio" aria-checked={selected?.id === slot.id} className={`s3-slot ${selected?.id === slot.id ? 'is-selected' : ''}`} onClick={() => setSelected(slot)}>
                      <strong>{timeRange(slot.startTime, slot.endTime)}</strong>
                      <small>{slot.mode === 'online' ? 'Online' : slot.location}</small>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}

          {selected && (
            <form onSubmit={book} style={{ marginTop: 20 }} noValidate>
              {errors.form && <div className="notice error" role="alert">{errors.form}</div>}
              <p><strong>{when(selected)}</strong> · {selected.mode === 'online' ? 'Online' : selected.location}</p>
              {!rescheduling && (
                <div className="kit-form-grid">
                  <div className="kit-field">
                    <label htmlFor="book-reason">Reason for the meeting</label>
                    <select id="book-reason" value={reason} onChange={(event) => setReason(event.target.value)} aria-invalid={Boolean(errors.reason)}>
                      <option value="">Choose a reason</option>
                      {data.reasons.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                    </select>
                    <FieldError message={errors.reason} />
                  </div>
                  <div className="kit-field">
                    <label htmlFor="book-note">Note {reason === 'other' ? '(required)' : '(optional)'}</label>
                    <input id="book-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} placeholder="Anything your advisor should know" />
                  </div>
                </div>
              )}
              <div className="kit-actions">
                <button type="button" className="secondary-button" onClick={() => setSelected(null)} disabled={busy}>Clear</button>
                <BusyButton type="submit" busy={busy} busyLabel={rescheduling ? 'Moving' : 'Booking'}>{rescheduling ? 'Move my meeting here' : 'Book this slot'}</BusyButton>
              </div>
            </form>
          )}
        </section>
      )}

      <section className="kit-card" aria-labelledby="ap-my-history">
        <div className="kit-card-heading"><h2 id="ap-my-history">My meetings</h2></div>
        {history.length === 0 ? <p className="s3-muted">No past or cancelled meetings yet.</p> : (
          <div className="kit-table-wrap">
            <table className="kit-table">
              <thead><tr><th scope="col">When</th><th scope="col">Advisor</th><th scope="col">Reason</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {history.map((meeting) => (
                  <tr key={meeting.id}>
                    <td className="is-nowrap">{when(meeting)}</td>
                    <td>{meeting.advisor?.fullName}</td>
                    <td>{meeting.reasonLabel}</td>
                    <td><StatusPill status={meeting.status} />{meeting.status === 'cancelled' && meeting.cancelReason && <small>{meeting.cancelledByRole === 'advisor' ? 'Advisor: ' : ''}{meeting.cancelReason}</small>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {cancelling && <CancelDialog token={token} meeting={cancelling} onClose={() => setCancelling(null)} onDone={() => { setCancelling(null); setRescheduling(false); load(); }} />}
    </>
  );
}

// ---------------- Coordinator (E10) ----------------
function CoordinatorView({ token }) {
  const [filters, setFilters] = useState({ advisor: '', status: '', from: '', to: '' });
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('meetings');

  const load = useCallback(async () => {
    try {
      setData(await api.allMeetings(token, filters));
      setLoadError('');
    } catch (error) {
      setLoadError(error.message);
    }
  }, [token, filters]);
  useEffect(() => { load(); }, [load]);
  const set = (key) => (event) => setFilters({ ...filters, [key]: event.target.value });
  const stats = data?.statistics;
  const topReason = stats?.reasons[0];
  const totals = stats?.perAdvisor.reduce((acc, item) => ({ attended: acc.attended + item.attended, noShow: acc.noShow + item.noShow }), { attended: 0, noShow: 0 });
  const overallRate = totals && totals.attended + totals.noShow ? Math.round((totals.noShow / (totals.attended + totals.noShow)) * 100) : null;

  return (
    <>
      <section className="kit-card" aria-label="Filters">
        <div className="kit-form-grid">
          <div className="kit-field">
            <label htmlFor="co-advisor">Advisor</label>
            <select id="co-advisor" value={filters.advisor} onChange={set('advisor')}>
              <option value="">All advisors</option>
              {data?.advisors.map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}
            </select>
          </div>
          <div className="kit-field">
            <label htmlFor="co-status">Status</label>
            <select id="co-status" value={filters.status} onChange={set('status')}>
              <option value="">All statuses</option>
              {Object.entries(STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="kit-field"><label htmlFor="co-from">From</label><input id="co-from" type="date" value={filters.from} onChange={set('from')} /></div>
          <div className="kit-field"><label htmlFor="co-to">To</label><input id="co-to" type="date" value={filters.to} onChange={set('to')} /></div>
        </div>
        {Object.values(filters).some(Boolean) && <button type="button" className="text-button" onClick={() => setFilters({ advisor: '', status: '', from: '', to: '' })}>Clear filters</button>}
      </section>

      {loadError && <div className="notice error" role="alert">{loadError}</div>}
      {!data && !loadError && <section className="kit-card"><Skeleton rows lines={4} label="Loading meetings" /></section>}

      {data && (
        <>
          <div className="s3-stats">
            <div className="s3-stat"><small>Meetings</small><strong>{data.meetings.length}</strong><span>{data.meetings.length === stats.total ? 'Matching the filters' : `${stats.total} bookings; rescheduled moves counted once in statistics`}</span></div>
            <div className="s3-stat"><small>No-show rate</small><strong>{overallRate == null ? '—' : `${overallRate}%`}</strong><span>Of meetings with an outcome</span></div>
            <div className="s3-stat"><small>Most common reason</small><strong style={{ fontSize: 18 }}>{topReason ? topReason.label : '—'}</strong><span>{topReason ? `${topReason.count} meeting${topReason.count === 1 ? '' : 's'}` : 'No meetings yet'}</span></div>
          </div>

          <Tabs tabs={[{ value: 'meetings', label: 'Meetings', count: data.meetings.length }, { value: 'stats', label: 'Statistics' }, { value: 'history', label: 'Student history' }]} value={tab} onChange={setTab} label="Coordinator views" />

          {tab === 'meetings' && (
            <section className="kit-card" aria-labelledby="co-meetings-title">
              <div className="kit-card-heading"><h2 id="co-meetings-title">All meetings</h2></div>
              {data.meetings.length === 0 ? <EmptyState title="No meetings match">Try clearing a filter.</EmptyState> : (
                <div className="kit-table-wrap">
                  <table className="kit-table">
                    <thead><tr><th scope="col">When</th><th scope="col">Advisor</th><th scope="col">Student</th><th scope="col">Reason</th><th scope="col">Status</th><th scope="col">Notes</th></tr></thead>
                    <tbody>
                      {data.meetings.map((meeting) => (
                        <tr key={meeting.id}>
                          <td className="is-nowrap">{when(meeting)}</td>
                          <td>{meeting.advisor?.fullName}</td>
                          <td>{meeting.student?.fullName}<small>{meeting.student?.studentId}</small></td>
                          <td>{meeting.reasonLabel}</td>
                          <td><StatusPill status={meeting.status} />{meeting.cancelReason && <small>{meeting.cancelReason}</small>}</td>
                          <td style={{ whiteSpace: 'pre-wrap', maxWidth: 300 }}>{meeting.meetingNotes || <span className="s3-muted">—</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {tab === 'stats' && (
            <>
              <section className="kit-card" aria-labelledby="co-per-advisor">
                <div className="kit-card-heading"><h2 id="co-per-advisor">Meetings per advisor</h2></div>
                {stats.perAdvisor.length === 0 ? <p className="s3-muted">No meetings yet.</p> : (
                  <div className="kit-table-wrap">
                    <table className="kit-table">
                      <thead><tr><th scope="col">Advisor</th><th scope="col">Total</th><th scope="col">Upcoming</th><th scope="col">Attended</th><th scope="col">No-show</th><th scope="col">Cancelled</th><th scope="col">No-show rate</th></tr></thead>
                      <tbody>
                        {stats.perAdvisor.map((item) => (
                          <tr key={item.advisor.id}>
                            <td><strong>{item.advisor.fullName}</strong></td>
                            <td>{item.total}</td><td>{item.upcoming}</td><td>{item.attended}</td><td>{item.noShow}</td><td>{item.cancelled}</td>
                            <td>{item.noShowRate == null ? '—' : <Pill tone={item.noShowRate >= 30 ? 'danger' : item.noShowRate >= 15 ? 'warning' : 'success'}>{item.noShowRate}%</Pill>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
              <section className="kit-card" aria-labelledby="co-reasons">
                <div className="kit-card-heading"><h2 id="co-reasons">Most common reasons</h2></div>
                {stats.reasons.length === 0 ? <p className="s3-muted">No meetings yet.</p> : stats.reasons.map((item) => (
                  <div key={item.reason} style={{ marginBottom: 12 }}>
                    <div className="s3-inline" style={{ justifyContent: 'space-between' }}><strong>{item.label}</strong><span className="s3-muted">{item.count}</span></div>
                    <div className="s3-bar" aria-hidden="true"><span style={{ width: `${Math.round((item.count / stats.reasons[0].count) * 100)}%` }} /></div>
                  </div>
                ))}
              </section>
            </>
          )}

          {tab === 'history' && <HistoryLookup token={token} />}
        </>
      )}
    </>
  );
}
