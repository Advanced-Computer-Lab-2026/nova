import React, { useEffect, useState } from 'react';
import { getMyRegisteredCourses } from '../../api/schedules.js';

// Req 32: the student's registered courses, the credit hours of each course
// and the total registered credit hours.
function RegisteredCourses({ token }) {
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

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
      <h2>My registered courses</h2>
      {loading && <p className="empty-state">Loading your courses…</p>}
      {!loading && message && <p className="empty-state">{message}</p>}
      {result && (
        <table className="course-table">
          <thead>
            <tr>
              <th scope="col">Code</th>
              <th scope="col">Course</th>
              <th scope="col" className="is-number">Credit hours</th>
            </tr>
          </thead>
          <tbody>
            {result.courses.map((course) => (
              <tr key={course.courseId || course.code}>
                <td className="course-code">{course.code}</td>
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
        </table>
      )}
    </section>
  );
}

export default RegisteredCourses;
