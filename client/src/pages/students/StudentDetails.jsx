import React, { useEffect, useState } from 'react';
import { getStudent } from '../../api/students.js';
import AcademicRecordPanel from '../academic/AcademicRecordPanel.jsx';
import ScheduleActivityHistory from '../advising/ScheduleActivityHistory.jsx';
import AdvisingOverview from '../advisingOverview/AdvisingOverview.jsx';
import { EMPTY, formatDate, initials, standingTone, statusClass } from './studentFormat.js';
import { Skeleton } from '../pageKit.jsx';

function Detail({ label, children }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children ?? EMPTY}</dd>
    </>
  );
}

// Req 9: the details of a student selected from the search or filter results.
// "Back to student list" returns to the list with its search and filters unchanged.
// Req 54: when canViewAcademicHistory is true (coordinators), an advising student's
// details also offer "View academic history".
// Req 59: an advising student's details also show the advising overview (coordinators and
// administrators both reach this view).
function StudentDetails({ token, studentId, onBack, canViewAcademicHistory = false }) {
  const [student, setStudent] = useState(null);
  const [error, setError] = useState('');
  const [showAcademicHistory, setShowAcademicHistory] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setStudent(null);
    setError('');
    getStudent(token, studentId)
      .then((result) => { if (!cancelled) setStudent(result.student); })
      .catch((fetchError) => { if (!cancelled) setError(fetchError.message); });
    return () => { cancelled = true; };
  }, [token, studentId]);

  if (showAcademicHistory && student) {
    return (
      <AcademicRecordPanel
        token={token}
        studentId={student.id}
        title={`Academic history · ${student.fullName}`}
        onBack={() => setShowAcademicHistory(false)}
        backLabel="← Back to student details"
      />
    );
  }

  return (
    <div className="student-details">
      <button type="button" className="secondary-button details-back-button" onClick={onBack}>
        ← Back to student list
      </button>

      {!student && !error && (
        <div className="directory-loading">
          <Skeleton lines={4} label="Loading student details…" />
          <p className="empty-state">Loading student details…</p>
        </div>
      )}
      {error && <div className="notice error directory-notice" role="alert">{error}</div>}

      {student && (
        <>
          {/* The "ID card": glass header with the animated aurora border (UI guide, Area F). */}
          <header className="student-id-card nb-aurora-border">
            <span className={`student-avatar is-large is-${standingTone(student.academicStanding)}`} aria-hidden="true">
              {initials(student.fullName)}
            </span>
            <div className="student-id-main">
              <div className="details-heading">
                <h3>{student.fullName}</h3>
                <span className={student.isActive ? 'account-tag is-active' : 'account-tag is-inactive'}>
                  {student.isActive ? 'Active account' : 'Inactive account'}
                </span>
              </div>
              <p className="details-subtitle">{student.studentType} · {student.email}</p>
              <ul className="student-id-facts">
                <li><span>Student ID</span>{student.studentId ?? EMPTY}</li>
                <li><span>Major</span>{student.major ?? EMPTY}</li>
                <li><span>Semester</span>{student.currentSemester ?? EMPTY}</li>
                <li>
                  <span>Standing</span>
                  <span className={`standing-pill is-${standingTone(student.academicStanding)}`}>
                    {student.academicStanding ?? EMPTY}
                  </span>
                </li>
              </ul>
            </div>

            {/* Actions for this student go here, e.g. req 10 (activate / deactivate account). */}
            {canViewAcademicHistory && student.studentType === 'Advising Student' && (
              <button type="button" className="primary-button student-id-action" onClick={() => setShowAcademicHistory(true)}>
                View academic history
              </button>
            )}
          </header>

          <div className="details-sections">
            <section className="details-section">
              <h4>Student information</h4>
              <dl className="details-grid">
                <Detail label="Full name">{student.fullName}</Detail>
                <Detail label="GUC email">{student.email}</Detail>
                <Detail label="Student ID">{student.studentId}</Detail>
                <Detail label="Student type">{student.studentType}</Detail>
                <Detail label="Major">{student.major}</Detail>
                <Detail label="Current semester">{student.currentSemester}</Detail>
                <Detail label="Academic standing">{student.academicStanding}</Detail>
                <Detail label="Account status">{student.isActive ? 'Active' : 'Inactive'}</Detail>
                <Detail label="GPA">{student.gpa}</Detail>
                <Detail label="Completed hours">{student.completedHours}</Detail>
              </dl>
            </section>

            <section className="details-section">
              <h4>Scheduling workflow</h4>
              <dl className="details-grid">
                <Detail label="Assigned Advisor">
                  {student.assignedAdvisor && (
                    <>
                      {student.assignedAdvisor.fullName}
                      <small>{student.assignedAdvisor.email}</small>
                    </>
                  )}
                </Detail>
                <Detail label="Workflow status">
                  {student.workflowStatus && (
                    <span className={statusClass(student.workflowStatus)}>{student.workflowStatus}</span>
                  )}
                </Detail>
                <Detail label="Blocking step">{student.blockingStep}</Detail>
                <Detail label="Last update">{formatDate(student.lastUpdatedAt)}</Detail>
              </dl>
            </section>
          </div>

          {student.studentType === 'Advising Student' && (
            <section className="details-overview">
              <h4>Advising overview</h4>
              <AdvisingOverview token={token} studentId={student.id} />
              {student.studentId && <ScheduleActivityHistory key={student.studentId} token={token} studentId={student.studentId} />}
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default StudentDetails;
