import React, { useEffect, useRef, useState } from 'react';
import { getAdvisingOverview } from '../../api/advisingOverview.js';
import './advisingOverview.css';

// The main advising path shown by the stepper.
const ADVISING_STEPS = ['Not Started', 'Draft', 'Ready for Student Review', 'Processed'];

// Every advising workflow status (req 6) -> the main step it belongs to.
// Statuses that are not main steps do not add steps: they sit on the nearest main step and
// their real name is shown under it. Add new statuses here (Sprint 2 teammates).
const ADVISING_STATUS_STEP = {
  'Not Started': 'Not Started',
  Draft: 'Draft',
  Reopened: 'Draft', // a processed schedule was reopened: it is a draft again
  'Ready for Student Review': 'Ready for Student Review',
  'Change Request Pending': 'Ready for Student Review', // the student asked to change a slot while reviewing
  'Pending Approval': 'Ready for Student Review', // waiting for an approval before it can be processed
  'Awaiting Payment Choice': 'Ready for Student Review', // waiting for the student's payment choice
  'Deferred to Next Installment': 'Ready for Student Review', // payment deferred; not processed yet
  'Ready to Process': 'Ready for Student Review', // everything resolved, but not processed yet
  Processed: 'Processed'
};

// The only blocking step shown under the current step: a real blocker the user would not
// otherwise know about.
const NO_ADVISOR_STEP = 'No Advisor assigned';

// Groups of the "Courses from semesters 1-6 not complete" list, in this order.
const MISSING_GROUPS = [
  { status: 'failed', label: 'Failed' },
  { status: 'unattended', label: 'Not attended' },
  { status: 'in_progress', label: 'In progress' },
  { status: 'not_taken', label: 'Not taken yet' }
];

// Items separated by the overview's vertical bar. The bar is drawn in CSS between items, so
// screen readers do not read it.
function Divided({ as: Tag = 'ul', className = '', children }) {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <Tag className={`overview-divided ${className}`.trim()}>
      {items.map((item, index) => (
        Tag === 'ul' ? <li key={index}>{item}</li> : <span key={index}>{item}</span>
      ))}
    </Tag>
  );
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

function CheckIcon() {
  return (
    <svg className="step-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="m5.5 12.5 4.2 4L18.5 7.5" />
    </svg>
  );
}

// ---- Advising reasons: one line, equal size, separated by the vertical bar ----

function reasonText(reason) {
  switch (reason.code) {
    case 'probation':
      return 'Probation';
    case 'unattended_courses':
      // The courses are listed under NOT ATTENDED in "Show details".
      return 'Unattended courses';
    case 'failed_courses_in_season': {
      // e.g. "3 failed courses in Winter 2025/2026"
      const detail = String(reason.detail ?? '');
      return detail ? detail.charAt(0).toUpperCase() + detail.slice(1) : reason.label;
    }
    case 'transfer':
      return 'Transfer from another major/university (recorded by staff)';
    case 'undeclared_major':
      return 'Undeclared CS or DMET major (recorded by staff)';
    default:
      return reason.label;
  }
}

// The reasons on one line, separated by the vertical bar.
function ReasonsLine({ reasons, hasAcademicRecords }) {
  if (!reasons.length) {
    return (
      <p className="overview-reasons">
        {hasAcademicRecords ? 'None found' : 'None found (no academic records to check)'}
      </p>
    );
  }

  return (
    <Divided className="overview-reasons">
      {reasons.map((reason) => reasonText(reason))}
    </Divided>
  );
}

// ---- Schedule status: stepper ----

