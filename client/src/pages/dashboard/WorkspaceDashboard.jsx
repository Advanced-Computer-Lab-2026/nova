import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight, BellRing, BookOpen, CalendarDays, CalendarRange, CheckCheck, Clock3, Compass, GraduationCap,
  Inbox, Layers, Moon, Orbit, Repeat, Search, Sparkles, Users, Wallet, Wrench
} from 'lucide-react';
import { getMySchedule } from '../../api/schedules.js';
import WeeklyCalendar from '../schedule/WeeklyCalendar.jsx';
import CampusIllustration from './CampusIllustration.jsx';
import { CountUp, StaggerList, ease, staggerItem, useSpotlight } from '../../theme/nebulaMotion.jsx';
import { findCurrentClass, findNextClass, formatCountdown, greeting, minutesNow, todayName, toMinutes } from './dashboardTime.js';
import './dashboard.css';

const ROLE_LABELS = {
  normal_student: 'Student workspace',
  advising_student: 'Advising workspace',
  advisor: 'Advisor workspace',
  coordinator: 'Coordinator workspace',
  administrator: 'Administration workspace'
};

const QUICK_ICONS = {
  schedule: CalendarDays, swaps: Repeat, calendar: CalendarRange, students: Users, 'schedule-history': Clock3,
  templates: Layers, assignments: Users, 'exit-exams': GraduationCap, 'mandatory-removals': BookOpen,
  preferences: Compass, advising: Compass, 'slot-changes': Repeat, graduation: GraduationCap,
  'extra-hours': Clock3, payments: Wallet, 'extra-hours-finance': Wallet, accounts: Users,
  terms: CalendarRange, catalogue: BookOpen, offerings: Layers
};

const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

// Re-renders every 30 seconds so the countdown and the "now" line stay current.
function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

// A stat tile that leans up to 6 degrees toward the cursor.
function StatTile({ icon: Icon, label, value, note, ring }) {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  function onMove(event) {
    if (reduce) return;
    const box = ref.current.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    ref.current.style.setProperty('--tilt-x', `${(-y * 6).toFixed(2)}deg`);
    ref.current.style.setProperty('--tilt-y', `${(x * 6).toFixed(2)}deg`);
  }
  function reset() {
    ref.current.style.setProperty('--tilt-x', '0deg');
    ref.current.style.setProperty('--tilt-y', '0deg');
  }
  const circumference = 2 * Math.PI * 17;
  return (
    <motion.article className="stat-tile" ref={ref} onPointerMove={onMove} onPointerLeave={reset} variants={staggerItem}>
      <div className="stat-tile-icon">
        {ring !== undefined && (
          <svg className="stat-ring-svg" viewBox="0 0 40 40" aria-hidden="true">
            <circle className="stat-ring-track" cx="20" cy="20" r="17" />
            <motion.circle
              className="stat-ring" cx="20" cy="20" r="17" strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: circumference * (1 - Math.min(Math.max(ring, 0), 1)) }}
              transition={{ duration: reduce ? 0 : 1.1, ease }}
            />
          </svg>
        )}
        <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
      </div>
      <strong className="stat-tile-value">{value === null ? '–' : <CountUp value={value} />}</strong>
      <span className="stat-tile-label">{label}</span>
      {note && <small className="stat-tile-note">{note}</small>}
    </motion.article>
  );
}

// The campus "viewport": the Nova University picture when it exists, drawn in CSS underneath otherwise.
function CampusViewport() {
  return (
    <figure className="campus-viewport" role="img" aria-label="Nova University campus at night under the aurora">
      <div className="campus-scene" aria-hidden="true"><CampusIllustration /></div>
      <div className="campus-photo" aria-hidden="true" />
      <figcaption><Orbit size={16} strokeWidth={1.75} aria-hidden="true" /><span><strong>Nova University</strong><small>Planet Nova Prime</small></span></figcaption>
    </figure>
  );
}

