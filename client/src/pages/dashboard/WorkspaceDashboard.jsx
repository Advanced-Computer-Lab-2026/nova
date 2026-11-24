import React, { useEffect, useState } from 'react';
import { getMySchedule } from '../../api/schedules.js';
import WeeklyCalendar from '../schedule/WeeklyCalendar.jsx';
import './dashboard.css';

const ROLE_LABELS = {
  normal_student: 'Student workspace',
  advising_student: 'Advising workspace',
  advisor: 'Advisor workspace',
  coordinator: 'Coordinator workspace',
  administrator: 'Administration workspace'
};

function WorkspaceDashboard({ session, profile, notifications, dashboardError, onMarkRead, navigation, onNavigate, onOpenSchedule, studentId, setStudentId, candidates, onLoadCandidates, candidateBusy }) {
  const { user, token } = session;
  const isStudent = ['normal_student', 'advising_student'].includes(user.role);
  const [schedule, setSchedule] = useState(null);
  const [scheduleMessage, setScheduleMessage] = useState('');
  const [scheduleLoading, setScheduleLoading] = useState(isStudent);
  const [showAllNotifications, setShowAllNotifications] = useState(false);

  useEffect(() => {
    if (!isStudent) return undefined;
    let cancelled = false;
    getMySchedule(token)
      .then((result) => { if (!cancelled) setSchedule(result.schedule); })
      .catch((error) => { if (!cancelled) setScheduleMessage(error.message); })
      .finally(() => { if (!cancelled) setScheduleLoading(false); });
    return () => { cancelled = true; };
  }, [isStudent, token]);

  const name = profile?.fullName || user.fullName || 'there';
  const roleLabel = ROLE_LABELS[user.role] || 'NOVA workspace';
  const quickLinks = navigation.filter((item) => item.id !== 'dashboard').slice(0, 4);
  const unreadCount = notifications.filter((item) => !item.isRead).length;

  return (
    <div className="workspace-dashboard">
      <div className="campus-photo-rail" role="img" aria-label="German University in Cairo campus" />
      <div className="workspace-dashboard-content">
        <section className="workspace-hero" aria-labelledby="workspace-welcome">
          <div className="workspace-hero-copy">
            <p className="eyebrow">{roleLabel} <span aria-hidden="true">/</span> GUC</p>
            <h1 id="workspace-welcome">Welcome back, {name.split(' ')[0]}.</h1>
            <p>Keep your academic week and university tasks in view.</p>
            {profile?.studentId && <span className="hero-student-id">Student ID {profile.studentId}</span>}
          </div>
          <figure className="campus-map-panel">
            <img src="/assets/guc-campus-map.png" alt="Map of the German University in Cairo campus" />
            <figcaption><span>GUC</span><strong>New Cairo campus</strong><small>Campus map</small></figcaption>
          </figure>
        </section>

        <div className="workspace-columns">
          <section className="week-overview" aria-labelledby="week-title">
            <header className="dashboard-panel-heading">
              <div><p className="eyebrow">Your timetable</p><h2 id="week-title">Weekly schedule</h2></div>
              <button type="button" className="text-button" onClick={onOpenSchedule}>Open full schedule <span aria-hidden="true">↗</span></button>
            </header>
            {scheduleLoading && <div className="dashboard-loading"><span className="inline-spinner" aria-hidden="true" />Loading your week…</div>}
            {!scheduleLoading && schedule && schedule.courses?.length > 0 && <div className="dashboard-calendar"><WeeklyCalendar days={schedule.days} /></div>}
            {!scheduleLoading && schedule && !schedule.courses?.length && <div className="dashboard-empty"><strong>Your week is clear for now.</strong><p>No courses have been added to this schedule yet.</p></div>}
            {isStudent && !scheduleLoading && !schedule && <div className="dashboard-empty"><strong>{scheduleMessage || 'Your schedule is not available yet.'}</strong><p>When a schedule is ready, your classes will appear here.</p></div>}
            {!isStudent && <div className="dashboard-empty staff-schedule-empty"><strong>Student schedule tools</strong><p>Look up a student to review their weekly classes and schedule status.</p><button type="button" className="primary-button" onClick={onOpenSchedule}>Open student schedule</button></div>}
            {schedule?.term && <p className="dashboard-term-note">{schedule.term.season} {schedule.term.academicYear} · {schedule.status?.replaceAll('_', ' ')}</p>}
          </section>

          <aside className="dashboard-rail" aria-label="Workspace overview">
            <section className="term-snapshot">
              <p className="eyebrow">At a glance</p>
              <h2>{profile?.currentSemester ? `Semester ${profile.currentSemester}` : 'Your workspace'}</h2>
              <dl>
                {profile?.major && <div><dt>Major</dt><dd>{profile.major}</dd></div>}
                {profile?.scheduleStatus && <div><dt>Schedule</dt><dd>{profile.scheduleStatus}</dd></div>}
                {profile?.academicStanding && <div><dt>Standing</dt><dd>{profile.academicStanding}</dd></div>}
                {!profile?.major && !profile?.scheduleStatus && !profile?.academicStanding && <div><dt>Role</dt><dd>{profile?.role?.replaceAll('_', ' ') || user.role.replaceAll('_', ' ')}</dd></div>}
              </dl>
              {profile?.blockingStep && <p className="snapshot-next-step"><span>Next step</span>{profile.blockingStep}</p>}
            </section>

            <section className="quick-actions">
              <header><p className="eyebrow">Navigate</p><h2>Quick actions</h2></header>
              {quickLinks.length ? <div className="quick-action-list">{quickLinks.map((item, index) => (
                <button type="button" key={item.id} onClick={() => onNavigate(item.id)}><span className="quick-action-number">0{index + 1}</span><strong>{item.label}</strong><span aria-hidden="true">↗</span></button>
              ))}</div> : <p className="empty-state">Your main workspace is ready.</p>}
            </section>

            <section className="dashboard-notifications">
              <header><div><p className="eyebrow">Inbox</p><h2>Notifications <span>{unreadCount}</span></h2></div>
                {notifications.length > 3 && <button type="button" className="text-button" aria-expanded={showAllNotifications} aria-controls="dashboard-notification-list" onClick={() => setShowAllNotifications(value => !value)}>{showAllNotifications ? 'Show recent' : `View all ${notifications.length}`}</button>}
              </header>
              {dashboardError && <p className="notice error" role="alert">{dashboardError}</p>}
              {notifications.length ? <ul id="dashboard-notification-list">{(showAllNotifications ? notifications : notifications.slice(0, 3)).map((item) => <li key={item._id} className={item.isRead ? 'is-read' : ''}>
                <div><strong>{item.title}</strong><p>{item.message}</p></div>
                {!item.isRead && <button type="button" aria-label={`Mark ${item.title} as read`} onClick={() => onMarkRead(item._id)}>Mark read</button>}
              </li>)}</ul> : <p className="dashboard-notification-empty">No new updates. You’re all caught up.</p>}
            </section>
          </aside>
        </div>
        {['advisor', 'coordinator'].includes(user.role) && <section className="mandatory-candidates-panel">
          <div><p className="eyebrow">Advising support</p><h2>Mandatory course candidates</h2><p>Review failed and unattended courses for an advising student.</p></div>
          <form className="lookup-form" onSubmit={onLoadCandidates}>
            <input aria-label="Advising student account ID" value={studentId} onChange={(event) => setStudentId(event.target.value)} placeholder="Student account ID" required />
            <button className="primary-button" type="submit" disabled={candidateBusy}>{candidateBusy ? 'Looking up…' : 'View courses'}</button>
          </form>
          {candidateBusy && <p className="inline-progress" role="status">Checking academic records and approved removals…</p>}
          {candidates && <div className="candidate-results">
            <p><strong>{candidates.student.fullName}</strong> · {candidates.student.email}</p>
            {candidates.candidates.length ? <ul className="candidate-list">{candidates.candidates.map((item) => <li key={item.course._id}>
              <strong>{item.course.code}</strong> — {item.course.name} <span className="mandatory-tag">Mandatory</span>
              <small>{item.attempts.map((attempt) => `${attempt.status} · ${attempt.academicYear}${attempt.season ? ` · ${attempt.season}` : ''}`).join('; ')}</small>
            </li>)}</ul> : <p className="empty-state">No failed or unattended courses found.</p>}
          </div>}
        </section>}
        <details className="account-details-disclosure" open>
          <summary>Account details</summary>
          <dl>
            {profile?.fullName && <div><dt>Full name</dt><dd>{profile.fullName}</dd></div>}
            {profile?.email && <div><dt>GUC email</dt><dd><a href={`mailto:${profile.email}`}>{profile.email}</a></dd></div>}
            {profile?.role && <div><dt>Role</dt><dd>{profile.role.replaceAll('_', ' ')}</dd></div>}
            {profile?.studentType && <div><dt>Student type</dt><dd>{profile.studentType}</dd></div>}
            {profile?.studentId && <div><dt>Student ID</dt><dd>{profile.studentId}</dd></div>}
            {profile?.major && <div><dt>Major</dt><dd>{profile.major}</dd></div>}
            {profile?.currentSemester && <div><dt>Current semester</dt><dd>{profile.currentSemester}</dd></div>}
            {profile?.academicStanding && <div><dt>Academic standing</dt><dd>{profile.academicStanding}</dd></div>}
            {profile?.scheduleStatus && <div><dt>Schedule status</dt><dd>{profile.scheduleStatus}</dd></div>}
            {profile?.assignedAdvisor && <div><dt>Assigned advisor</dt><dd>{profile.assignedAdvisor.fullName} · {profile.assignedAdvisor.email}</dd></div>}
          </dl>
        </details>
      </div>
    </div>
  );
}

export default WorkspaceDashboard;
