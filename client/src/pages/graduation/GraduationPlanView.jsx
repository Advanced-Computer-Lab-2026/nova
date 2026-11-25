import React from 'react';
import { Pill, formatDateTime } from '../pageKit.jsx';
import { PLAN_STATUS } from './planFormat.js';
import './graduation.css';
// The waypoint roadmap styles (shared with the student's accepted plan).
import './myGraduationPlan.css';

// Read-only view of one graduation plan: student, Advisor, status and the courses of each term.
// `actions` adds buttons for the viewer (for example edit, delete or submit).
export default function GraduationPlanView({ plan, onBack, backLabel = '← Back', actions, notice }) {
  const status = PLAN_STATUS[plan.status] ?? { label: plan.status, tone: 'muted' };
  const totalHours = plan.terms.reduce((total, term) => total + term.creditHours, 0);
  const lastDecision = plan.decisions?.at(-1);

  return (
    <section className="kit-card plan-view" aria-labelledby="plan-view-title">
      {onBack && <button type="button" className="kit-back" onClick={onBack}>{backLabel}</button>}
      <div className="kit-card-heading" style={{ marginTop: onBack ? 16 : 0 }}>
        <div>
          <p className="eyebrow">Graduation plan</p>
          <h2 id="plan-view-title">{plan.student.fullName ?? 'Student'} {plan.student.studentId && <span style={{ color: 'var(--nova-muted)', fontWeight: 600 }}>· {plan.student.studentId}</span>}</h2>
        </div>
        <Pill tone={status.tone}>{status.label}</Pill>
      </div>
      {notice}
      <dl className="kit-details" style={{ marginBottom: 20 }}>
        <div><dt>Advisor</dt><dd>{plan.advisor.fullName ?? '—'}<br /><small style={{ color: 'var(--nova-muted)', fontWeight: 450 }}>{plan.advisor.email}</small></dd></div>
        <div><dt>Major</dt><dd>{plan.student.major ?? '—'}</dd></div>
        <div><dt>Terms · credit hours</dt><dd>{plan.terms.length} terms · {totalHours} h</dd></div>
        <div><dt>Limit per term</dt><dd>{plan.creditHourLimit ? `${plan.creditHourLimit} h` : '—'}</dd></div>
        {plan.exitExamCourse && <div><dt>Exit exam</dt><dd>{plan.exitExamCourse.code} (approved exit exam, no term)</dd></div>}
        <div><dt>{plan.submittedAt ? 'Submitted' : 'Last saved'}</dt><dd>{formatDateTime(plan.submittedAt ?? plan.updatedAt)}</dd></div>
      </dl>
      {lastDecision && (
        <div className={`notice ${lastDecision.decision === 'accepted' ? 'success' : 'error'}`} role="status">
          <strong>Coordinator {lastDecision.decision}</strong> on {formatDateTime(lastDecision.decidedAt)}{lastDecision.note ? `: ${lastDecision.note}` : '.'}
        </div>
      )}
      {plan.terms.length === 0 ? (
        <p className="empty-state">No courses have been placed yet.</p>
      ) : (
        // Read-only roadmap: every term a waypoint, joined by a thin aurora line.
        <ol className="gp-roadmap" aria-label="Terms of the graduation plan">
          {plan.terms.map((term) => (
            <li key={`${term.academicYear}-${term.season}`} className="gp-waypoint">
              <span className="gp-waypoint-dot" aria-hidden="true" />
              <article className="gp-waypoint-card">
                <header><h3>{term.label}</h3><span className="gp-waypoint-hours">{term.creditHours} h</span></header>
                <ul>
                  {term.courses.map((course) => (
                    <li key={course.courseId}><span><strong>{course.code}</strong><small>{course.name}</small></span><span className="gp-waypoint-hours">{course.creditHours} h</span></li>
                  ))}
                </ul>
              </article>
            </li>
          ))}
        </ol>
      )}
      {actions && <div className="kit-actions">{actions}</div>}
    </section>
  );
}
