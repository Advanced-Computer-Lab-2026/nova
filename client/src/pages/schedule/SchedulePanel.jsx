import React, { useEffect, useState } from 'react';
import { getMySchedule, getStudentSchedule } from '../../api/schedules.js';
import RegisteredCourses from './RegisteredCourses.jsx';
import ScheduleView from './ScheduleView.jsx';
import './schedule.css';

const STUDENT_ROLES = ['normal_student', 'advising_student'];

// Req 31 for students: their own current weekly schedule.
function MySchedule({ token }) {
  const [schedule, setSchedule] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getMySchedule(token)
      .then((result) => { if (!cancelled) setSchedule(result.schedule); })
      .catch((error) => { if (!cancelled) setMessage(error.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token]);

  return (
    <>
      <h2>My weekly schedule</h2>
      {loading && <p className="empty-state">Loading your schedule…</p>}
      {!loading && message && <p className="empty-state">{message}</p>}
      {schedule && <ScheduleView schedule={schedule} />}
    </>
  );
}

// Req 31 for advisors, coordinators and administrators: look a student up by student ID.
function StudentScheduleLookup({ token, role }) {
  const [studentId, setStudentId] = useState('');
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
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
      {schedule && <ScheduleView schedule={schedule} showStudent />}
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
        </>
      ) : (
        <StudentScheduleLookup token={token} role={user.role} />
      )}
    </section>
  );
}

export default SchedulePanel;