function NextClassCard({ days, now, onOpenSchedule }) {
  const current = findCurrentClass(days, now);
  const next = findNextClass(days, now);
  const todayHasClasses = days?.some((day) => day.day === todayName(now) && day.sessions.length > 0);
  if (!next && !current) return null;
  const shown = current ?? next.session;
  return (
    <section className={`next-class ${current ? 'is-live' : ''}`} aria-labelledby="next-class-title">
      <header>
        <p className="eyebrow">{current ? 'Happening now' : 'Next class'}</p>
        <Clock3 size={16} strokeWidth={1.75} aria-hidden="true" />
      </header>
      <h2 id="next-class-title">{shown.courseCode}</h2>
      <p className="next-class-name">{shown.courseName}</p>
      <p className="next-class-meta">{TYPE_LABELS[shown.type] ?? shown.type} · Room {shown.room}</p>
      <p className="next-class-when" aria-live="polite">
        {current
          ? <>Ends at <strong>{current.endTime}</strong> · {formatCountdown(toMinutes(current.endTime) - minutesNow(now))} left</>
          : next.daysAhead === 0
            ? <>Starts in <strong>{formatCountdown(next.startsInMinutes)}</strong> at {next.session.startTime}</>
            : <>{next.daysAhead === 1 ? 'Tomorrow' : next.day} at <strong>{next.session.startTime}</strong></>}
      </p>
      {!current && !todayHasClasses && <p className="next-class-free"><Moon size={14} strokeWidth={1.75} aria-hidden="true" /> No classes today. Free orbit.</p>}
      <button type="button" className="text-button" onClick={onOpenSchedule}>Open full schedule <ArrowUpRight size={14} aria-hidden="true" /></button>
    </section>
  );
}

// The "now" line over today's column of the dashboard calendar (same scale as WeeklyCalendar).
function NowLine({ days, now }) {
  const index = days.findIndex((day) => day.day === todayName(now));
  const sessions = days.flatMap((day) => day.sessions);
  if (index === -1 || !sessions.length) return null;
  const rangeStart = Math.floor(Math.min(...sessions.map((s) => toMinutes(s.startTime))) / 60) * 60;
  const rangeEnd = Math.ceil(Math.max(...sessions.map((s) => toMinutes(s.endTime))) / 60) * 60;
  const minute = minutesNow(now);
  if (minute < rangeStart || minute > rangeEnd) return null;
  return (
    <div className="now-layer" style={{ '--week-days': days.length }} aria-hidden="true">
      <span className="now-line" style={{ gridColumn: index + 2, '--at': minute - rangeStart }} />
    </div>
  );
}

