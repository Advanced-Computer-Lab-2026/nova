import React, { useEffect, useRef, useState } from 'react';
import { downloadMySchedulePdf, getMySchedule, getStudentSchedule, processStudentSchedule, removeStudentScheduleCourse, removeStudentScheduleSlot } from '../../api/schedules.js';
import { getAcademicHistory } from '../../api/academicHistory.js';
import EligibleGroups from './EligibleGroups.jsx';
import RegisteredCourses from './RegisteredCourses.jsx';
import ScheduleView from './ScheduleView.jsx';
import EligibleCoursesPanel from './EligibleCoursesPanel.jsx';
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
  const [courseRemoval, setCourseRemoval] = useState(null);
  const [removingCourse, setRemovingCourse] = useState(false);
  const [mandatoryCourseIds, setMandatoryCourseIds] = useState(null);
  const [mandatoryCourseError, setMandatoryCourseError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [confirmProcess, setConfirmProcess] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processIssues, setProcessIssues] = useState([]);

  useEffect(() => {
    if (!schedule || schedule.student.role !== 'advising_student') {
      setMandatoryCourseIds([]);
      setMandatoryCourseError('');
      return undefined;
    }

    let cancelled = false;
    setMandatoryCourseIds(null);
    setMandatoryCourseError('');
    getAcademicHistory(token, schedule.student.studentId)
      .then((history) => {
        if (!cancelled) {
          setMandatoryCourseIds((history.remaining || [])
            .filter((course) => ['failed', 'unattended'].includes(course.status))
            .map((course) => String(course.courseId)));
        }
      })
      .catch((error) => {
        if (!cancelled) setMandatoryCourseError(error.message || 'Mandatory course status could not be checked.');
      });
    return () => { cancelled = true; };
  }, [schedule?.id, schedule?.student?.studentId, schedule?.student?.role, token]);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setActionMessage('');
    setActionError('');
    setMandatoryCourseIds(null);
    setMandatoryCourseError('');
    setCourseRemoval(null);
    setProcessIssues([]);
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

  async function confirmCourseRemoval() {
    if (!courseRemoval || removingCourse || !schedule) return;
    setRemovingCourse(true);
    setActionError('');
    setActionMessage('');
    try {
      const result = await removeStudentScheduleCourse(
        token, schedule.student.studentId, schedule.id, courseRemoval.courseId
      );
      setSchedule(result.schedule);
      setActionMessage(result.message || 'Course removed from the draft schedule.');
      setCourseRemoval(null);
    } catch (removeError) {
      setActionError(removeError.message || 'The course could not be removed. Check your connection and try again.');
    } finally {
      setRemovingCourse(false);
    }
  }

  // Req 81: finalize a review-ready advising schedule. If it is blocked, list every reason.
  async function confirmProcessing() {
    if (processing || !schedule) return;
    setProcessing(true);
    setActionError('');
    setActionMessage('');
    setProcessIssues([]);
    try {
      const result = await processStudentSchedule(token, schedule.student.studentId, schedule.id);
      setSchedule(result.schedule);
      setActionMessage(result.message || 'Schedule processed.');
      setConfirmProcess(false);
    } catch (processError) {
      setActionError(processError.message || 'The schedule could not be processed. Check your connection and try again.');
      setProcessIssues(processError.response?.issues ?? []);
      setConfirmProcess(false);
    } finally {
      setProcessing(false);
    }
  }

  const canProcess = ['advisor', 'coordinator'].includes(role)
    && schedule?.student.role === 'advising_student'
    && schedule.status === 'ready_for_student_review';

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
      {actionError && <div className="notice error schedule-notice" role="alert">
        {actionError}
        {processIssues.length > 0 && <ul className="process-issues">{processIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
      </div>}
      {canProcess && (
        <div className="schedule-actions process-actions">
          <button type="button" className="action-button is-primary" onClick={() => { setConfirmProcess(true); setActionError(''); setActionMessage(''); setProcessIssues([]); }}>
            Process schedule
          </button>
          <span className="section-hint">Finalizes the schedule. The student can then view and download it.</span>
        </div>
      )}
      {mandatoryCourseError && schedule?.status === 'draft' && <div className="notice error schedule-notice" role="alert">
        Course removal is unavailable because NOVA could not verify which courses are mandatory. {mandatoryCourseError}
      </div>}
      {schedule?.status === 'draft' && schedule.student.role === 'advising_student' && mandatoryCourseIds === null && !mandatoryCourseError && (
        <p className="empty-state" role="status">Checking mandatory course status…</p>
      )}
      {schedule && <ScheduleView
        schedule={schedule}
        showStudent
        mandatoryCourseIds={mandatoryCourseIds || []}
        onRemoveCourse={['advisor', 'coordinator'].includes(role) && schedule.student.role === 'advising_student'
          && schedule.status === 'draft' && Array.isArray(mandatoryCourseIds)
          ? (course) => { setCourseRemoval(course); setActionError(''); setActionMessage(''); }
          : undefined}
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
      {confirmProcess && schedule && (
        <div className="slot-confirm-backdrop" role="presentation">
          <section className="slot-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="process-title" aria-describedby="process-description">
            <h3 id="process-title">Process this schedule?</h3>
            <p id="process-description">
              {schedule.student.fullName}&apos;s schedule will be finalized and a seat will be reserved in every assigned slot.
              The student will be able to view and download it, and can no longer request slot changes.
            </p>
            <div className="schedule-actions">
              <button type="button" className="action-button" disabled={processing} onClick={() => setConfirmProcess(false)}>Cancel</button>
              <button type="button" className="action-button is-primary" disabled={processing} onClick={confirmProcessing}>
                {processing && <span className="inline-spinner" aria-hidden="true" />}
                {processing ? 'Processing…' : 'Process schedule'}
              </button>
            </div>
          </section>
        </div>
      )}
      {courseRemoval && (
        <div className="slot-confirm-backdrop" role="presentation">
          <section className="slot-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="remove-course-title" aria-describedby="remove-course-description">
            <h3 id="remove-course-title">Remove course from draft?</h3>
            <p id="remove-course-description">
              Remove {courseRemoval.code} — {courseRemoval.name} from {schedule.student.fullName}&apos;s draft schedule?
              Its assigned slots will be removed with it. Other courses will stay in the schedule.
            </p>
            <div className="schedule-actions">
              <button type="button" className="action-button" disabled={removingCourse} onClick={() => setCourseRemoval(null)}>Cancel</button>
              <button type="button" className="remove-course-button" disabled={removingCourse} onClick={confirmCourseRemoval}>
                {removingCourse && <span className="inline-spinner" aria-hidden="true" />}
                {removingCourse ? 'Removing…' : 'Remove course'}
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
        <><StudentScheduleLookup token={token} role={user.role} />{['advisor', 'coordinator'].includes(user.role) && <EligibleCoursesPanel token={token} />}</>
      )}
    </section>
  );
}

export default SchedulePanel;
