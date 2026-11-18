import React, { useEffect, useRef, useState } from 'react';
import StudentPreferencesView, { CreateAdvisingDraft } from '../../StudentPreferencesView.jsx';
import { apiRequest } from '../../api/apiClient.js';

const advisingRequest = (path, token, options = {}) => apiRequest(path, { ...options, token });
import { downloadMySchedulePdf, getMySchedule, getStudentSchedule, removeStudentScheduleCourse, removeStudentScheduleSlot } from '../../api/schedules.js';
import EligibleGroups from './EligibleGroups.jsx';
import RegisteredCourses from './RegisteredCourses.jsx';
import ScheduleView from './ScheduleView.jsx';
import EligibleCoursesPanel from './EligibleCoursesPanel.jsx';
import ScheduleSlotAssignment from './ScheduleSlotAssignment.jsx';
import ScheduleSlotChange from './ScheduleSlotChange.jsx';
import DraftWorkflowPanel from './DraftWorkflowPanel.jsx';
import ReopenSchedulePanel from './ReopenSchedulePanel.jsx';
import AddEligibleCoursePanel from './AddEligibleCoursePanel.jsx';
import SavedDrafts from './SavedDrafts.jsx';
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

  useEffect(() => {
    if (schedule?.status !== 'ready_for_student_review') return undefined;
    let cancelled = false;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const result = await getMySchedule(token);
        if (!cancelled) setSchedule(result.schedule);
      } catch {
        // Keep the last visible schedule if a background refresh briefly fails.
      } finally {
        refreshing = false;
      }
    };
    const timer = window.setInterval(refresh, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [token, schedule?.status]);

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
function StudentScheduleLookup({ token, role, onScheduleMutation }) {
  const resultRef = useRef(null);
  const [advisingStudent, setAdvisingStudent] = useState(null);
  const [studentId, setStudentId] = useState('');
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [removal, setRemoval] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [slotChange, setSlotChange] = useState(null);
  const [courseRemoval, setCourseRemoval] = useState(null);
  const [removingCourse, setRemovingCourse] = useState(false);
  const [mandatoryCourseIds, setMandatoryCourseIds] = useState(null);
  const [mandatoryCourseError, setMandatoryCourseError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [draftsRevision, setDraftsRevision] = useState(0);
  useEffect(() => {
    if (!busy && (schedule || advisingStudent)) {
      resultRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      resultRef.current?.focus({ preventScroll: true });
    }
  }, [busy, schedule?.id, advisingStudent?.studentId]);

  useEffect(() => {
    if (!schedule || schedule.student.role !== 'advising_student') {
      setMandatoryCourseIds([]);
      setMandatoryCourseError('');
      return undefined;
    }

    let cancelled = false;
    setMandatoryCourseIds(null);
    setMandatoryCourseError('');
    advisingRequest(`/advising-students/${encodeURIComponent(schedule.student.studentId)}/mandatory-course-candidates`, token)
      .then((result) => {
        if (!cancelled) {
          setMandatoryCourseIds((result.candidates || []).map(candidate => String(candidate.course._id)));
        }
      })
      .catch((error) => {
        if (!cancelled) setMandatoryCourseError(error.message || 'Mandatory course status could not be checked.');
      });
    return () => { cancelled = true; };
  }, [schedule?.id, schedule?.student?.studentId, schedule?.student?.role, token]);

  async function handleSubmit(event) {
    event.preventDefault();
    await lookUp(studentId.trim());
  }

  // Loads a student's schedule: from the form, from "Continue editing" (req 74) and after a draft is marked ready.
  async function lookUp(id, message = '') {
    setBusy(true);
    setError('');
    setActionMessage(message);
    setActionError('');
    setMandatoryCourseIds(null);
    setMandatoryCourseError('');
    setCourseRemoval(null);
    setSchedule(null);
    setAdvisingStudent(null);
    try {
      const result = await getStudentSchedule(token, id);
      setSchedule(result.schedule);
    } catch (lookupError) {
      if (lookupError.status === 404 && ['advisor', 'coordinator'].includes(role)) {
        try {
          const result = await advisingRequest(`/scheduling-preferences/students/${encodeURIComponent(id)}`, token);
          setAdvisingStudent(result.student);
        } catch (studentError) { setError(studentError.message); }
      } else {
      setError(lookupError.message);
      }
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
      onScheduleMutation();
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
      onScheduleMutation();
      setActionMessage(result.message || 'Course removed from the draft schedule.');
      setCourseRemoval(null);
    } catch (removeError) {
      setActionError(removeError.message || 'The course could not be removed. Check your connection and try again.');
    } finally {
      setRemovingCourse(false);
    }
  }

  return (
    <>
      {['advisor', 'coordinator'].includes(role) && <SavedDrafts
        token={token}
        refreshKey={draftsRevision}
        onContinue={(id) => { setStudentId(id); lookUp(id); }}
      />}
      <h2>Student weekly schedule</h2>
      <p className="section-hint">
        {role === 'advisor'
          ? 'Enter an advising student’s ID to view their draft, review-ready or processed schedule.'
          : 'Enter a student’s ID to view their current schedule.'}
        {role === 'administrator' && ' Administrators have read-only access.'}
      </p>
      <form className="lookup-form schedule-student-lookup" onSubmit={handleSubmit}>
        <label htmlFor="schedule-student-id">Student ID</label>
        <input
          id="schedule-student-id"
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
      <div ref={resultRef} tabIndex={-1} className="schedule-result-target" />
      {advisingStudent && !schedule && <section className="schedule-advising-workspace">
        <h2>{advisingStudent.fullName}</h2>
        <p className="section-hint">No schedule yet. Review this student’s preferences and create a draft to begin.</p>
        <StudentPreferencesView studentId={advisingStudent.studentId} token={token} request={advisingRequest} />
        <CreateAdvisingDraft studentId={advisingStudent.studentId} token={token} request={advisingRequest} onChanged={() => { setDraftsRevision(n => n + 1); return lookUp(advisingStudent.studentId); }} />
      </section>}
      {error && <div className="notice error schedule-notice" role="alert">{error}</div>}
      {actionMessage && <div className="notice success schedule-notice" role="status">{actionMessage}</div>}
      {actionError && <div className="notice error schedule-notice" role="alert">{actionError}</div>}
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
        onChangeSlot={['advisor', 'coordinator'].includes(role) && schedule.student.role === 'advising_student'
          && ['draft', 'ready_for_student_review'].includes(schedule.status)
          ? (course, slot) => { setSlotChange({ course, slot }); setActionError(''); setActionMessage(''); }
          : undefined}
      />}
      {schedule?.status === 'draft' && schedule.student.role === 'advising_student'
        && ['advisor', 'coordinator'].includes(role) && <AddEligibleCoursePanel
          token={token}
          schedule={schedule}
          onAdded={(updatedSchedule) => { setSchedule(updatedSchedule); onScheduleMutation(); }}
        />}
      {schedule?.student.role === 'advising_student' && ['advisor', 'coordinator'].includes(role) && (
        <section className="schedule-advising-workspace">
          <header><h2>Plan this student’s draft</h2><p className="section-hint">Review preferences, select mandatory courses and request exceptions here. Use the schedule controls below to save, validate and assign slots.</p></header>
          <details open><summary>Scheduling preferences</summary><StudentPreferencesView key={schedule.student.studentId} studentId={schedule.student.studentId} token={token} request={advisingRequest} /></details>
          <CreateAdvisingDraft key={schedule.student.studentId} studentId={schedule.student.studentId} token={token} request={advisingRequest} existingDraft={schedule.status === 'draft'} onChanged={async () => {
            try {
            const result = await getStudentSchedule(token, schedule.student.studentId);
            setSchedule(result.schedule);
            setDraftsRevision(n => n + 1);
            onScheduleMutation();
            } catch (refreshError) { setActionError(`Saved, but the schedule could not refresh: ${refreshError.message}`); }
          }} />
        </section>
      )}
      {['draft', 'ready_for_student_review'].includes(schedule?.status) && schedule.student.role === 'advising_student'
        && ['advisor', 'coordinator'].includes(role) && <DraftWorkflowPanel
          token={token}
          schedule={schedule}
          onSaved={() => setDraftsRevision((revision) => revision + 1)}
          onReady={(message) => { setDraftsRevision((revision) => revision + 1); lookUp(schedule.student.studentId, message); }}
        />}
      {schedule?.status === 'processed' && schedule.student.role === 'advising_student'
        && ['advisor', 'coordinator'].includes(role) && <ReopenSchedulePanel
          token={token}
          schedule={schedule}
          onReopened={(message) => { setDraftsRevision((revision) => revision + 1); lookUp(schedule.student.studentId, message); }}
        />}
      {['draft', 'ready_for_student_review'].includes(schedule?.status) && schedule.student.role === 'advising_student'
        && ['advisor', 'coordinator'].includes(role) && <ScheduleSlotAssignment
          token={token}
          schedule={schedule}
          onAssigned={(updatedSchedule) => {
            setSchedule(updatedSchedule);
            onScheduleMutation();
          }}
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
      {slotChange && <ScheduleSlotChange
        token={token}
        schedule={schedule}
        course={slotChange.course}
        slot={slotChange.slot}
        onCancel={() => setSlotChange(null)}
        onChanged={(updatedSchedule, message) => {
          setSchedule(updatedSchedule);
          onScheduleMutation();
          setActionMessage(message || 'Assigned slot changed successfully.');
          setActionError('');
          setSlotChange(null);
        }}
      />}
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
  const [availabilityRevision, setAvailabilityRevision] = useState(0);

  return (
    <section className="auth-card schedule-card">
      {isStudent ? (
        <>
          <MySchedule token={token} />
          <RegisteredCourses token={token} />
          {user.role === 'normal_student' && <EligibleGroups token={token} />}
        </>
      ) : (
        <><StudentScheduleLookup
          token={token}
          role={user.role}
          onScheduleMutation={() => setAvailabilityRevision((revision) => revision + 1)}
        />{['advisor', 'coordinator'].includes(user.role) && <EligibleCoursesPanel token={token} refreshKey={availabilityRevision} />}</>
      )}
    </section>
  );
}

export default SchedulePanel;
