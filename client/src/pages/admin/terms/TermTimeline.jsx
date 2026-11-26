import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { formatDay } from '../../pageKit.jsx';
import { termLabel, termTiming } from './termRules.js';
import './terms.css';

// Terms at a glance (reqs 16, 17): every term on one shared time line, oldest at the top.
// The thin bar is the whole term, the bright bar is teaching, the gold mark is the advising
// deadline and the pink mark the whole-schedule-swap deadline. A line marks today.
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short' });
const day = (value) => new Date(value).getTime();

export default function TermTimeline({ terms, selectedId, onSelect }) {
  const reduce = useReducedMotion();
  const ordered = useMemo(() => [...terms].sort((a, b) => day(a.startDate) - day(b.startDate)), [terms]);
  if (!ordered.length) return null;

  const from = Math.min(...ordered.map((term) => day(term.startDate)));
  const to = Math.max(...ordered.map((term) => day(term.endDate)));
  const span = Math.max(1, to - from);
  const at = (value) => `${((day(value) - from) / span) * 100}%`;
  const frac = (value) => (day(value) - from) / span;
  const width = (start, end) => `${Math.max(0.5, ((day(end) - day(start)) / span) * 100)}%`;

  // One tick at the start of every month in the range.
  const months = [];
  const cursor = new Date(from);
  cursor.setDate(1);
  cursor.setMonth(cursor.getMonth() + 1);
  while (cursor.getTime() <= to) {
    months.push(new Date(cursor));
    cursor.setMonth(cursor.getMonth() + 1);
  }
  const now = Date.now();
  const showToday = now >= from && now <= to;

  return (
    <figure className="term-timeline" aria-label="Academic terms on a time line">
      <div className="term-timeline-axis" aria-hidden="true">
        {months.map((month) => (
          <span key={month.toISOString()} style={{ '--at': frac(month) }}>
            {MONTH.format(month)}{month.getMonth() === 0 ? ` ${month.getFullYear()}` : ''}
          </span>
        ))}
      </div>
      <div className="term-timeline-lanes">
        {showToday && <span className="term-timeline-today" style={{ '--at': frac(now) }}><b>Today</b></span>}
        {ordered.map((term, index) => {
          const timing = termTiming(term);
          return (
            <button
              key={term._id}
              type="button"
              className={`term-lane is-${timing.label.toLowerCase()}${selectedId === term._id ? ' is-selected' : ''}`}
              onClick={() => onSelect(term)}
              aria-label={`${termLabel(term)}, ${timing.label}. ${formatDay(term.startDate)} to ${formatDay(term.endDate)}. Edit this term.`}
            >
              <span className="term-lane-name">{termLabel(term)}</span>
              <span className="term-lane-track">
                <motion.span
                  className="term-lane-term"
                  style={{ left: at(term.startDate), width: width(term.startDate, term.endDate), originX: 0 }}
                  initial={reduce ? false : { scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.7, delay: index * 0.08, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.span
                  className="term-lane-teaching"
                  style={{ left: at(term.teachingStartDate), width: width(term.teachingStartDate, term.teachingEndDate), originX: 0 }}
                  initial={reduce ? false : { scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.7, delay: 0.15 + index * 0.08, ease: [0.22, 1, 0.36, 1] }}
                />
                <span className="term-mark is-advising" style={{ left: at(term.advisingDeadline) }} title={`Advising deadline ${formatDay(term.advisingDeadline)}`} />
                <span className="term-mark is-swap" style={{ left: at(term.wholeScheduleSwapDeadline) }} title={`Whole-schedule-swap deadline ${formatDay(term.wholeScheduleSwapDeadline)}`} />
              </span>
            </button>
          );
        })}
      </div>
      <figcaption className="term-timeline-legend">
        <span className="is-term">Term</span>
        <span className="is-teaching">Teaching</span>
        <span className="is-advising">Advising deadline</span>
        <span className="is-swap">Swap deadline</span>
      </figcaption>
    </figure>
  );
}
