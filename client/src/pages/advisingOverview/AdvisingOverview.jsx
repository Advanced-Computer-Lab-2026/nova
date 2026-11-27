import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { getAdvisingOverview } from '../../api/advisingOverview.js';
import BachelorProjectFact from './BachelorProjectFact.jsx';
import ExitExamSection from './ExitExamSection.jsx';
import OverviewDialog from './OverviewDialog.jsx';
import { FactIcon } from './factIcons.jsx';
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

// Groups of the "Missing courses" list (semester 1-6 courses not complete), in this order.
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
      // The courses are listed under NOT ATTENDED in the "Missing courses" dialog.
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
  // Semesters 1-2: the fixed first-year curriculum load (no probation reduction or increase).
  if (allowance.firstYearLoad) {
    return { value: `${allowance.firstYearLoad.totalHours} h`, line: `Fixed first-year curriculum (semester ${allowance.firstYearLoad.semester})` };
  }
  if (allowance.allowedHours === null) {
    return allowance.semester === null
      ? { value: '—', line: 'Current semester not recorded' }
      : { value: 'Not applicable', line: 'First-year fixed curriculum load' };
  }
  const value = `${allowance.allowedHours} h`;
  if (allowance.reducedForProbation) return { value, line: `Reduced from ${allowance.standardHours} h` };
  if (probation.onProbation === null) return { value, line: 'GPA not recorded' };
  return { value, line: `Standard for semester ${allowance.semester}` };
}

function bachelorSummary({ eligible, missingCourses, missingEnglishCourses }) {
  if (eligible === null) return { value: 'Not available', line: 'No academic records yet' };
  if (eligible) {
    return {
      value: 'Eligible',
      line: missingCourses.length
        ? `${plural(missingCourses.length, 'failed course')} (allowed)`
        : 'All required courses complete'
    };
  }
  if (missingEnglishCourses.length) {
    return { value: 'Not eligible', line: `English courses missing: ${missingEnglishCourses.join(', ')}` };
  }
  return { value: 'Not eligible', line: `${plural(missingCourses.length, 'course')} missing` };
}

// ---- "How the allowed hours are calculated" (info icon + popover) ----

// "3–4", "7", "8 and later" from a band sent by the server.
const bandLabel = ({ fromSemester, toSemester }) => {
  if (toSemester === null) return `${fromSemester} and later`;
  return fromSemester === toSemester ? String(fromSemester) : `${fromSemester}–${toSemester}`;
};

const isInBand = (semester, { fromSemester, toSemester }) =>
  Number.isInteger(semester) && semester >= fromSemester && (toSemester === null || semester <= toSemester);

function InfoIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <circle cx="12" cy="7.5" r=".6" fill="currentColor" />
    </svg>
  );
}