function StatusStepper({ workflowStatus, blockingStep, lastUpdatedAt }) {
  const currentStep = ADVISING_STATUS_STEP[workflowStatus];
  const currentIndex = ADVISING_STEPS.indexOf(currentStep);
  const since = lastUpdatedAt ? `since ${dateFormat.format(new Date(lastUpdatedAt))}` : null;

  // Under the current step: a real blocker first; otherwise the real status name when it is
  // not a main step (e.g. "Reopened"); otherwise since when the student is in this status.
  let currentLine = since ? [since] : [];
  if (blockingStep === NO_ADVISOR_STEP) currentLine = ['No advisor assigned'];
  else if (workflowStatus !== currentStep) currentLine = [workflowStatus, since].filter(Boolean);

  return (
    <ol className="stepper" aria-label="Schedule status">
      {ADVISING_STEPS.map((step, index) => {
        const state = index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'todo';
        const stateText = { done: 'completed', current: 'current', todo: 'not reached' }[state];
        return (
          <li key={step} className={`step is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="step-dot" aria-hidden="true">{state === 'done' && <CheckIcon />}</span>
            <span className="step-text">
              <span className="overview-visually-hidden">Step {index + 1} of {ADVISING_STEPS.length}: </span>
              <span className="step-label">{step}</span>
              <span className="overview-visually-hidden">, {stateText}</span>
              {state === 'current' && currentLine.length > 0 && (
                <Divided as="span" className="step-line">{currentLine}</Divided>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ---- Allowed hours / bachelor project: two identical columns ----

function allowanceSummary(allowance, probation) {
  if (allowance.allowedHours === null) {
    return allowance.semester === null
      ? { value: '—', line: 'Current semester not recorded' }
      : { value: 'Not applicable', line: 'First-year fixed curriculum load' };
  }
  const value = `${allowance.allowedHours} h`;
  if (allowance.reducedForProbation) return { value, line: `Reduced from ${allowance.standardHours} h (probation)` };
  if (probation.onProbation === null) return { value, line: 'GPA not recorded' };
  return { value, line: `Standard for semester ${allowance.semester}` };
}

function bachelorSummary({ eligible, missingCourses, missingEnglishCourses }) {
  if (eligible === null) return { value: 'Unknown', line: 'No academic records' };
  if (eligible) {
    return {
      value: 'Eligible',
      line: missingCourses.length
        ? `${plural(missingCourses.length, 'failed course')} from semesters 1-6 (allowed)`
        : 'All required courses complete'
    };
  }
  if (missingEnglishCourses.length) {
    return { value: 'Not eligible', line: `English courses missing: ${missingEnglishCourses.join(', ')}` };
  }
  return { value: 'Not eligible', line: `${plural(missingCourses.length, 'course')} from semesters 1-6 missing` };
}

function Fact({ label, value, line }) {
  return (
    <div className="overview-fact">
      <dt className="overview-label">{label}</dt>
      <dd>
        <span className="overview-value" title={value}>{value}</span>
        <span className="overview-line" title={line}>{line}</span>
      </dd>
    </div>
  );
}

// ---- Show details (unchanged) ----

// A course code whose full name appears in a small tooltip on hover, keyboard focus and tap.
// Screen readers get the code and the name from the accessible label.
function CourseCode({ code, name }) {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const ref = useRef(null);

  // A tap anywhere else closes a tooltip that was opened by tapping.
  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => { if (!ref.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  const classes = ['course-code', open && 'is-open', dismissed && 'is-dismissed'].filter(Boolean).join(' ');

  return (
    <button
      ref={ref}
      type="button"
      className={classes}
      aria-label={name ? `${code}, ${name}` : code}
      onClick={() => { setDismissed(false); setOpen((value) => !value); }}
      onBlur={() => { setOpen(false); setDismissed(false); }}
      onMouseLeave={() => setDismissed(false)}
      onKeyDown={(event) => { if (event.key === 'Escape') { setOpen(false); setDismissed(true); } }}
    >
      {code}
      {name && <span className="course-tip" aria-hidden="true">{name}</span>}
    </button>
  );
}

// The codes of one group, one per line in a single column.
function CodeGrid({ courses, labelledBy }) {
  return (
    <ul className="missing-codes" aria-labelledby={labelledBy}>
      {courses.map((course) => (
        <li key={course.code}><CourseCode code={course.code} name={course.name} /></li>
      ))}
    </ul>
  );
}

// "Courses from semesters 1-6 not complete": one row per status group, codes only, in a grid
// of equal-width cells so the codes line up in the same columns across all groups.
function MissingCourseGroups({ courses }) {
  return (
    <div className="missing-groups">
      {MISSING_GROUPS.map((group) => {
        const groupCourses = courses.filter((course) => (course.status ?? 'not_taken') === group.status);
        if (!groupCourses.length) return null;
        return (
          <div className="missing-group" key={group.status}>
            <span className="overview-label missing-label" id={`missing-${group.status}`}>
              {group.label} ({groupCourses.length})
            </span>
            <CodeGrid courses={groupCourses} labelledBy={`missing-${group.status}`} />
          </div>
        );
      })}
    </div>
  );
}

function Details({ overview }) {
  const { creditHourAllowance: allowance, probation, bachelorProject } = overview;

  let hours;
  if (allowance.allowedHours === null) {
    hours = allowance.semester === null
      ? 'The current semester is not recorded, so no allowance can be calculated.'
      : `Semester ${allowance.semester}: no allowance applies. First-year students follow the fixed curriculum load.`;
  } else if (allowance.reducedForProbation) {
    const exact = allowance.standardHours * 0.75;
    const rounding = Number.isInteger(exact) ? '' : `, rounded up to ${allowance.allowedHours} h`;
    hours = `Standard allowance for semester ${allowance.semester}: ${allowance.standardHours} h. GPA ${probation.gpa} is ${probation.threshold.toFixed(2)} or above, so the student is on probation and gets 25% fewer hours: ${allowance.standardHours} h × 75% = ${exact} h${rounding}. Students on probation cannot receive extra hours, so this cannot be increased.`;
  } else {
    hours = `Standard allowance for semester ${allowance.semester}: ${allowance.standardHours} h. ${probation.onProbation === null ? 'No GPA is recorded, so probation was not checked.' : `GPA ${probation.gpa} is below ${probation.threshold.toFixed(2)}, so there is no probation reduction.`} Extra hours are possible if approved.`;
  }

  return (
    <details className="overview-details">
      <summary>Show details</summary>
      <div className="overview-details-body">
        <section>
          <h5>How the allowed hours are calculated</h5>
          <p>{hours}</p>
        </section>
        <section>
          <h5>Bachelor-project rule</h5>
          <p>All courses from semesters 1-6 and all English courses (including RPW) must be complete. At most 2 failed courses from semesters 1-6 are allowed if all English courses are complete.</p>
          {bachelorProject.missingCourses.length > 0 && (
            <details className="overview-missing">
              <summary>Courses from semesters 1-6 not complete ({bachelorProject.missingCourses.length})</summary>
              <MissingCourseGroups courses={bachelorProject.missingCourses} />
            </details>
          )}
        </section>
      </div>
    </details>
  );
}

// Placeholder in the same shape as the overview while it loads.
function LoadingOverview() {
  return (
    <div className="overview" aria-busy="true">
      <p className="overview-visually-hidden" role="status">Loading advising overview…</p>
      <div className="overview-box" aria-hidden="true">
        <span className="overview-skeleton is-label" />
        <span className="overview-skeleton is-line" />
        <span className="overview-skeleton is-label" />
        <span className="overview-skeleton is-stepper" />
        <div className="overview-facts">
          {[1, 2].map((item) => (
            <div className="overview-fact" key={item}>
              <span className="overview-skeleton is-label" />
              <span className="overview-skeleton is-value" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Req 59: an advising student's advising reasons, schedule status (as a stepper), credit-hour
// allowance and bachelor-project eligibility, with the full details collapsed underneath.
function AdvisingOverview({ token, studentId }) {
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setOverview(null);
    setError('');
    getAdvisingOverview(token, studentId)
      .then((result) => { if (!cancelled) setOverview(result); })
      .catch((fetchError) => { if (!cancelled) setError(fetchError.message); });
    return () => { cancelled = true; };
  }, [token, studentId, attempt]);

  if (error) {
    return (
      <div className="overview">
        <div className="notice error overview-error" role="alert">
          <span>The advising overview could not be loaded: {error}</span>
          <button type="button" className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!overview) return <LoadingOverview />;

  const status = overview.scheduleStatus;
  // Only advising statuses have a stepper (normal students have no advising path).
  const hasStepper = Boolean(ADVISING_STATUS_STEP[status.workflowStatus]);
  const allowance = allowanceSummary(overview.creditHourAllowance, overview.probation);
  const bachelor = bachelorSummary(overview.bachelorProject);

  return (
    <div className="overview">
      <div className="overview-box">
        <section className="overview-section">
          <h5 className="overview-label">Advising reasons</h5>
          <ReasonsLine reasons={overview.advisingReasons} hasAcademicRecords={overview.hasAcademicRecords} />
        </section>

        <section className="overview-section">
          <h5 className="overview-label">Schedule status</h5>
          {hasStepper
            ? <StatusStepper {...status} />
            : <p className="overview-reasons">{status.workflowStatus ?? 'No status'}</p>}
        </section>

        <dl className="overview-facts">
          <Fact label="Allowed hours" {...allowance} />
          <Fact label="Bachelor project" {...bachelor} />
        </dl>
      </div>
      <Details overview={overview} />
    </div>
  );
}

export default AdvisingOverview;
