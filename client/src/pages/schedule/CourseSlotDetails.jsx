import React, { useEffect, useState } from 'react';
import { FlaskConical, Presentation, Users } from 'lucide-react';
import { getMyRegisteredCourse } from '../../api/schedules.js';
import { Skeleton } from '../pageKit.jsx';

const SLOT_TYPES = [
  { key: 'lecture', label: 'Lecture', Icon: Presentation },
  { key: 'tutorial', label: 'Tutorial', Icon: Users },
  { key: 'lab', label: 'Lab', Icon: FlaskConical }
];

// Req 33: the assigned lectures, tutorials and labs of the selected registered course.
// A course can meet more than once a week, so each type lists every session.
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
  if (!course) return <div className="course-details-loading"><Skeleton lines={3} label="Loading course details" /></div>;

  return (
    <div className="course-details" aria-live="polite">
      <h3><span>{course.code}</span> {course.name}</h3>
      <p className="course-details-meta">
        {course.creditHours} credit hours
        {course.instructors.length > 0 && `, taught by ${course.instructors.join(', ')}`}
      </p>
      <div className="slot-grid">
        {SLOT_TYPES.map(({ key, label, Icon }) => {
          const sessions = course[`${key}s`] ?? [];
          return (
            <section className={sessions.length ? `slot-card is-${key}` : 'slot-card is-empty'} key={key}>
              <h4><Icon size={16} strokeWidth={1.75} aria-hidden="true" />{sessions.length > 1 ? `${label}s (${sessions.length} a week)` : label}</h4>
              {sessions.length ? (
                sessions.map((slot) => (
                  <dl key={slot.slotId}>
                    <dt>Group</dt><dd>{slot.groupNumber}</dd>
                    <dt>Day</dt><dd>{slot.day}</dd>
                    <dt>Time</dt><dd>{slot.startTime} to {slot.endTime}</dd>
                    <dt>Room</dt><dd>{slot.room}</dd>
                  </dl>
                ))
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
