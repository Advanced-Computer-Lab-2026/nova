import React, { useEffect, useMemo, useRef, useState } from 'react';
import { checkGraduationPlan } from '../../api/graduationPlans.js';
import { AnimatePresence, motion } from 'motion/react';
import { Check, X } from 'lucide-react';
import { Pill } from '../pageKit.jsx';
import { CountUp } from '../../theme/nebulaMotion.jsx';
import { COURSE_STATUS, assignmentsToTerms, seasonsText } from './planFormat.js';
import './graduation.css';

const CHECK_DELAY_MS = 350;

// How many remaining courses already have a term, as a ring.
function ProgressRing({ done, total }) {
  const ratio = total ? done / total : 1;
  const radius = 22;
  const length = 2 * Math.PI * radius;
  return (
    <span className="plan-ring" role="img" aria-label={`${done} of ${total} courses assigned`}>
      <svg viewBox="0 0 56 56" aria-hidden="true">
        <defs>
          <linearGradient id="plan-ring-gradient" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--nb-aurora)" /><stop offset="100%" stopColor="var(--nb-pink)" />
          </linearGradient>
        </defs>
        <circle className="plan-ring-track" cx="28" cy="28" r={radius} />
        <circle className="plan-ring-value" cx="28" cy="28" r={radius} strokeDasharray={length} strokeDashoffset={length * (1 - ratio)} />
      </svg>
      <span className="plan-ring-text" aria-hidden="true"><CountUp value={done} /><small>/{total}</small></span>
    </span>
  );
}

// The rules the server checks, each ticked when no issue of that kind is left.
const RULES = [
  { codes: ['unassigned'], label: 'Every remaining course has a term' },
  { codes: ['season'], label: 'Each course is in a season it is offered' },
  { codes: ['prerequisite'], label: 'Prerequisites come in an earlier term' },
  { codes: ['credit_limit'], label: 'No term goes over the credit-hour limit' }
];
const RULE_CODES = RULES.flatMap((rule) => rule.codes);

