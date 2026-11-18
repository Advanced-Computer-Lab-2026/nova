import React, { useEffect, useId, useState } from 'react';
import { getMyGraduationPlan } from '../../api/graduationPlanDecisions.js';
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
          <p className="gp-my-value"><span aria-hidden="true">✓</span> Accepted</p>
          <p className="gp-my-line">
            Accepted on {formatDate(plan.acceptedAt)}{plan.advisor ? ` · planned by ${plan.advisor.fullName}` : ''}
          </p>

          <ol className="gp-my-terms">
            {plan.terms.map((term) => (
              <li className="gp-my-term" key={`${term.academicYear}-${term.season}`}>
                <p className="gp-my-term-title">
                  {term.label} <span className="gp-my-hours">· {term.creditHours} h</span>
                </p>
                <ul className="gp-my-courses">
                  {term.courses.map((course) => (
                    <li key={course.courseId}>
                      <strong className="gp-my-code">{course.code}</strong> {course.name}
                      <span className="gp-my-hours"> · {course.creditHours} h</span>
                    </li>
                  ))}
                </ul>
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
              <p className="gp-my-note-label">Coordinator&apos;s note</p>
              <p className="gp-my-note-text">{plan.note}</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
