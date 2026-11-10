import React, { useEffect, useState } from 'react';
import { getAdvisingOverview } from '../../api/advisingOverview.js';
import './advisingOverview.css';

const EMPTY = '—';

const MISSING_STATUS = {
  failed: { label: 'Failed', className: 'overview-tag is-failed' },
  unattended: { label: 'Not attended', className: 'overview-tag is-unattended' },
  in_progress: { label: 'In progress', className: 'overview-tag is-in-progress' },
  not_taken: { label: 'Not taken yet', className: 'overview-tag is-not-taken' }
};

function AllowanceCard({ allowance, probation }) {
  return (
    <article className="overview-card">
      <h5>Credit-hour allowance</h5>
      {allowance.allowedHours === null ? (
        <p className="overview-value is-muted">{allowance.note}</p>
      ) : (
        <>
          <p className="overview-value">{allowance.allowedHours} <span>credit hours</span></p>
          <p className="overview-detail">
            Standard for semester {allowance.semester}: {allowance.standardHours} hours.
            {allowance.reducedForProbation && ' On probation: 25% fewer hours (rounded up).'}
          </p>
        </>
      )}
      <p className="overview-detail">
        {probation.onProbation === null
          ? 'GPA not recorded, so probation cannot be calculated.'
          : `GPA ${probation.gpa}: ${probation.onProbation ? 'on probation' : 'not on probation'} (probation is ${probation.threshold.toFixed(2)} or above).`}
      </p>
      <p className="overview-detail">
        {allowance.canReceiveIncrease ? 'May receive extra hours if approved.' : 'Cannot receive an increase (probation).'}
      </p>
    </article>
  );
}

function ReasonsCard({ reasons }) {
  return (
    <article className="overview-card">
      <h5>Advising reason</h5>
      {reasons.length ? (
        <ul className="overview-reasons">
          {reasons.map((reason) => (
            <li key={reason.code}>
              <strong>{reason.label}</strong>
              <span className={reason.source === 'calculated' ? 'overview-tag is-calculated' : 'overview-tag is-recorded'}>
                {reason.source === 'calculated' ? 'Calculated' : 'Recorded by staff'}
              </span>
              {reason.detail && <small>{reason.detail}</small>}
            </li>
          ))}
        </ul>
      ) : <p className="overview-value is-muted">No advising reason found in the current data.</p>}
    </article>
  );
}

function StatusCard({ status }) {
  return (
    <article className="overview-card">
      <h5>Schedule status</h5>
      <p className="overview-value">{status.workflowStatus ?? EMPTY}</p>
      <p className="overview-detail">Blocking step: {status.blockingStep ?? EMPTY}</p>
      <p className="overview-detail">Calculated from completed workflow actions.</p>
    </article>
  );
}

function BachelorProjectCard({ bachelorProject }) {
  const { eligible, reason, missingCourses } = bachelorProject;
  const verdict = eligible === null
    ? { text: 'Cannot be determined', className: 'overview-verdict is-unknown' }
    : eligible
      ? { text: 'Eligible', className: 'overview-verdict is-eligible' }
      : { text: 'Not eligible', className: 'overview-verdict is-not-eligible' };

  return (
    <article className="overview-card overview-card-wide">
      <h5>Bachelor-project eligibility</h5>
      <p><span className={verdict.className}>{verdict.text}</span></p>
      <p className="overview-detail">{reason}</p>
      {missingCourses.length > 0 && (
        <details className="overview-missing">
          <summary>Semester 1-6 courses not complete ({missingCourses.length})</summary>
          <ul>
            {missingCourses.map((course) => {
              const status = MISSING_STATUS[course.status] ?? MISSING_STATUS.not_taken;
              return (
                <li key={course.code}>
                  <strong>{course.code}</strong> {course.name}
                  <span className={status.className}>{status.label}</span>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </article>
  );
}

// Req 59: an advising student's advising reason, system-calculated credit-hour allowance,
// schedule status and bachelor-project eligibility (Advisors, Coordinators, Administrators).
function AdvisingOverview({ token, studentId }) {
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setOverview(null);
    setError('');
    getAdvisingOverview(token, studentId)
      .then((result) => { if (!cancelled) setOverview(result); })
      .catch((fetchError) => { if (!cancelled) setError(fetchError.message); });
    return () => { cancelled = true; };
  }, [token, studentId]);

  if (error) return <div className="notice error overview-notice" role="alert">{error}</div>;
  if (!overview) return <p className="empty-state">Loading advising overview…</p>;

  return (
    <div className="advising-overview">
      <ReasonsCard reasons={overview.advisingReasons} />
      <AllowanceCard allowance={overview.creditHourAllowance} probation={overview.probation} />
      <StatusCard status={overview.scheduleStatus} />
      <BachelorProjectCard bachelorProject={overview.bachelorProject} />
    </div>
  );
}

export default AdvisingOverview;