function WorkspaceDashboard({ session, profile, notifications, dashboardError, onMarkRead, navigation, onNavigate, onOpenSchedule, studentId, setStudentId, candidates, onLoadCandidates, candidateBusy }) {
  const { user, token } = session;
  const isStudent = ['normal_student', 'advising_student'].includes(user.role);
  const [schedule, setSchedule] = useState(null);
  const [scheduleMessage, setScheduleMessage] = useState('');
  const [scheduleLoading, setScheduleLoading] = useState(isStudent);
  const [showAllNotifications, setShowAllNotifications] = useState(false);
  const now = useMinuteClock();
  const weekRef = useSpotlight();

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
  const hasWeek = schedule?.courses?.length > 0;
  const creditHours = schedule?.courses?.reduce((total, course) => total + (course.creditHours || 0), 0) ?? null;
  const classCount = schedule?.days?.reduce((total, day) => total + day.sessions.length, 0) ?? null;
  const teachingDays = schedule?.days?.filter((day) => day.day !== 'Friday').length || 6;
  const daysOff = schedule ? schedule.daysOff?.length ?? 0 : null;
  const termLabel = schedule?.term ? `${schedule.term.season} ${schedule.term.academicYear}` : null;

  return (
    <div className="workspace-dashboard">
      <section className="workspace-hero" aria-labelledby="workspace-welcome">
        <div className="workspace-hero-copy">
          <p className="eyebrow">{roleLabel}</p>
          <h1 id="workspace-welcome"><span className="hero-greeting">{greeting(now)},</span> <span className="nb-gradient-text">{name.split(' ')[0]}.</span></h1>
          <p>Keep your academic week and university tasks in view.</p>
          <div className="hero-chips">
            {profile?.studentId && <span className="nb-pill">Student ID {profile.studentId}</span>}
            {termLabel && <span className="nb-pill is-info">{termLabel}</span>}
            {!isStudent && <span className="nb-pill is-violet">{(profile?.role || user.role).replaceAll('_', ' ')}</span>}
          </div>
        </div>
        <CampusViewport />
      </section>

      <StaggerList as="div" className="stat-row">
        {isStudent ? <>
          <StatTile icon={Sparkles} label="Credit hours" value={creditHours} note={schedule ? 'This term' : 'No schedule yet'} />
          <StatTile icon={BookOpen} label="Courses" value={schedule?.courses?.length ?? null} note={schedule ? 'Registered' : 'No schedule yet'} />
          <StatTile icon={CalendarDays} label="Classes per week" value={classCount} note="Lectures, tutorials and labs" />
          <StatTile icon={Moon} label="Days off" value={daysOff} ring={daysOff === null ? undefined : daysOff / teachingDays} note={`Out of ${teachingDays} days`} />
        </> : <>
          <StatTile icon={BellRing} label="Unread updates" value={unreadCount} note={`${notifications.length} in your inbox`} />
          <StatTile icon={Wrench} label="Workspace tools" value={navigation.length - 1} note="In the sidebar" />
          <StatTile icon={CalendarRange} label={now.toLocaleDateString('en-GB', { weekday: 'long' })} value={now.getDate()} note={now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} />
        </>}
      </StaggerList>

      <div className="workspace-columns">
        <section className="week-overview nb-spotlight" ref={weekRef} aria-labelledby="week-title">
          <header className="dashboard-panel-heading">
            <div><p className="eyebrow">Your timetable</p><h2 id="week-title">Weekly schedule</h2></div>
            <button type="button" className="text-button" onClick={onOpenSchedule}>Open full schedule <ArrowUpRight size={14} aria-hidden="true" /></button>
          </header>
          {scheduleLoading && <div className="dashboard-loading"><span className="dashboard-orbit" aria-hidden="true" />Loading your week…</div>}
          {!scheduleLoading && hasWeek && (
            <div className="dashboard-calendar">
              <div className="dashboard-calendar-inner">
                <WeeklyCalendar days={schedule.days} />
                <NowLine days={schedule.days} now={now} />
              </div>
            </div>
          )}
          {!scheduleLoading && schedule && !hasWeek && <div className="dashboard-empty"><Orbit size={22} strokeWidth={1.5} aria-hidden="true" /><strong>Your week is clear for now.</strong><p>No courses have been added to this schedule yet.</p></div>}
          {isStudent && !scheduleLoading && !schedule && <div className="dashboard-empty"><Orbit size={22} strokeWidth={1.5} aria-hidden="true" /><strong>{scheduleMessage || 'Your schedule is not available yet.'}</strong><p>When a schedule is ready, your classes will appear here.</p></div>}
          {!isStudent && <div className="dashboard-empty staff-schedule-empty"><Search size={22} strokeWidth={1.5} aria-hidden="true" /><strong>Student schedule tools</strong><p>Look up a student to review their weekly classes and schedule status.</p><button type="button" className="primary-button" onClick={onOpenSchedule}>Open student schedule</button></div>}
          {schedule?.term && <p className="dashboard-term-note">{schedule.term.season} {schedule.term.academicYear} · {schedule.status?.replaceAll('_', ' ')}</p>}
        </section>

        <aside className="dashboard-rail" aria-label="Workspace overview">
          {hasWeek && <NextClassCard days={schedule.days} now={now} onOpenSchedule={onOpenSchedule} />}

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
            {quickLinks.length ? <div className="quick-action-list">{quickLinks.map((item) => {
              const Icon = QUICK_ICONS[item.id] ?? Compass;
              return (
                <button type="button" key={item.id} onClick={() => onNavigate(item.id)}>
                  <span className="quick-action-icon"><Icon size={17} strokeWidth={1.75} aria-hidden="true" /></span>
                  <strong>{item.label}</strong>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </button>
              );
            })}</div> : <p className="empty-state">Your main workspace is ready.</p>}
          </section>

          <section className="dashboard-notifications">
            <header><div><p className="eyebrow">Inbox</p><h2>Notifications <span className={unreadCount ? 'has-unread' : ''}>{unreadCount}</span></h2></div>
              {notifications.length > 3 && <button type="button" className="text-button" aria-expanded={showAllNotifications} aria-controls="dashboard-notification-list" onClick={() => setShowAllNotifications(value => !value)}>{showAllNotifications ? 'Show recent' : `View all ${notifications.length}`}</button>}
            </header>
            {dashboardError && <p className="notice error" role="alert">{dashboardError}</p>}
            {notifications.length ? <ul id="dashboard-notification-list">{(showAllNotifications ? notifications : notifications.slice(0, 3)).map((item) => <li key={item._id} className={item.isRead ? 'is-read' : 'is-unread'}>
              <span className="notification-dot" aria-hidden="true" />
              <div><strong>{item.title}</strong><p>{item.message}</p>
                {!item.isRead && <button type="button" aria-label={`Mark ${item.title} as read`} onClick={() => onMarkRead(item._id)}><CheckCheck size={13} aria-hidden="true" /> Mark read</button>}
              </div>
            </li>)}</ul> : <p className="dashboard-notification-empty"><Inbox size={16} strokeWidth={1.75} aria-hidden="true" /> No new updates. You’re all caught up.</p>}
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
  );
}

export default WorkspaceDashboard;
