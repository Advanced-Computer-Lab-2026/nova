import React, { useEffect, useState } from 'react';
import { assignDraftCourseSlots, getDraftCourseSlotOptions, getStudentSchedule } from '../../api/schedules.js';

const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];

export default function ScheduleSlotAssignment({ token, schedule, onAssigned }) {
  const [courseId, setCourseId] = useState('');
  const [options, setOptions] = useState(null);
  const [selectedSlotIds, setSelectedSlotIds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);

  const courses = schedule.courses ?? [];
  const selectedCourse = courses.find((course) => String(course.courseId) === courseId);
  const courseAssignmentKey = courses
    .map((course) => `${course.courseId}:${(course.slots ?? []).map((slot) => slot.slotId).sort().join(',')}`)
    .sort()
    .join('|');

  useEffect(() => {
    if (!selectedCourse) {
      if (courseId) setCourseId('');
      setOptions(null);
      setSelectedSlotIds([]);
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    setOptions(null);
    setSelectedSlotIds([]);
    setLoading(true);
    getDraftCourseSlotOptions(token, schedule.student.studentId, schedule.id, selectedCourse.courseId)
      .then((result) => { if (!cancelled) setOptions(result); })
      .catch((requestError) => { if (!cancelled) setError(requestError.message || 'Course slots could not be loaded.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, schedule.id, schedule.student.studentId, selectedCourse?.courseId, courseAssignmentKey, reload]);

  function toggleSlot(slotId) {
    setSelectedSlotIds((current) => current.includes(slotId)
      ? current.filter((id) => id !== slotId)
      : [...current, slotId]);
    setError('');
    setMessage('');
  }

  async function submit(event) {
    event.preventDefault();
    if (!selectedCourse || saving || selectedSlotIds.length === 0) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await assignDraftCourseSlots(
        token,
        schedule.student.studentId,
        schedule.id,
        selectedCourse.courseId,
        selectedSlotIds
      );
      onAssigned(result.schedule);
      setSelectedSlotIds([]);
      setMessage(result.message || 'Course slots assigned successfully.');
      setReload((value) => value + 1);
    } catch (requestError) {
      if (requestError.status === 409) {
        try {
          const latest = await getStudentSchedule(token, schedule.student.studentId);
          if (latest.schedule?.id === schedule.id) onAssigned(latest.schedule);
          setReload((value) => value + 1);
        } catch {
          // Keep the original assignment error visible if refreshing also fails.
        }
      }
      setError(requestError.message || 'The selected slots could not be assigned. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="schedule-slot-assignment" aria-labelledby="schedule-slot-assignment-title">
      <h3 id="schedule-slot-assignment-title">Assign course slots</h3>
      <p className="section-hint">Choose a course already in this schedule, then select one or more available slots.</p>
      {!courses.length ? <p className="empty-state">Add a course to the schedule before assigning its slots.</p> : (
        <>
          <label className="eligible-course-select">
            Course in draft
            <select value={courseId} onChange={(event) => {
              setCourseId(event.target.value);
              setSelectedSlotIds([]);
              setError('');
              setMessage('');
            }}>
              <option value="">Select a course</option>
              {courses.map((course) => <option key={course.courseId} value={course.courseId}>{course.code} — {course.name}</option>)}
            </select>
          </label>
          {loading && <p className="empty-state" role="status">Loading available slots…</p>}
          {error && <div className="notice error schedule-notice" role="alert">{error}</div>}
          {message && <div className="notice success schedule-notice" role="status">{message}</div>}
          {options && <form onSubmit={submit}>
            {!options.slots.length ? <p className="empty-state">No lecture, tutorial or lab slots are listed for this offering.</p> : <div className="eligible-slot-results">
              {SLOT_TYPES.map((type) => {
                const slots = options.slots.filter((slot) => slot.type === type);
                return <section className="eligible-slot-type" key={type} aria-labelledby={`assignment-slots-${type}`}>
                  <h4 id={`assignment-slots-${type}`}>{type}</h4>
                  {!slots.length ? <p className="eligible-slot-empty">No {type} groups are listed.</p> : <ul className="eligible-slot-list">
                    {slots.map((slot) => {
                      const full = slot.remainingCapacity <= 0;
                      const disabled = slot.isAssigned || full;
                      return <li key={slot.slotId}>
                        <label className="schedule-slot-option">
                          <input
                            type="checkbox"
                            checked={slot.isAssigned || selectedSlotIds.includes(slot.slotId)}
                            disabled={disabled || saving}
                            onChange={() => toggleSlot(slot.slotId)}
                          />
                          <span className="schedule-slot-option-details">
                            <strong>Group {slot.groupNumber}{slot.isAssigned ? ' · Assigned' : ''}</strong>
                            <span>{slot.day} · {slot.startTime}–{slot.endTime} · Room {slot.room}</span>
                            <span className={full ? 'eligible-slot-capacity is-full' : 'eligible-slot-capacity'}>{slot.remainingCapacity} seats remaining</span>
                          </span>
                        </label>
                      </li>;
                    })}
                  </ul>}
                </section>;
              })}
            </div>}
            {options.slots.length > 0 && <button className="primary-button schedule-slot-assign-button" type="submit" disabled={saving || loading || selectedSlotIds.length === 0}>
              {saving ? <><span className="inline-spinner" aria-hidden="true" /> Assigning…</> : 'Assign selected slots'}
            </button>}
          </form>}
        </>
      )}
    </section>
  );
}
