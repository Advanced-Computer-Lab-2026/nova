import React from 'react';
import { Pill, formatDateTime } from '../pageKit.jsx';
import { PLAN_STATUS } from './planFormat.js';
import './coordinatorPlanView.css';

// The Coordinator's view of one graduation plan (reqs 110 / 113), in a compact layout: a short
// facts line, then the whole plan as ONE table (Term | Code | Course | Hours) with a total.
// Same information as Ahmed's GraduationPlanView, which his Advisor pages keep using.
// `actions` holds the decision form (req 113) while the plan is submitted.
export default function CoordinatorPlanView({ plan, onBack, backLabel = '← Back', actions }) {
  const status = PLAN_STATUS[plan.status] ?? { label: plan.status, tone: 'muted' };
  const totalHours = plan.terms.reduce((total, term) => total + term.creditHours, 0);
  const lastDecision = plan.decisions?.at(-1);
  const termCount = plan.terms.length;

  return (
    <section className="kit-card cpv" aria-labelledby="cpv-title">
      {onBack && <button type="button" className="kit-back" onClick={onBack}>{backLabel}</button>}

      <div className="cpv-heading">
        <div>
          <p className="eyebrow">Graduation plan</p>
          <h2 id="cpv-title">
            {plan.student.fullName ?? 'Student'}
            {plan.student.studentId && <span className="cpv-id"> · {plan.student.studentId}</span>}
          </h2>
        </div>
        <Pill tone={status.tone}>{status.label}</Pill>
      </div>

      {/* Decision screen (UI guide, Area H): the plan summary on the left, the decision panel on
          the right while the plan is submitted; stacked on smaller screens. */}
      <div className={actions ? 'cpv-body has-decision' : 'cpv-body'}>
      <div className="cpv-summary">
      {/* The facts on one line (wraps on small screens). */}
      <dl className="cpv-facts">
        <div><dt>Advisor</dt><dd>{plan.advisor.fullName ?? '—'}{plan.advisor.email && <span className="cpv-muted"> ({plan.advisor.email})</span>}</dd></div>
        <div><dt>Major</dt><dd>{plan.student.major ?? '—'}</dd></div>
        <div><dt>Limit</dt><dd>{plan.creditHourLimit ? `${plan.creditHourLimit} h per term` : '—'}</dd></div>
        <div><dt>{plan.submittedAt ? 'Submitted' : 'Last saved'}</dt><dd>{formatDateTime(plan.submittedAt ?? plan.updatedAt)}</dd></div>
      </dl>

      {lastDecision && (
        <div className={`notice ${lastDecision.decision === 'accepted' ? 'success' : 'error'} cpv-notice`} role="status">
          <strong>Coordinator {lastDecision.decision}</strong> on {formatDateTime(lastDecision.decidedAt)}{lastDecision.note ? `: ${lastDecision.note}` : '.'}
        </div>
      )}

      {termCount === 0 && !plan.exitExamCourse ? (
        <p className="empty-state">No courses have been placed yet.</p>
      ) : (
        <div className="cpv-table-wrap">
          <table className="cpv-table">
            <caption className="cpv-hidden">Courses of the graduation plan by term</caption>
            <thead>
              <tr>
                <th scope="col">Term</th>
                <th scope="col">Code</th>
                <th scope="col">Course</th>
                <th scope="col" className="cpv-num">Hours</th>
              </tr>
            </thead>
            {plan.terms.map((term) => (
              // One <tbody> per term, so each term is a group with a line above it.
              <tbody key={`${term.academicYear}-${term.season}`}>
                {term.courses.map((course, index) => (
                  <tr key={course.courseId}>
                    {index === 0 && (
                      <th scope="rowgroup" rowSpan={term.courses.length} className="cpv-term">
                        {term.label}
                        <span className="cpv-term-hours">{term.creditHours} h</span>
                      </th>
                    )}
                    <td className="cpv-code" data-label="Code">{course.code}</td>
                    <td data-label="Course">{course.name}</td>
                    <td className="cpv-num" data-label="Hours">{course.creditHours} h</td>
                  </tr>
                ))}
              </tbody>
            ))}
            {plan.exitExamCourse && (
              <tbody>
                <tr className="cpv-exit">
                  <th scope="row" className="cpv-term">Exit exam<span className="cpv-term-hours">approved, no term</span></th>
                  <td className="cpv-code" data-label="Code">{plan.exitExamCourse.code}</td>
                  <td data-label="Course">{plan.exitExamCourse.name}</td>
                  <td className="cpv-num" data-label="Hours">—</td>
                </tr>
              </tbody>
            )}
            <tfoot>
              <tr>
                <th scope="row" colSpan={3}>Total · {termCount} term{termCount === 1 ? '' : 's'}</th>
                <td className="cpv-num">{totalHours} h</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      </div>

      {actions && <aside className="cpv-decision" aria-label="Decision">{actions}</aside>}
      </div>
    </section>
  );
}
