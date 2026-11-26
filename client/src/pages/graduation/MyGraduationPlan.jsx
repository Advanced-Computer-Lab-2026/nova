import React, { useEffect, useId, useState } from 'react';
import { getMyGraduationPlan } from '../../api/graduationPlanDecisions.js';
import { ResponseQuote, StatusPill } from '../exitExams/ExitExamDecision.jsx';
import './myGraduationPlan.css';

// Req 114: the advising student's ACCEPTED graduation plan, in "My academic history" next to the
// exit-exam box. A plan is visible to the student only after the Coordinator accepted it.

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const formatDate = (value) => (value ? dateFormat.format(new Date(value)) : '—');

export default function MyGraduationPlan({ token }) {
  const ids = useId();
  const [plan, setPlan] = useState(undefined); // undefined = loading, null = none
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setPlan(undefined);
    setError('');
    getMyGraduationPlan(token)
      .then((result) => { if (!cancelled) setPlan(result.plan ?? null); })
      .catch((loadError) => { if (!cancelled) { setError(loadError.message); setPlan(null); } });
    return () => { cancelled = true; };
  }, [token, attempt]);

  if (error) {
    return (
      <div className="notice error gp-my-error" role="alert">
        <span>Your graduation plan could not be loaded: {error}</span>
        <button type="button" className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
      </div>
    );
  }

  return (
    <section className="gp-my" aria-labelledby={`${ids}-title`} aria-busy={plan === undefined}>
      <h3 className="gp-my-label" id={`${ids}-title`}>Graduation plan</h3>

      {plan === undefined && (
        <>
          <p className="gp-my-hidden" role="status">Loading your graduation plan…</p>
          <span className="gp-my-skeleton is-value" aria-hidden="true" />
          <span className="gp-my-skeleton is-line" aria-hidden="true" />
        </>
      )}

      {plan === null && (
        <>
          <p className="gp-my-value">Not available yet</p>
          <p className="gp-my-line">Your graduation plan appears here after the Coordinator accepts it.</p>
        </>
      )}

      {plan && (
        <>
          <div className="gp-my-head">
            <p className="gp-my-value"><StatusPill status="approved" label="Accepted" large /></p>
            <p className="gp-my-line">
              Accepted on {formatDate(plan.acceptedAt)}{plan.advisor ? ` · planned by ${plan.advisor.fullName}` : ''}
            </p>
          </div>

          {/* Read-only roadmap: every term a waypoint, joined by a thin aurora line. */}
          <ol className="gp-roadmap" aria-label="Terms of your graduation plan">
            {plan.terms.map((term) => (
              <li className="gp-waypoint" key={`${term.academicYear}-${term.season}`}>
                <span className="gp-waypoint-dot" aria-hidden="true" />
                <article className="gp-waypoint-card">
                  <header><h4>{term.label}</h4><span className="gp-waypoint-hours">{term.creditHours} h</span></header>
                  <ul>
                    {term.courses.map((course) => (
                      <li key={course.courseId}>
                        <span><strong>{course.code}</strong><small>{course.name}</small></span>
                        <span className="gp-waypoint-hours">{course.creditHours} h</span>
                      </li>
                    ))}
                  </ul>
                </article>
              </li>
            ))}
          </ol>

          {plan.exitExamCourse && (
            <p className="gp-my-exit">
              <strong className="gp-my-code">{plan.exitExamCourse.code}</strong> {plan.exitExamCourse.name} is represented by
              an exit exam instead of being placed in a term.
            </p>
          )}

          {plan.note && (
            <div className="gp-my-note">
              <ResponseQuote
                note={<span className="gp-my-note-text">{plan.note}</span>}
                label={<span className="gp-my-note-label">Coordinator&apos;s note</span>}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}
