import React, { useEffect, useState } from 'react';
import { getMyRegisteredCourse } from '../../api/schedules.js';

const SLOT_TYPES = [
  { key: 'lecture', label: 'Lecture' },
  { key: 'tutorial', label: 'Tutorial' },
  { key: 'lab', label: 'Lab' }
];

// Req 33: the assigned lecture, tutorial and lab of the selected registered course.
function CourseSlotDetails({ token, courseId }) {
  const [course, setCourse] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setCourse(null);
    setError('');
    getMyRegisteredCourse(token, courseId)
      .then((data) => { if (!cancelled) setCourse(data.course); })
      .catch((fetchError) => { if (!cancelled) setError(fetchError.message); });
    return () => { cancelled = true; };
  }, [token, courseId]);

  if (error) return <div className="notice error schedule-notice" role="alert">{error}</div>;
  if (!course) return <p className="empty-state course-details-loading">Loading course details…</p>;

  return (
    <div className="course-details" aria-live="polite">
      <h3>{course.code} {course.name}</h3>
      <p className="course-details-meta">
        {course.creditHours} credit hours
        {course.instructors.length > 0 && `, taught by ${course.instructors.join(', ')}`}
      </p>
      <div className="slot-grid">
        {SLOT_TYPES.map(({ key, label }) => {
          const slot = course[key];
          return (
            <section className={slot ? `slot-card is-${key}` : 'slot-card is-empty'} key={key}>
              <h4>{label}</h4>
              {slot ? (
                <dl>
                  <dt>Group</dt><dd>{slot.groupNumber}</dd>
                  <dt>Day</dt><dd>{slot.day}</dd>
                  <dt>Time</dt><dd>{slot.startTime} to {slot.endTime}</dd>
                  <dt>Room</dt><dd>{slot.room}</dd>
                </dl>
              ) : (
                <p>None assigned for this course.</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

export default CourseSlotDetails;
