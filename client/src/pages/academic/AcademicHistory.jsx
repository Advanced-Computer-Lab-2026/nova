import React, { useEffect, useState } from 'react';
import { getAcademicHistory } from '../../api/academicHistory.js';
import { coursesLabel, EMPTY, hoursLabel, REMAINING_STATUS, seasonLabel, seasonList } from './academicFormat.js';
import { CountUp } from '../../theme/nebulaMotion.jsx';
import { Skeleton } from '../pageKit.jsx';

// A GPA that counts up to its value, keeping the same number of decimals as the record.
export function GpaValue({ value, decimals }) {
  if (typeof value !== 'number') return value ?? EMPTY;
  const places = decimals ?? (String(value).split('.')[1] ?? '').length;
  return <CountUp value={value} decimals={places} />;
}

// Loading placeholder with the same words as before.
export function AcademicLoading({ text }) {
  return (
    <div className="academic-loading">
      <Skeleton lines={5} rows label={text} />
      <p className="empty-state">{text}</p>
    </div>
  );
}

// stage: where the section sits on the timeline ("done", "current" or "todo").
function CourseSection({ title, courses, hours, emptyText, stage, children }) {
  return (
    <section className={`academic-section is-${stage}`}>
      <div className="academic-section-heading">
        <h4>{title}</h4>
        <span className="count-pill">{coursesLabel(courses.length)} · {hoursLabel(hours)}</span>
      </div>
      {courses.length ? (
        <div className="academic-table-wrap">{children}</div>
      ) : <p className="empty-state">{emptyText}</p>}
    </section>
  );
}

// Req 54: a student's academic history organized into completed courses with grades,
// current courses and remaining courses, with the student's advisor, major, GPA,
// completed hours and current semester.
// studentId = null shows the logged-in advising student's own history.
function AcademicHistory({ token, studentId = null }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setHistory(null);
    setError('');
    getAcademicHistory(token, studentId)
      .then((result) => { if (!cancelled) setHistory(result); })
      .catch((fetchError) => { if (!cancelled) setError(fetchError.message); });
    return () => { cancelled = true; };
  }, [token, studentId]);

  if (error) return <div className="notice error academic-notice" role="alert">{error}</div>;
  if (!history) return <AcademicLoading text="Loading academic history…" />;

  const { student, completed, current, remaining, sectionHours } = history;

  return (
    <div className="academic-history">
      <dl className="academic-summary">
        <div><dt>Student</dt><dd>{student.fullName}<small>{student.studentId ?? EMPTY}</small></dd></div>
        <div>
          <dt>Advisor</dt>
          <dd>
            {student.advisor ? <>{student.advisor.fullName}<small>{student.advisor.email}</small></> : 'No Advisor assigned'}
          </dd>
        </div>
        <div><dt>Major</dt><dd>{student.major ?? EMPTY}</dd></div>
        <div><dt>GPA</dt><dd><GpaValue value={student.gpa} /></dd></div>
        <div><dt>Completed hours</dt><dd>{student.completedHours ?? EMPTY}</dd></div>
        <div><dt>Current semester</dt><dd>{student.currentSemester ?? EMPTY}</dd></div>
      </dl>

      {/* A vertical timeline: completed → current → remaining. */}
      <div className="academic-timeline">
      <CourseSection title="Completed courses" stage="done" courses={completed} hours={sectionHours.completed} emptyText="No completed courses yet.">
        <table className="academic-table">
          <thead>
            <tr><th scope="col">Code</th><th scope="col">Course</th><th scope="col" className="academic-number">Credit hours</th><th scope="col">Grade</th><th scope="col">Passed in</th></tr>
          </thead>
          <tbody>
            {completed.map((course) => (
              <tr key={course.courseId}>
                <td className="academic-code">{course.code}</td>
                <td>{course.name}</td>
                <td className="academic-number">{course.creditHours}</td>
                <td><span className="academic-grade">{course.grade ?? EMPTY}</span></td>
                <td>
                  {seasonLabel(course.season)} {course.academicYear}
                  {course.retaken && <small>After an earlier failed or unattended attempt</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CourseSection>

      <CourseSection title="Current courses" stage="current" courses={current} hours={sectionHours.current} emptyText="No courses in progress.">
        <table className="academic-table">
          <thead>
            <tr><th scope="col">Code</th><th scope="col">Course</th><th scope="col" className="academic-number">Credit hours</th><th scope="col">Term</th></tr>
          </thead>
          <tbody>
            {current.map((course) => (
              <tr key={course.courseId}>
                <td className="academic-code">{course.code}</td>
                <td>{course.name}</td>
                <td className="academic-number">{course.creditHours}</td>
                <td>{seasonLabel(course.season)} {course.academicYear}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CourseSection>

      <CourseSection title="Remaining courses" stage="todo" courses={remaining} hours={sectionHours.remaining} emptyText="No remaining courses.">
        <table className="academic-table">
          <thead>
            <tr><th scope="col">Code</th><th scope="col">Course</th><th scope="col" className="academic-number">Credit hours</th><th scope="col">Prerequisites</th><th scope="col">Offering season</th><th scope="col">Status</th></tr>
          </thead>
          <tbody>
            {remaining.map((course) => {
              const status = REMAINING_STATUS[course.status] ?? REMAINING_STATUS.not_taken;
              return (
                <tr key={course.courseId}>
                  <td className="academic-code">{course.code}</td>
                  <td>{course.name}</td>
                  <td className="academic-number">{course.creditHours}</td>
                  <td>
                    {course.prerequisites.length
                      ? course.prerequisites.map((prerequisite) => (
                        <span key={prerequisite.courseId} className="academic-prerequisite" title={prerequisite.name}>
                          {prerequisite.code}
                        </span>
                      ))
                      : 'None'}
                  </td>
                  <td>{seasonList(course.offeringSeasons)}</td>
                  <td><span className={status.className}>{status.label}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CourseSection>
      </div>
    </div>
  );
}

export default AcademicHistory;
