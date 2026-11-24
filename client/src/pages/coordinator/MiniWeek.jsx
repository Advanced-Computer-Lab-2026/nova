import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

// A small read-only week (Saturday to Thursday, 08:00 to 18:00) that shows picked sessions in place,
// so a coordinator sees the shape of a group's week while building it. Clashing sessions turn rose.
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const START = 8 * 60;
const END = 18 * 60;
const toMinutes = (time) => {
  const [hours, minutes] = String(time).split(':').map(Number);
  return hours * 60 + (minutes || 0);
};

// sessions: [{ key, day, startTime, endTime, type, code, clash }]
export default function MiniWeek({ sessions, label = 'Week preview', emptyText }) {
  const reduce = useReducedMotion();
  return (
    <figure className="mini-week" aria-label={label}>
      <div className="mini-week-days" aria-hidden="true">
        {DAYS.map((day) => <span key={day}>{day.slice(0, 3)}</span>)}
      </div>
      <div className="mini-week-grid">
        {DAYS.map((day) => (
          <div className="mini-week-col" key={day}>
            <AnimatePresence initial={false}>
              {sessions.filter((session) => session.day === day).map((session) => {
                const top = ((toMinutes(session.startTime) - START) / (END - START)) * 100;
                const height = ((toMinutes(session.endTime) - toMinutes(session.startTime)) / (END - START)) * 100;
                return (
                  <motion.span
                    key={session.key}
                    className={`mini-week-block is-${session.type}${session.clash ? ' is-clash' : ''}`}
                    style={{ top: `${top}%`, height: `${height}%` }}
                    title={`${session.code} ${session.type}, ${session.day} ${session.startTime} to ${session.endTime}${session.clash ? ' (clash)' : ''}`}
                    initial={reduce ? false : { opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                  >
                    {session.code}
                  </motion.span>
                );
              })}
            </AnimatePresence>
          </div>
        ))}
        {!sessions.length && emptyText && <p className="mini-week-empty">{emptyText}</p>}
      </div>
      <figcaption className="mini-week-legend">
        <span className="is-lecture">Lecture</span><span className="is-tutorial">Tutorial</span><span className="is-lab">Lab</span>
        {sessions.some((session) => session.clash) && <span className="is-clash">Clash</span>}
      </figcaption>
    </figure>
  );
}
