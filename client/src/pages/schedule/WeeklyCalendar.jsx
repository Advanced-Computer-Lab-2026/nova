import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { BookOpen, CalendarDays, Clock3, DoorOpen, FlaskConical, Presentation, Users, X } from 'lucide-react';

const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const TYPE_ICONS = { lecture: Presentation, tutorial: Users, lab: FlaskConical };
const WEEK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function toMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function formatHour(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:00`;
}

// Sessions that overlap in time (possible in a draft) are placed side by side.
function assignLanes(sessions) {
  const laneEnds = [];
  const placed = sessions.map((session) => {
    const start = toMinutes(session.startTime);
    let lane = laneEnds.findIndex((end) => end <= start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = toMinutes(session.endTime);
    return { ...session, lane };
  });
  return placed.map((session) => ({ ...session, lanes: laneEnds.length }));
}

// Re-renders every minute so the "now" line moves.
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

// The details of one class, in a drawer that slides in from the right.
function SessionDrawer({ session, days, onClose }) {
  const reduce = useReducedMotion();
  const closeRef = useRef(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const Icon = TYPE_ICONS[session.type] ?? BookOpen;
  const sameCourse = days.flatMap((day) => day.sessions).filter((item) => item.courseCode === session.courseCode && item.slotId !== session.slotId);
  return (
    <>
      <motion.button type="button" className="session-drawer-scrim" aria-label="Close class details" onClick={onClose}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.aside className={`session-drawer is-${session.type}`} role="dialog" aria-modal="true" aria-labelledby="session-drawer-title"
        initial={reduce ? false : { x: '100%' }} animate={{ x: 0 }} exit={reduce ? undefined : { x: '100%' }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}>
        <button type="button" className="session-drawer-close" ref={closeRef} onClick={onClose} aria-label="Close"><X size={18} aria-hidden="true" /></button>
        <span className="session-drawer-type"><Icon size={16} strokeWidth={1.75} aria-hidden="true" />{TYPE_LABELS[session.type] || session.type} {session.groupNumber}</span>
        <h3 id="session-drawer-title">{session.courseCode}</h3>
        <p className="session-drawer-name">{session.courseName}</p>
        <dl className="session-drawer-facts">
          <div><dt><CalendarDays size={15} aria-hidden="true" /> Day</dt><dd>{session.day}</dd></div>
          <div><dt><Clock3 size={15} aria-hidden="true" /> Time</dt><dd>{session.startTime} to {session.endTime}</dd></div>
          <div><dt><DoorOpen size={15} aria-hidden="true" /> Room</dt><dd>{session.room}</dd></div>
          <div><dt><Users size={15} aria-hidden="true" /> Group</dt><dd>{session.groupNumber}</dd></div>
        </dl>
        {sameCourse.length > 0 && <>
          <h4>Other {session.courseCode} classes this week</h4>
          <ul className="session-drawer-others">{sameCourse.map((item) => (
            <li key={item.slotId} className={`is-${item.type}`}><strong>{TYPE_LABELS[item.type] || item.type} {item.groupNumber}</strong><span>{item.day}, {item.startTime} to {item.endTime}</span><span>Room {item.room}</span></li>
          ))}</ul>
        </>}
      </motion.aside>
    </>
  );
}

// Req 31: the weekly calendar. Each day is a column, classes are placed by their
// start and end times, and days without classes are marked as days off.
// Today is highlighted with a "now" line; selecting a class opens its details.
function WeeklyCalendar({ days }) {
  const now = useNow();
  const [selected, setSelected] = useState(null);
  const sessions = days.flatMap((day) => day.sessions);
  const earliest = sessions.length ? Math.min(...sessions.map((s) => toMinutes(s.startTime))) : 8 * 60;
  const latest = sessions.length ? Math.max(...sessions.map((s) => toMinutes(s.endTime))) : 17 * 60;
  const rangeStart = Math.floor(earliest / 60) * 60;
  const rangeEnd = Math.ceil(latest / 60) * 60;
  const today = WEEK_DAYS[now.getDay()];
  const nowMinute = now.getHours() * 60 + now.getMinutes();
  const showNow = nowMinute >= rangeStart && nowMinute <= rangeEnd;

  const hours = [];
  for (let minute = rangeStart; minute <= rangeEnd; minute += 60) hours.push(minute);

  function open(session) { setSelected(session); }
  function onKey(event, session) {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(session); }
  }

  return (
    <>
      <div
        className="week"
        style={{
          '--week-days': days.length,
          '--week-minutes': rangeEnd - rangeStart,
          // Scale used when printing, so the whole week fits on one landscape page (req 49).
          '--print-ppm': `${Math.min(1.2, 460 / (rangeEnd - rangeStart)).toFixed(3)}px`
        }}
      >
        <div className="week-axis" aria-hidden="true">
          {hours.map((minute) => (
            <span key={minute} style={{ '--at': minute - rangeStart }}>{formatHour(minute)}</span>
          ))}
        </div>

        {days.map((day) => (
          <section className={`week-day${day.isDayOff ? ' is-off' : ''}${day.day === today ? ' is-today' : ''}`} key={day.day}>
            <h3 className="week-day-name">{day.day}{day.day === today && <span className="week-today-dot" aria-label="(today)" />}</h3>
            <div className="week-day-body">
              {day.day === today && showNow && <span className="week-now" style={{ '--at': nowMinute - rangeStart }} aria-hidden="true" />}
              {day.isDayOff ? (
                <p className="week-off">Day off</p>
              ) : (
                assignLanes(day.sessions).map((session) => (
                  <article
                    className={`week-session is-${session.type}`}
                    key={session.slotId}
                    style={{
                      '--start': toMinutes(session.startTime) - rangeStart,
                      '--length': toMinutes(session.endTime) - toMinutes(session.startTime),
                      '--lane': session.lane,
                      '--lanes': session.lanes
                    }}
                    title={`${session.courseCode} ${session.courseName}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`${session.courseCode} ${session.courseName}, ${TYPE_LABELS[session.type] || session.type} ${session.groupNumber}, ${session.day} ${session.startTime} to ${session.endTime}, room ${session.room}. Show details`}
                    onClick={() => open(session)}
                    onKeyDown={(event) => onKey(event, session)}
                  >
                    <strong className="week-session-code">{session.courseCode}</strong>
                    <span className="week-session-name">{session.courseName}</span>
                    <span className="week-session-kind">
                      {TYPE_LABELS[session.type] || session.type} {session.groupNumber}
                    </span>
                    <span className="week-session-when">
                      <time>{session.startTime}</time> to <time>{session.endTime}</time>
                    </span>
                    <span className="week-session-room">Room {session.room}</span>
                  </article>
                ))
              )}
            </div>
          </section>
        ))}
      </div>
      <AnimatePresence>
        {selected && <SessionDrawer key={selected.slotId} session={selected} days={days} onClose={() => setSelected(null)} />}
      </AnimatePresence>
    </>
  );
}

export default WeeklyCalendar;