// The planning board (req 103, reused by reqs 104 and 106). The Advisor places every remaining
// course in one of the next Winter, Spring or Summer terms. A term can only be chosen when the
// course is offered in that season. The server checks the rules (seasons, prerequisite order,
// credit-hour limit, completeness) as the plan changes and the issues are listed beside the board.
// `renderActions({ terms, check, checking })` draws the buttons (create, save draft, ...).
export default function GraduationPlanner({ session, planning, initialAssignments = {}, renderActions, readOnlyNote }) {
  const [assignments, setAssignments] = useState(initialAssignments);
  const [check, setCheck] = useState(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');
  const requestRef = useRef(null);

  const { remaining, upcomingTerms, creditHourLimit, exitExamCourse, student } = planning;
  const limit = creditHourLimit.hours; // null when no allowance applies (semesters 1-2)
  const terms = useMemo(() => assignmentsToTerms(assignments, upcomingTerms), [assignments, upcomingTerms]);
  const courseById = useMemo(() => new Map(remaining.map((course) => [course.courseId, course])), [remaining]);

  // Debounced server check; an older response never replaces a newer one.
  useEffect(() => {
    const timer = setTimeout(async () => {
      requestRef.current?.abort();
      const controller = new AbortController();
      requestRef.current = controller;
      setChecking(true);
      setCheckError('');
      try {
        const result = await checkGraduationPlan(session.token, student.id, terms, controller.signal);
        setCheck(result);
      } catch (error) {
        if (error.name !== 'AbortError') setCheckError(error.message);
      } finally {
        if (requestRef.current === controller) setChecking(false);
      }
    }, CHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [session.token, student.id, terms]);

  useEffect(() => () => requestRef.current?.abort(), []);

  const issuesByCourse = useMemo(() => {
    const map = new Map();
    (check?.issues ?? []).forEach((issue) => {
      if (issue.courseId && issue.code !== 'unassigned') map.set(issue.courseId, [...(map.get(issue.courseId) ?? []), issue.message]);
    });
    return map;
  }, [check]);

  const placedHours = (key) => terms
    .find((term) => `${term.academicYear}|${term.season}` === key)?.courses
    .reduce((total, id) => total + (courseById.get(id)?.creditHours ?? 0), 0) ?? 0;

  const assignedCount = Object.values(assignments).filter(Boolean).length;
  const blockingIssues = (check?.issues ?? []).filter((issue) => issue.code !== 'unassigned');
  const unassigned = (check?.issues ?? []).filter((issue) => issue.code === 'unassigned');

  return (
    <div className="plan-board">
      <section className="kit-card plan-courses" aria-labelledby="remaining-title">
        <div className="kit-card-heading">
          <div>
            <p className="eyebrow">Step 1</p>
            <h2 id="remaining-title">Assign every remaining course</h2>
          </div>
          <ProgressRing done={assignedCount} total={remaining.length} />
          <p>Only terms in which a course is offered can be chosen. {limit !== null ? `Each term may hold at most ${limit} credit hours.` : 'No per-term credit-hour limit applies to this student.'}</p>
        </div>
        {readOnlyNote}
        {remaining.length === 0 ? (
          <p className="empty-state">This student has no remaining courses.</p>
        ) : (
          <div className="kit-table-wrap">
            <table className="kit-table plan-course-table">
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col" className="is-num">Credits</th>
                  <th scope="col">Offered in</th>
                  <th scope="col">Prerequisites</th>
                  <th scope="col">Term</th>
                </tr>
              </thead>
              <tbody>
                {remaining.map((course) => {
                  const status = COURSE_STATUS[course.status] ?? COURSE_STATUS.not_taken;
                  const issues = issuesByCourse.get(course.courseId);
                  const isExitExam = exitExamCourse?.courseId === course.courseId;
                  return (
                    <tr key={course.courseId} className={issues ? 'has-issue' : undefined}>
                      <td>
                        <strong>{course.code}</strong> {course.status !== 'not_taken' && <Pill tone={status.tone}>{status.label}</Pill>}
                        <small>{course.name}</small>
                        {isExitExam && <small className="plan-note">Approved exit exam, may be left without a term.</small>}
                        {issues && issues.map((message) => <small key={message} className="kit-field-error">{message}</small>)}
                      </td>
                      <td className="is-num">{course.creditHours}</td>
                      <td>{seasonsText(course.offeringSeasons)}</td>
                      <td>
                        {course.prerequisites.length === 0 ? <span className="plan-none">None</span> : course.prerequisites.map((prerequisite) => (
                          <small key={prerequisite.courseId} className="plan-prerequisite">
                            {prerequisite.code}{' '}
                            <span>{prerequisite.status === 'completed' ? 'completed' : prerequisite.status === 'current' ? 'in progress' : prerequisite.status === 'remaining' ? 'remaining, plan it earlier' : ''}</span>
                          </small>
                        ))}
                      </td>
                      <td>
                        <label className="visually-hidden" htmlFor={`term-${course.courseId}`}>Term for {course.code}</label>
                        <select
                          id={`term-${course.courseId}`}
                          className="plan-term-select"
                          value={assignments[course.courseId] ?? ''}
                          disabled={Boolean(readOnlyNote)}
                          onChange={(event) => setAssignments((current) => ({ ...current, [course.courseId]: event.target.value }))}
                        >
                          <option value="">{isExitExam ? 'Exit exam (no term)' : 'Not assigned'}</option>
                          {upcomingTerms.map((term) => {
                            const offered = course.offeringSeasons.includes(term.season);
                            return (
                              <option key={term.key} value={term.key} disabled={!offered}>
                                {term.label}{offered ? '' : ' (not offered)'}
                              </option>
                            );
                          })}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <aside className="plan-side">
        <section className="kit-card" aria-labelledby="terms-summary-title">
          <div className="kit-card-heading">
            <div>
              <p className="eyebrow">Step 2</p>
              <h2 id="terms-summary-title">Check each term</h2>
            </div>
          </div>
          <ol className="plan-term-list">
            {upcomingTerms.map((term) => {
              const hours = placedHours(term.key);
              const over = limit !== null && hours > limit;
              const courses = (terms.find((item) => `${item.academicYear}|${item.season}` === term.key)?.courses ?? []).map((id) => courseById.get(id)).filter(Boolean);
              return (
                <li key={term.key} className={over ? 'is-over' : undefined}>
                  <div className="plan-term-head">
                    <strong>{term.label}</strong>
                    <span className={`plan-hours ${over ? 'is-over' : ''}`}>{limit !== null ? `${hours} / ${limit} h` : `${hours} h`}{over ? ', over limit' : ''}</span>
                  </div>
                  <div className="plan-meter" aria-hidden="true"><span style={{ width: `${limit ? Math.min(100, (hours / limit) * 100) : (hours ? 100 : 0)}%` }} /></div>
                  <div className="plan-term-chips">
                    <AnimatePresence initial={false}>
                      {courses.map((course) => (
                        <motion.span key={course.courseId} className="plan-chip" layout
                          initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 26 }}>
                          {course.code}
                        </motion.span>
                      ))}
                    </AnimatePresence>
                    {!courses.length && <span className="plan-none">No courses</span>}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="kit-card" aria-labelledby="checks-title" aria-live="polite">
          <div className="kit-card-heading">
            <div>
              <p className="eyebrow">Step 3</p>
              <h2 id="checks-title">Rule check</h2>
            </div>
            {checking && <span className="kit-inline-progress"><span className="kit-spinner" aria-hidden="true" />Checking…</span>}
          </div>
          {checkError && <div className="notice error" role="alert">The plan could not be checked: {checkError}</div>}
          {check && (
            <>
              <ul className="plan-rules">
                {RULES.map((rule) => {
                  const found = rule.codes.includes('unassigned') ? unassigned : blockingIssues.filter((issue) => rule.codes.includes(issue.code));
                  const ok = found.length === 0;
                  const label = rule.codes.includes('credit_limit') && limit === null ? 'No credit-hour limit applies to this student' : rule.label;
                  return (
                    <li key={rule.label} className={ok ? 'is-ok' : 'is-failing'}>
                      <span className="plan-rule-icon" aria-hidden="true">{ok ? <Check size={13} strokeWidth={3} /> : <X size={13} strokeWidth={3} />}</span>
                      <span>
                        {label}<span className="visually-hidden">{ok ? ': passes' : ': fails'}</span>
                        {!ok && rule.codes.includes('unassigned') && <small>{unassigned.length} course{unassigned.length === 1 ? ' is' : 's are'} not assigned to a term yet.</small>}
                        {!ok && !rule.codes.includes('unassigned') && found.map((issue, index) => <small key={`${issue.code}-${index}`}>{issue.message}</small>)}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {blockingIssues.filter((issue) => !RULE_CODES.includes(issue.code)).length > 0 && (
                <ul className="kit-issues">
                  {blockingIssues.filter((issue) => !RULE_CODES.includes(issue.code)).map((issue, index) => <li key={`${issue.code}-${index}`}>{issue.message}</li>)}
                </ul>
              )}
              {blockingIssues.length === 0 && unassigned.length === 0 && (
                <p className="plan-all-ok" role="status">All rules pass{check.usesExitExam ? `; ${exitExamCourse.code} is covered by the approved exit exam` : ''}.</p>
              )}
            </>
          )}
          {renderActions?.({ terms, check: checking ? null : check, checking })}
        </section>
      </aside>
    </div>
  );
}