// The popover content. The table and the percentage come from the server (the same list the
// calculation uses), so the numbers are never written twice.
function HoursRule({ allowance, probation, titleId }) {
  const { bands = [], probationReductionPercent: percent, semester } = allowance;
  const load = allowance.firstYearLoad;
  const firstYear = Number.isInteger(semester) && semester <= 2;
  const keptPercent = 100 - percent;
  // e.g. 30 × 75 / 100 = 22.5 (integer maths first, so no floating-point noise).
  const exact = allowance.reducedForProbation ? (allowance.standardHours * keptPercent) / 100 : null;

  return (
    <>
      <h3 className="hours-pop-title" id={titleId}>How the allowed hours are calculated</h3>
      <table className="hours-table">
        <thead>
          <tr><th scope="col">Semester</th><th scope="col">Standard hours</th></tr>
        </thead>
        <tbody>
          <tr className={firstYear ? 'is-current' : undefined}>
            <td>1–2</td>
            <td>
              Fixed curriculum load
              {firstYear && <span className="hours-marker"> ← this student (semester {semester})</span>}
            </td>
          </tr>
          {bands.map((band) => {
            const current = isInBand(semester, band);
            return (
              <tr key={band.fromSemester} className={current ? 'is-current' : undefined}>
                <td>{bandLabel(band)}</td>
                <td>
                  {band.hours}
                  {/* Marked in words and bold, not by colour alone. */}
                  {current && <span className="hours-marker"> ← this student (semester {semester})</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {allowance.reducedForProbation && (
        <p className="hours-pop-text">
          On probation (GPA {probation.threshold.toFixed(2)} or above): {percent}% fewer, rounded up.{' '}
          {allowance.standardHours} h × {keptPercent}% = {exact}
          {Number.isInteger(exact) ? '' : ` → ${allowance.allowedHours}`} h. Cannot be increased.
        </p>
      )}
      {firstYear && load && (
        <p className="hours-pop-text">
          Semester {load.semester} {load.major} curriculum courses in the course catalogue (electives excluded):{' '}
          {load.courses.map((course) => `${course.code} ${course.creditHours}`).join(' + ')} = {load.totalHours} h.
          No probation reduction or increase in the first year.
        </p>
      )}
      {firstYear && !load && <p className="hours-pop-text">First-year students follow the fixed curriculum load (no curriculum courses found for this major and semester).</p>}
      {semester === null && <p className="hours-pop-text">The current semester is not recorded.</p>}
    </>
  );
}

// The ALLOWED HOURS box: the label, the hours, and one cobalt line with an info icon (like the
// other boxes' links). The line opens a small popover: Esc or a click outside closes it, and
// focus returns to the line.
function AllowedHoursFact({ value, line, allowance, probation }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const popoverRef = useRef(null);
  const ids = useId();

  useEffect(() => {
    if (!open) return undefined;
    // Focus moves into the popover so screen readers read it.
    popoverRef.current?.focus();
    const close = () => { setOpen(false); buttonRef.current?.focus(); };
    const onKeyDown = (event) => { if (event.key === 'Escape') close(); };
    const onPointerDown = (event) => {
      const inside = popoverRef.current?.contains(event.target) || buttonRef.current?.contains(event.target);
      if (!inside) close();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <div className="overview-fact has-popover">
      <dt className="overview-label"><FactIcon name="hours" />Allowed hours</dt>
      <dd>
        <span className="overview-value">{value}</span>
        {/* Same cobalt link as "15 courses missing →", with the info icon instead of the arrow. */}
        <button
          type="button"
          ref={buttonRef}
          className="exit-link hours-link"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={`${ids}-pop`}
          onClick={() => setOpen((current) => !current)}
        >
          {line}
          <span className="overview-visually-hidden">, how the allowed hours are calculated</span>
          <InfoIcon />
        </button>
        <div
          ref={popoverRef}
          id={`${ids}-pop`}
          className="hours-popover"
          role="dialog"
          aria-labelledby={`${ids}-title`}
          tabIndex={-1}
          hidden={!open}
          // Tabbing out of the popover closes it (focus is already somewhere else).
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== buttonRef.current) setOpen(false);
          }}
        >
          {open && <HoursRule allowance={allowance} probation={probation} titleId={`${ids}-title`} />}
        </div>
      </dd>
    </div>
  );
}

// One fact of the box. When onLineClick is given, the line is a cobalt link that opens more
// (e.g. the missing courses).
function Fact({ label, icon, value, line, onLineClick, lineRef }) {
  return (
    <div className="overview-fact">
      <dt className="overview-label">{icon && <FactIcon name={icon} />}{label}</dt>
      <dd>
        <span className="overview-value">{value}</span>
        {onLineClick
          ? (
            // Same cobalt link as "View request →" (same class, size and focus ring).
            <button type="button" className="exit-link" ref={lineRef} onClick={onLineClick}>
              {line} <span aria-hidden="true">→</span>
            </button>
          )
          : <span className="overview-line">{line}</span>}
      </dd>
    </div>
  );
}

// ---- Explanations shown in the dialogs ----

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

// The codes of one group side by side, with a short dash drawn (in CSS) between two codes on
// the same line. The first code of every line is marked so no dash is drawn before it, even
// after the line wraps or the dialog is resized.
function CodeGrid({ courses, labelledBy }) {
  const listRef = useRef(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return undefined;
    const markLineStarts = () => {
      let previousTop = null;
      Array.from(list.children).forEach((item) => {
        item.classList.toggle('is-line-start', item.offsetTop !== previousTop);
        previousTop = item.offsetTop;
      });
    };
    markLineStarts();
    // Again whenever the list changes size (the dialog opening, the window being resized).
    const observer = new ResizeObserver(markLineStarts);
    observer.observe(list);
    return () => observer.disconnect();
  }, [courses]);

  return (
    <ul className="missing-codes" aria-labelledby={labelledBy} ref={listRef}>
      {courses.map((course) => (
        <li key={course.code}><CourseCode code={course.code} name={course.name} /></li>
      ))}
    </ul>
  );
}

// "Missing courses" (semester 1-6 courses not complete): one row per status group, the group
// label then its codes side by side.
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

// The bachelor-project rule, shown above the list in the "Missing courses" dialog.
const BACHELOR_PROJECT_RULE = 'All courses from semesters 1-6 and all English courses (including RPW) must be complete. At most 2 failed courses from semesters 1-6 are allowed if all English courses are complete.';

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
// allowance and bachelor-project eligibility. The details open from the links in the boxes.
function AdvisingOverview({ token, studentId }) {
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  // The "Missing courses" dialog, opened from the Bachelor project line.
  const [coursesOpen, setCoursesOpen] = useState(false);
  const coursesLinkRef = useRef(null);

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
  const missingCourses = overview.bachelorProject.missingCourses;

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
          <AllowedHoursFact
            {...allowance}
            allowance={overview.creditHourAllowance}
            probation={overview.probation}
          />
          {overview.bachelorProject.eligible ? (
            // Req 60: eligible students: the box adds the project to the draft schedule.
            <BachelorProjectFact token={token} studentId={studentId} summary={bachelor} workflowStatus={status?.workflowStatus} />
          ) : (
            <Fact
              label="Bachelor project"
              icon="project"
              {...bachelor}
              // The line ("15 courses missing") opens the list of those courses.
              onLineClick={missingCourses.length ? () => setCoursesOpen(true) : undefined}
              lineRef={coursesLinkRef}
            />
          )}
          {/* Req 108: the third box (hidden for Coordinators / Administrators without a request). */}
          <ExitExamSection token={token} studentId={studentId} />
        </dl>
      </div>

      <OverviewDialog
        compact
        open={coursesOpen}
        title={`Missing courses (${missingCourses.length})`}
        returnFocusTo={coursesLinkRef}
        onClose={() => setCoursesOpen(false)}
      >
        <div className="overview-courses-dialog">
          <p className="overview-dialog-text">{BACHELOR_PROJECT_RULE}</p>
          <MissingCourseGroups courses={missingCourses} />
          <div className="exit-actions">
            <button type="button" className="secondary-button" data-autofocus onClick={() => setCoursesOpen(false)}>Close</button>
          </div>
        </div>
      </OverviewDialog>
    </div>
  );
}

export default AdvisingOverview;
