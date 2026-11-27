import React, { useEffect, useState } from 'react';
import { getEligibleCourses } from '../../api/eligibleCourses.js';
import { addEligibleStudentScheduleCourse } from '../../api/schedules.js';
import { Expand } from '../../theme/nebulaMotion.jsx';
import './eligibleCourses.css';

const TYPE_LABELS = { core: 'Core', elective: 'Elective', huma: 'HUMA' };

export default function AddEligibleCoursePanel({ token, schedule, onAdded }) {
  const [courses, setCourses] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const termId = schedule.term?.id ?? schedule.term?._id;
  // The course cards open with <Expand> (UI guide, Area D).
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getEligibleCourses(token, schedule.student.studentId, termId, schedule.id)
      .then((result) => { if (!cancelled) setCourses(result.courses); })
      .catch((e) => { if (!cancelled) setError(e.message || 'Eligible courses could not be loaded.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, schedule.id, schedule.student.studentId, termId, schedule.courses.length]);

  async function addCourse() {
    if (!selectedId || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await addEligibleStudentScheduleCourse(token, schedule.student.studentId, schedule.id, selectedId);
      onAdded(result.schedule);
      setMessage(result.message);
      setSelectedId('');
    } catch (e) { setError(e.message || 'The course could not be added.'); }
    finally { setBusy(false); }
  }

  return <section className="ec-add-panel" aria-label="Add eligible course">
    <header className="ec-add-head">
      <div>
        <h3>Add an eligible course</h3>
        <p className="section-hint">Choose a non-mandatory course for this student and term. Slots are assigned separately below.</p>
      </div>
      {!loading && courses.length > 0 && (
        <button type="button" className="secondary-button ec-add-toggle" aria-expanded={open} aria-controls="add-eligible-course-body" onClick={() => setOpen((value) => !value)}>
          {open ? 'Hide courses' : `Choose a course (${courses.length})`}
        </button>
      )}
    </header>
    {loading && <p className="empty-state" role="status">Loading eligible courses…</p>}
    {error && <div className="notice error" role="alert">{error}</div>}
    {message && <div className="notice success" role="status">{message}</div>}
    {!loading && !error && !courses.length && <p className="empty-state">No eligible courses are available.</p>}
    <Expand open={open && !loading && courses.length > 0}>
      <div id="add-eligible-course-body" className="eligible-course-select ec-add-body">
        {/* Course cards with credit pills (radio); picking one does what the old dropdown did. */}
        <fieldset className="ec-cards">
          <legend>Course</legend>
          {courses.map((course) => {
            const checked = selectedId === course.courseId;
            return <label key={course.courseId} className={checked ? 'ec-card is-selected' : 'ec-card'}>
              <input type="radio" name="add-eligible-course" value={course.courseId} checked={checked} disabled={Boolean(course.blockedReason)} onChange={(e) => setSelectedId(e.target.value)} />
              <span className="ec-card-code">{course.code}</span>
              <span className="ec-card-name">{course.name}</span>
              {course.blockedReason && <small>{course.blockedReason}</small>}
              <span className="ec-card-pills">
                <span className="ec-pill is-credit">{course.creditHours} hours</span>
                {course.courseType && <span className="ec-pill">{TYPE_LABELS[course.courseType] ?? course.courseType}</span>}
              </span>
            </label>;
          })}
        </fieldset>
        <button type="button" className="primary-button ec-add-button" disabled={!courses.some(course => course.courseId === selectedId && !course.blockedReason) || busy} onClick={addCourse}>{busy ? 'Adding…' : 'Add course'}</button>
      </div>
    </Expand>
  </section>;
}
