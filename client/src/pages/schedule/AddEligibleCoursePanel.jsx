import React, { useEffect, useState } from 'react';
import { getEligibleCourses } from '../../api/eligibleCourses.js';
import { addEligibleStudentScheduleCourse } from '../../api/schedules.js';

export default function AddEligibleCoursePanel({ token, schedule, onAdded }) {
  const [courses, setCourses] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const termId = schedule.term?.id ?? schedule.term?._id;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getEligibleCourses(token, schedule.student.studentId, termId)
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

  return <section className="schedule-slot-assignment" aria-label="Add eligible course">
    <h3>Add an eligible course</h3>
    <p className="section-hint">Choose a non-mandatory course for this student and term. Slots are assigned separately below.</p>
    {loading && <p className="empty-state" role="status">Loading eligible courses…</p>}
    {error && <div className="notice error" role="alert">{error}</div>}
    {message && <div className="notice success" role="status">{message}</div>}
    {!loading && !error && !courses.length && <p className="empty-state">No eligible courses are available.</p>}
    {!loading && courses.length > 0 && <div className="eligible-course-select">
      <label>Course<select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
        <option value="">Select an eligible course</option>
        {courses.map((course) => <option key={course.courseId} value={course.courseId}>{course.code} — {course.name} ({course.creditHours} hours)</option>)}
      </select></label>
      <button type="button" className="primary-button" disabled={!selectedId || busy} onClick={addCourse}>{busy ? 'Adding…' : 'Add course'}</button>
    </div>}
  </section>;
}
