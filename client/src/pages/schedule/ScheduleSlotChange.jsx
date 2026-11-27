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

  const assignedComponentSlots = (course.slots ?? []).filter((assigned) => assigned.type === slot.type);
  const sourceGroups = new Set(assignedComponentSlots.map((assigned) => String(assigned.groupNumber).trim().toLocaleLowerCase()));
  const groups = new Map();
  for (const candidate of (options?.slots ?? []).filter((item) => item.type === slot.type)) {
    const key = String(candidate.groupNumber).trim().toLocaleLowerCase();
    if (!groups.has(key)) groups.set(key, { groupNumber: candidate.groupNumber, slots: [] });
    groups.get(key).slots.push(candidate);
  }
  const alternatives = [...groups.entries()]
    .filter(([key]) => !sourceGroups.has(key))
    .map(([key, group]) => ({
      ...group,
      key,
      slots: group.slots.sort((a, b) => `${a.day}-${a.startTime}`.localeCompare(`${b.day}-${b.startTime}`)),
      assigned: group.slots.some((candidate) => assignedSlotIds.has(candidate.slotId)),
      full: group.slots.some((candidate) => candidate.remainingCapacity <= 0)
    }));
  // The target is an entire weekly component group, so preview every meeting in it.
  const replacementGroup = alternatives.find((group) => group.slots[0]?.slotId === replacementSlotId);
  const previewSessions = [
    ...scheduleSessions(schedule, { except: new Set(assignedComponentSlots.map((assigned) => assigned.slotId)), omit: true }),
    ...(replacementGroup?.slots ?? []).map((replacement) => ({ key: `new-${replacement.slotId}`, code: course.code, type: replacement.type, day: replacement.day, startTime: replacement.startTime, endTime: replacement.endTime, state: 'pending' }))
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
        <h3 id="change-slot-title">Change assigned {slot.type} group</h3>
        <p>Choose a replacement {slot.type} group for {course.code}. All assigned weekly sessions in the current group will be replaced together.</p>
        {loading && <p className="empty-state" role="status">Loading replacement slots…</p>}
        {error && <div className="notice error schedule-notice" role="alert">{error}</div>}
        {message && <div className="notice success schedule-notice" role="status">{message}</div>}
        {!loading && options && <form onSubmit={submit}>
          {!alternatives.length ? <p className="empty-state">No other {slot.type} slots are listed for this offering.</p> : (
            <fieldset className="schedule-slot-change-options">
              <legend>Replacement slots</legend>
              {alternatives.map((group) => {
                const disabled = group.assigned || group.full;
                const picked = replacementSlotId === group.slots[0]?.slotId;
                return <label className={`schedule-slot-change-option sp-slot-card${picked ? ' is-picked' : ''}${disabled ? ' is-full' : ''}`} key={group.key}>
                  <input
                    type="radio"
                    name="replacement-group"
                    value={group.slots[0]?.slotId ?? ''}
                    checked={picked}
                    disabled={disabled || saving}
                    onChange={() => setReplacementSlotId(group.slots[0]?.slotId ?? '')}
                  />
                  <span><strong>Group {group.groupNumber} · {group.slots.length} weekly session{group.slots.length === 1 ? '' : 's'}</strong></span>
                  {group.slots.map((candidate) => <React.Fragment key={candidate.slotId}>
                    <span>{candidate.day} · {candidate.startTime}–{candidate.endTime} · Room {candidate.room}</span>
                    <SeatBar remaining={candidate.remainingCapacity} maximum={candidate.maximumCapacity} />
                    <span className={candidate.remainingCapacity <= 0 ? 'eligible-slot-capacity is-full' : 'eligible-slot-capacity'}>
                      {candidate.remainingCapacity} seats remaining{candidate.remainingCapacity <= 0 && <span className="sp-full-tag">Full</span>}
                    </span>
                  </React.Fragment>)}
                  {group.assigned && <span className="eligible-slot-capacity is-full">Already assigned to this schedule</span>}
                  {group.full && !group.assigned && <span className="eligible-slot-capacity is-full">Every session needs an available seat</span>}
                </label>;
              })}
            </fieldset>
          )}
          <MiniWeek sessions={previewSessions} label="Week preview" />
          <div className="schedule-actions">
            <button type="button" className="action-button" disabled={saving} onClick={onCancel}>Cancel</button>
            <button type="submit" className="primary-button" disabled={saving || loading || !replacementSlotId}>
              {saving ? 'Changing…' : 'Replace group'}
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
