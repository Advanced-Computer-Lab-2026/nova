import React, { useEffect, useState } from 'react';
import { getMyRegisteredCourses } from '../../api/schedules.js';
import { motion, useReducedMotion } from 'motion/react';
import CourseSlotDetails from './CourseSlotDetails.jsx';
import { CountUp, Expand } from '../../theme/nebulaMotion.jsx';
import { Skeleton } from '../pageKit.jsx';

// A ring that fills as the credit hours count up (out of a full 34-hour load, capped).
function CreditRing({ total }) {
  const reduce = useReducedMotion();
  const circumference = 2 * Math.PI * 25;
  return (
    <div className="credit-ring" aria-label={`${total} registered credit hours`}>
      <svg viewBox="0 0 58 58" aria-hidden="true">
        <defs><linearGradient id="credit-ring-gradient" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{ stopColor: 'var(--nb-aurora)' }} /><stop offset="1" style={{ stopColor: 'var(--nb-pink)' }} /></linearGradient></defs>
        <circle className="credit-ring-track" cx="29" cy="29" r="25" />
        <motion.circle className="credit-ring-fill" cx="29" cy="29" r="25" strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }} animate={{ strokeDashoffset: circumference * (1 - Math.min(total / 34, 1)) }}
          transition={{ duration: reduce ? 0 : 1.1, ease: [0.22, 1, 0.36, 1] }} />
      </svg>
      <div aria-hidden="true"><strong><CountUp value={total} /></strong><span>credit hours</span></div>
    </div>
  );
}

// Req 32: the student's registered courses, the credit hours of each course
// and the total registered credit hours.
// Req 33: selecting a course shows its assigned lecture, tutorial and lab.
function RegisteredCourses({ token }) {
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getMyRegisteredCourses(token)
      .then((data) => { if (!cancelled) setResult(data); })
      .catch((error) => { if (!cancelled) setMessage(error.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token]);

  return (
    <section className="schedule-section">
      <div className="registered-heading">
        <h2>My registered courses</h2>
        {result && <CreditRing total={result.totalCreditHours} />}
      </div>
      {loading && <Skeleton rows lines={5} label="Loading your courses" />}
      {!loading && message && <p className="empty-state">{message}</p>}
      {result && (
        <p className="section-hint">Select a course to see its lecture, tutorial and lab details.</p>
      )}
      {result && (
        <div className="course-table-wrap"><table className="course-table">
          <thead>
            <tr>
              <th scope="col">Code</th>
              <th scope="col">Course</th>
              <th scope="col" className="is-number">Credit hours</th>
            </tr>
          </thead>
          <tbody>
            {result.courses.map((course) => (
              <tr
                key={course.courseId || course.code}
                className={course.courseId === selectedId ? 'is-selected' : undefined}
                onClick={() => setSelectedId(course.courseId)}
              >
                <td className="course-code">
                  <button
                    type="button"
                    aria-pressed={course.courseId === selectedId}
                    aria-label={`View details for ${course.code} ${course.name}`}
                  >
                    {course.code}
                  </button>
                </td>
                <td>{course.name}</td>
                <td className="is-number">{course.creditHours}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={2}>Total registered credit hours</th>
              <td className="is-number">{result.totalCreditHours}</td>
            </tr>
          </tfoot>
        </table></div>
      )}
      <Expand open={Boolean(result && selectedId)}>
        {selectedId && <CourseSlotDetails key={selectedId} token={token} courseId={selectedId} />}
      </Expand>
    </section>
  );
}

export default RegisteredCourses;
