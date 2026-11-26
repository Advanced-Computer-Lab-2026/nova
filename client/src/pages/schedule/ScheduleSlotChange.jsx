import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { changeStudentScheduleSlot, getDraftCourseSlotOptions } from '../../api/schedules.js';
import { MiniWeek, scheduleSessions, SeatBar } from './ScheduleSlotAssignment.jsx';

export default function ScheduleSlotChange({ token, schedule, course, slot, onCancel, onChanged }) {
  const [options, setOptions] = useState(null);
  const [replacementSlotId, setReplacementSlotId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const assignedSlotIds = useMemo(
    () => new Set((schedule.courses ?? []).flatMap((entry) => (entry.slots ?? []).map((assigned) => assigned.slotId))),
    [schedule.courses]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setOptions(null);
    setReplacementSlotId('');
    getDraftCourseSlotOptions(token, schedule.student.studentId, schedule.id, course.courseId)
      .then((result) => { if (!cancelled) setOptions(result); })
      .catch((requestError) => { if (!cancelled) setError(requestError.message || 'Replacement slots could not be loaded.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, schedule.id, schedule.student.studentId, course.courseId]);

  // Esc closes the dialog, exactly like its Cancel button (and, like Cancel, not while saving).
  useEffect(() => {
    if (saving) return undefined;
    const onKeyDown = (event) => { if (event.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saving, onCancel]);

  const alternatives = (options?.slots ?? []).filter((candidate) => candidate.type === slot.type && candidate.slotId !== slot.slotId);
  // Live preview: the current slot dimmed, the chosen replacement springing in.
  const replacement = alternatives.find((candidate) => candidate.slotId === replacementSlotId);
  const previewSessions = [
    ...scheduleSessions(schedule, { except: slot.slotId }),
    ...(replacement ? [{ key: `new-${replacement.slotId}`, code: course.code, type: replacement.type, day: replacement.day, startTime: replacement.startTime, endTime: replacement.endTime, state: 'pending' }] : [])
  ];

  async function submit(event) {
    event.preventDefault();
    if (!replacementSlotId || saving) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await changeStudentScheduleSlot(
        token,
        schedule.student.studentId,
        schedule.id,
        course.courseId,
        slot.slotId,
        replacementSlotId
      );
      setMessage(result.message || 'Assigned slot changed successfully.');
      onChanged(result.schedule, result.message);
    } catch (requestError) {
      setError(requestError.message || 'The selected slot could not be changed. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  // Rendered on the app shell (like the shared ConfirmDialog): the glass card's backdrop-filter
  // would otherwise trap this fixed pop-up inside the card.
  const host = document.querySelector('.app-shell') || document.body;
  return createPortal(
    <div className="slot-confirm-backdrop" role="presentation">
      <section className="slot-confirm-dialog slot-change-dialog sp-change-dialog" role="dialog" aria-modal="true" aria-labelledby="change-slot-title">
        <h3 id="change-slot-title">Change assigned {slot.type} slot</h3>
        <p>Choose a replacement {slot.type} slot for {course.code}, currently group {slot.groupNumber}.</p>
        {loading && <p className="empty-state" role="status">Loading replacement slots…</p>}
        {error && <div className="notice error schedule-notice" role="alert">{error}</div>}
        {message && <div className="notice success schedule-notice" role="status">{message}</div>}
        {!loading && options && <form onSubmit={submit}>
          {!alternatives.length ? <p className="empty-state">No other {slot.type} slots are listed for this offering.</p> : (
            <fieldset className="schedule-slot-change-options">
              <legend>Replacement slots</legend>
              {alternatives.map((candidate) => {
                const assigned = assignedSlotIds.has(candidate.slotId);
                const full = candidate.remainingCapacity <= 0;
                const disabled = assigned || full;
                const picked = replacementSlotId === candidate.slotId;
                return <label className={`schedule-slot-change-option sp-slot-card${picked ? ' is-picked' : ''}${disabled ? ' is-full' : ''}`} key={candidate.slotId}>
                  <input
                    type="radio"
                    name="replacement-slot"
                    value={candidate.slotId}
                    checked={picked}
                    disabled={disabled || saving}
                    onChange={() => setReplacementSlotId(candidate.slotId)}
                  />
                  <span><strong>Group {candidate.groupNumber}</strong></span>
                  <span>{candidate.day} · {candidate.startTime}–{candidate.endTime} · Room {candidate.room}</span>
                  <SeatBar remaining={candidate.remainingCapacity} maximum={candidate.maximumCapacity} />
                  <span className={full ? 'eligible-slot-capacity is-full' : 'eligible-slot-capacity'}>
                    {candidate.remainingCapacity} seats remaining{assigned ? ' · already assigned' : ''}{full && <span className="sp-full-tag">Full</span>}
                  </span>
                </label>;
              })}
            </fieldset>
          )}
          <MiniWeek sessions={previewSessions} label="Week preview" />
          <div className="schedule-actions">
            <button type="button" className="action-button" disabled={saving} onClick={onCancel}>Cancel</button>
            <button type="submit" className="primary-button" disabled={saving || loading || !replacementSlotId}>
              {saving ? 'Changing…' : 'Confirm change'}
            </button>
          </div>
        </form>}
        {!options && !loading && <div className="schedule-actions">
          <button type="button" className="action-button" onClick={onCancel}>Close</button>
        </div>}
      </section>
    </div>,
    host
  );
}
