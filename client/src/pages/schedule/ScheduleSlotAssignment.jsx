import React, { useEffect, useState } from 'react';
import { assignDraftCourseSlots, getDraftCourseSlotOptions, getStudentSchedule } from '../../api/schedules.js';
import { Expand } from '../../theme/nebulaMotion.jsx';

const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

// ---- Shared staff-tool pieces (also used by ScheduleSlotChange) ----

// GUC teaching week, in order. Other days are added if a slot uses them.
const MINI_WEEK_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const toMinutes = (time) => {
  const [hours, minutes] = String(time ?? '0:0').split(':').map(Number);
  return (hours || 0) * 60 + (minutes || 0);
};

// A small read-only week: the schedule's slots as chips. state "assigned" = already in the
// schedule, "pending" = picked but not saved yet (springs in), "current" = the slot being replaced.
// Overlapping chips on the same day sit side by side and are marked as a clash.
export function MiniWeek({ sessions, label = 'Week preview' }) {
  const days = [...MINI_WEEK_DAYS, ...new Set(sessions.map((item) => item.day).filter((day) => !MINI_WEEK_DAYS.includes(day)))];
  const starts = sessions.map((item) => toMinutes(item.startTime));
  const ends = sessions.map((item) => toMinutes(item.endTime));
  const first = Math.min(8 * 60 + 15, ...starts);
  const last = Math.max(17 * 60 + 45, ...ends);
  const span = Math.max(last - first, 60);

  return (
    <figure className="sp-week" aria-label={label}>
      <figcaption className="sp-week-title">{label}</figcaption>
      <div className="sp-week-grid" style={{ '--sp-days': days.length }}>
        {days.map((day) => {
          const daySessions = sessions
            .filter((item) => item.day === day)
            .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
          // Simple lanes: a chip that overlaps an earlier one moves to the next lane.
          const laneEnds = [];
          const placed = daySessions.map((item) => {
            const start = toMinutes(item.startTime);
            let lane = laneEnds.findIndex((end) => end <= start);
            if (lane === -1) { lane = laneEnds.length; laneEnds.push(0); }
            laneEnds[lane] = toMinutes(item.endTime);
            return { ...item, lane };
          });
          const lanes = Math.max(1, laneEnds.length);
          return (
            <div className="sp-week-day" key={day}>
              <span className="sp-week-day-name" title={day}>{day.slice(0, 3)}</span>
              <div className="sp-week-day-body">
                {placed.map((item) => (
                  <span
                    key={item.key}
                    className={`sp-week-chip is-${item.type} is-${item.state}${lanes > 1 && item.state !== 'current' ? ' is-clash' : ''}`}
                    style={{
                      top: `${((toMinutes(item.startTime) - first) / span) * 100}%`,
                      height: `${((toMinutes(item.endTime) - toMinutes(item.startTime)) / span) * 100}%`,
                      left: `${(item.lane / lanes) * 100}%`,
                      width: `${100 / lanes}%`
                    }}
                    title={`${item.code} · ${TYPE_LABELS[item.type] ?? item.type} · ${item.day} ${item.startTime}–${item.endTime}${item.state === 'pending' ? ' · new' : ''}${item.state === 'current' ? ' · current' : ''}`}
                  >
                    <strong>{item.code}</strong>
                    <span>{item.state === 'pending' ? 'New' : item.state === 'current' ? 'Current' : (TYPE_LABELS[item.type] ?? item.type)}</span>
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <p className="sp-week-legend">
        <span className="sp-key is-assigned">In schedule</span>
        <span className="sp-key is-pending">New</span>
        {sessions.some((item) => item.state === 'current') && <span className="sp-key is-current">Being replaced</span>}
      </p>
    </figure>
  );
}

// Thin seat bar: the fill shows the seats taken. Amber when under 10% is left, rose and "Full" when full.
export function SeatBar({ remaining, maximum }) {
  const total = Math.max(Number(maximum) || 0, 0);
  const taken = total ? Math.min(Math.max(total - remaining, 0), total) : 0;
  const full = remaining <= 0;
  const low = !full && total > 0 && remaining / total < 0.1;
  return (
    <span className={`sp-seats${full ? ' is-full' : low ? ' is-low' : ''}`} aria-hidden="true">
      <span className="sp-seats-fill" style={{ width: `${total ? (taken / total) * 100 : full ? 100 : 0}%` }} />
    </span>
  );
}

// Every slot already assigned in the schedule, as mini-week sessions.
export function scheduleSessions(schedule, { except, omit = false } = {}) {
  return (schedule.courses ?? []).flatMap((course) => (course.slots ?? [])
    .filter((slot) => !(omit && (except instanceof Set ? except.has(slot.slotId) : except === slot.slotId)))
    .map((slot) => ({
    key: slot.slotId,
    code: course.code,
    type: slot.type,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    state: except instanceof Set ? (except.has(slot.slotId) ? 'current' : 'assigned') : except === slot.slotId ? 'current' : 'assigned'
    })));
}

export default function ScheduleSlotAssignment({ token, schedule, onAssigned }) {
  const [courseId, setCourseId] = useState('');
  const [options, setOptions] = useState(null);
  const [selectedSlotIds, setSelectedSlotIds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(true);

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

  // Same steps as before when a course is picked.
  function chooseCourse(value) {
    setCourseId(value);
    setSelectedSlotIds([]);
    setError('');
    setMessage('');
  }

  // Live preview: the schedule's slots plus the slots picked but not saved yet.
  const previewSessions = [
    ...scheduleSessions(schedule),
    ...(options?.slots ?? [])
      .filter((slot) => selectedSlotIds.includes(slot.slotId))
      .map((slot) => ({ key: `new-${slot.slotId}`, code: selectedCourse?.code ?? '', type: slot.type, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, state: 'pending' }))
  ];

  return (
    <section className="schedule-slot-assignment sp-tool" aria-labelledby="schedule-slot-assignment-title">
      <header className="ec-add-head">
        <div>
          <h3 id="schedule-slot-assignment-title">Assign course slots</h3>
          <p className="section-hint">Choose a course already in this schedule, then select one or more available slots.</p>
        </div>
        {courses.length > 0 && <button type="button" className="secondary-button ec-add-toggle" aria-expanded={open} aria-controls="assign-course-slots-body" onClick={() => setOpen((value) => !value)}>{open ? 'Hide slots' : 'Show slots'}</button>}
      </header>
      <Expand open={open}>
      <div id="assign-course-slots-body">
      {!courses.length ? <p className="empty-state">Add a course to the schedule before assigning its slots.</p> : (
        <>
          {/* Course rows (one radio each); picking one does exactly what the old dropdown did. */}
          <fieldset className="eligible-course-select sp-course-rows">
            <legend>Course in draft</legend>
            {courses.map((course) => {
              const assignedCount = (course.slots ?? []).length;
              const checked = courseId === String(course.courseId);
              return (
                <label key={course.courseId} className={checked ? 'sp-course-row is-selected' : 'sp-course-row'}>
                  <input
                    type="radio"
                    name="assignment-course"
                    value={course.courseId}
                    checked={checked}
                    onChange={(event) => chooseCourse(event.target.value)}
                  />
                  <span className="sp-course-code">{course.code}</span>
                  <span className="sp-course-name">{course.name}</span>
                  <span className={assignedCount ? 'sp-course-count is-some' : 'sp-course-count'}>
                    {assignedCount} slot{assignedCount === 1 ? '' : 's'} assigned
                  </span>
                </label>
              );
            })}
          </fieldset>
          {loading && <p className="empty-state" role="status">Loading available slots…</p>}
          {error && <div className="notice error schedule-notice" role="alert">{error}</div>}
          {message && <div className="notice success schedule-notice" role="status">{message}</div>}
          {options && <form onSubmit={submit} className="sp-assign-form">
            <div className="sp-assign-body">
              {!options.slots.length ? <p className="empty-state">No lecture, tutorial or lab slots are listed for this offering.</p> : <div className="eligible-slot-results sp-slot-columns">
                {SLOT_TYPES.map((type) => {
                  const slots = options.slots.filter((slot) => slot.type === type);
                  const assignedGroups = new Set((selectedCourse?.slots ?? [])
                    .filter((slot) => slot.type === type)
                    .map((slot) => String(slot.groupNumber)));
                  const pickedGroups = new Set(options.slots
                    .filter((slot) => slot.type === type && selectedSlotIds.includes(slot.slotId))
                    .map((slot) => String(slot.groupNumber)));
                  const activeGroups = new Set([...assignedGroups, ...pickedGroups]);
                  return <section className={`eligible-slot-type sp-slot-type is-${type}`} key={type} aria-labelledby={`assignment-slots-${type}`}>
                    <h4 id={`assignment-slots-${type}`}>{TYPE_LABELS[type]}</h4>
                    {slots.length > 0 && <p className="eligible-slot-empty">Choose one {type} group. All weekly sessions in that group can be selected.</p>}
                    {!slots.length ? <p className="eligible-slot-empty">No {type} groups are listed.</p> : <ul className="eligible-slot-list">
                      {slots.map((slot) => {
                        const full = slot.remainingCapacity <= 0;
                        const groupConflict = activeGroups.size > 0 && !activeGroups.has(String(slot.groupNumber));
                        const disabled = slot.isAssigned || full || groupConflict;
                        const picked = selectedSlotIds.includes(slot.slotId);
                        return <li key={slot.slotId}>
                          <label className={`schedule-slot-option sp-slot-card${picked ? ' is-picked' : ''}${slot.isAssigned ? ' is-assigned' : ''}${full ? ' is-full' : ''}`}>
                            <input
                              type="checkbox"
                              checked={slot.isAssigned || picked}
                              disabled={disabled || saving}
                              onChange={() => toggleSlot(slot.slotId)}
                            />
                            <span className="schedule-slot-option-details">
                              <strong>Group {slot.groupNumber}{slot.isAssigned ? ' · Assigned' : ''}</strong>
                              <span>{slot.day} · {slot.startTime}–{slot.endTime} · Room {slot.room}</span>
                              <SeatBar remaining={slot.remainingCapacity} maximum={slot.maximumCapacity} />
                              <span className={full ? 'eligible-slot-capacity is-full' : 'eligible-slot-capacity'}>
                                {slot.remainingCapacity} seats remaining{full && <span className="sp-full-tag">Full</span>}
                              </span>
                            </span>
                          </label>
                        </li>;
                      })}
                    </ul>}
                  </section>;
                })}
              </div>}
              <MiniWeek sessions={previewSessions} label="Week preview" />
            </div>
            {options.slots.length > 0 && <button className="primary-button schedule-slot-assign-button" type="submit" disabled={saving || loading || selectedSlotIds.length === 0}>
              {saving ? <><span className="inline-spinner" aria-hidden="true" /> Assigning…</> : 'Assign selected slots'}
            </button>}
          </form>}
        </>
      )}
      </div>
      </Expand>
    </section>
  );
}
