import React, { useEffect, useRef, useState } from 'react';
import { downloadMySchedulePdf, getMySchedule, getStudentSchedule, removeStudentScheduleSlot } from '../../api/schedules.js';
import EligibleGroups from './EligibleGroups.jsx';
import RegisteredCourses from './RegisteredCourses.jsx';
import ScheduleView from './ScheduleView.jsx';
import './schedule.css';

const STUDENT_ROLES = ['normal_student', 'advising_student'];

// Req 49: prints only the schedule. A copy of it is placed directly inside <body> and the
// print styles in schedule.css hide everything else, so printing does not depend on how the
// rest of the page is laid out. The copy is removed when the print dialog closes.
function printSchedule(element) {
  if (!element) return;
  const printRoot = document.createElement('div');
  printRoot.className = 'schedule-print-root';
  printRoot.appendChild(element.cloneNode(true));
  document.body.appendChild(printRoot);
  document.body.classList.add('printing-schedule');

  const finish = () => {
    printRoot.remove();
    document.body.classList.remove('printing-schedule');
    window.removeEventListener('afterprint', finish);
  };
  window.addEventListener('afterprint', finish);
  window.print();
}

// Req 31 for students: their own current weekly schedule.
// Req 49: a processed schedule can be downloaded as a PDF or printed.
function MySchedule({ token }) {
  const [schedule, setSchedule] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const printableRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getMySchedule(token)
      .then((result) => { if (!cancelled) setSchedule(result.schedule); })
      .catch((error) => { if (!cancelled) setMessage(error.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token]);

  async function handleDownload() {
    setDownloading(true);
    setDownloadError('');
    try {
      const pdf = await downloadMySchedulePdf(token);
      const url = URL.createObjectURL(pdf);
      const link = document.createElement('a');
      link.href = url;
      link.download = `nova-schedule-${schedule.term?.season ?? 'term'}-${(schedule.term?.academicYear ?? '').replace('/', '-')}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setDownloadError(error.message);
    } finally {
      setDownloading(false);
    }
  }

  const isProcessed = schedule?.status === 'processed';

  return (
    <div ref={printableRef}>
      <div className="schedule-heading">
        <h2>My weekly schedule</h2>
        {isProcessed && (
          <div className="schedule-actions">
            <button type="button" className="action-button is-primary" onClick={handleDownload} disabled={downloading}>
              {downloading ? 'Preparing PDF…' : 'Download PDF'}
            </button>
            <button type="button" className="action-button" onClick={() => printSchedule(printableRef.current)}>Print</button>
          </div>
        )}
      </div>
      {downloadError && <div className="notice error schedule-notice" role="alert">{downloadError}</div>}
      {loading && <p className="empty-state">Loading your schedule…</p>}
      {!loading && message && <p className="empty-state">{message}</p>}
      {schedule && <ScheduleView schedule={schedule} printStudent />}
    </div>
  );
}

// Req 31 for advisors, coordinators and administrators: look a student up by student ID.
function StudentScheduleLookup({ token, role }) {
  const [studentId, setStudentId] = useState('');
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [removal, setRemoval] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setActionMessage('');
    setActionError('');
    setSchedule(null);
    try {
      const result = await getStudentSchedule(token, studentId.trim());
      setSchedule(result.schedule);
    } catch (lookupError) {
      setError(lookupError.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemoval() {
    if (!removal || removing || !schedule) return;
    setRemoving(true);
    setActionError('');
    setActionMessage('');
    try {
      const result = await removeStudentScheduleSlot(
        token, schedule.student.studentId, schedule.id, removal.course.courseId, removal.slot.slotId
      );
      setSchedule(result.schedule);
      setActionMessage(result.message || 'Assigned slot removed successfully.');
      setRemoval(null);
    } catch (removeError) {
      setActionError(removeError.message || 'The slot could not be removed. Check your connection and try again.');
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      <h2>Student weekly schedule</h2>
      <p className="section-hint">
        {role === 'advisor'
          ? 'Enter an advising student’s ID to view their draft, review-ready or processed schedule.'
          : 'Enter a student’s ID to view their current schedule.'}
        {role === 'administrator' && ' Administrators have read-only access.'}
      </p>
      <form className="lookup-form" onSubmit={handleSubmit}>
        <input
          aria-label="Student ID"
          value={studentId}
          onChange={(event) => setStudentId(event.target.value)}
          placeholder="Student ID, e.g. 52-1234"
          required
        />
        <button className="primary-button" type="submit" disabled={busy}>
          {busy ? 'Loading…' : 'View schedule'}
        </button>
      </form>
      {error && <div className="notice error schedule-notice" role="alert">{error}</div>}
      {actionMessage && <div className="notice success schedule-notice" role="status">{actionMessage}</div>}
      {actionError && <div className="notice error schedule-notice" role="alert">{actionError}</div>}
      {schedule && <ScheduleView
        schedule={schedule}
        showStudent
        onRemoveSlot={['advisor', 'coordinator'].includes(role) && schedule.student.role === 'advising_student'
          && ['draft', 'ready_for_student_review'].includes(schedule.status)
          ? (course, slot) => { setRemoval({ course, slot }); setActionError(''); setActionMessage(''); }
          : undefined}
      />}
      {removal && (
        <div className="slot-confirm-backdrop" role="presentation">
          <section className="slot-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="remove-slot-title" aria-describedby="remove-slot-description">
            <h3 id="remove-slot-title">Remove assigned slot?</h3>
            <p id="remove-slot-description">
              Remove the {removal.slot.type} slot for {removal.course.code}, group {removal.slot.groupNumber}?
              The course and its other assigned slots will stay in the schedule.
            </p>
            <div className="schedule-actions">
              <button type="button" className="action-button" disabled={removing} onClick={() => setRemoval(null)}>Cancel</button>
              <button type="button" className="remove-slot-button" disabled={removing} onClick={confirmRemoval}>
                {removing && <span className="inline-spinner" aria-hidden="true" />}
                {removing ? 'Removing…' : 'Remove slot'}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

// The schedule card shown under the dashboard. Students see their own schedule;
// advisors, coordinators and administrators look a student up.
function SchedulePanel({ session }) {
  const { token, user } = session;
  const isStudent = STUDENT_ROLES.includes(user.role);

  return (
    <section className="auth-card schedule-card">
      {isStudent ? (
        <>
          <MySchedule token={token} />
          <RegisteredCourses token={token} />
          {user.role === 'normal_student' && <EligibleGroups token={token} />}
        </>
      ) : (
        <StudentScheduleLookup token={token} role={user.role} />
      )}
    </section>
  );
}

export default SchedulePanel;
