import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createExitExamRequest, getStudentExitExams } from '../../api/exitExams.js';
import { decisionMeaning, ExitExamDecision, RequestDetailsTable, RequestProgress, Toast } from '../exitExams/ExitExamDecision.jsx';
import OverviewDialog from './OverviewDialog.jsx';
import { FactIcon } from './factIcons.jsx';

const MIN_EXPLANATION = 10;
const MAX_EXPLANATION = 1000;

const REASONS = [
  { value: 'course_not_offered', label: 'Course not offered in the next terms' },
  { value: 'no_valid_placement', label: 'No valid placement remaining' },
  { value: 'other', label: 'Other' }
];

// Same rules as the server, so most mistakes are shown before sending.
function validate({ reasonType, explanation }) {
  const errors = {};
  const text = explanation.trim();
  if (!reasonType) errors.reasonType = 'Choose why the course cannot be placed in the next terms.';
  if (!text) errors.explanation = 'Explain why the course cannot be placed in the next Winter, Spring or Summer term.';
  else if (text.length < MIN_EXPLANATION) errors.explanation = `Write at least ${MIN_EXPLANATION} characters.`;
  else if (text.length > MAX_EXPLANATION) errors.explanation = `Write at most ${MAX_EXPLANATION} characters.`;
  return errors;
}

// The request form shown inside the dialog. Labels on the left, fields on the right.
function RequestForm({ token, studentId, course, onCancel, onCreated, onSubmittingChange }) {
  const ids = useId();
  const [values, setValues] = useState({ reasonType: '', explanation: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const reasonRef = useRef(null);
  const explanationRef = useRef(null);

  // Start on the first reason when the form appears.
  useEffect(() => { reasonRef.current?.querySelector('input')?.focus(); }, []);

  const change = (name, value) => {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  };

  const setBusy = (value) => { setSubmitting(value); onSubmittingChange(value); };

  function focusFirstError(found) {
    if (found.reasonType) reasonRef.current?.querySelector('input')?.focus();
    else if (found.explanation) explanationRef.current?.focus();
  }

  async function submit(event) {
    event.preventDefault();
    setFormError('');
    const found = validate(values);
    if (Object.keys(found).length) {
      setErrors(found);
      focusFirstError(found);
      return;
    }

    setBusy(true);
    try {
      const result = await createExitExamRequest(token, {
        studentId,
        courseId: course.courseId,
        reasonType: values.reasonType,
        explanation: values.explanation.trim()
      });
      setBusy(false);
      onCreated(result.request);
    } catch (error) {
      // Keep everything the user typed; show field errors next to the fields.
      const fieldErrors = { reasonType: error.errors?.reasonType, explanation: error.errors?.explanation };
      setErrors(fieldErrors);
      setFormError(`Not sent: ${error.message}`);
      setBusy(false);
      focusFirstError(fieldErrors);
    }
  }

  return (
    <form className="exit-form" onSubmit={submit} noValidate>
      {formError && <div className="notice error exit-form-error" role="alert">{formError}</div>}

      <div className="exit-row">
        <span className="exit-row-label" id={`${ids}-course`}>Course</span>
        <span className="exit-readonly" aria-labelledby={`${ids}-course`}>{course.code} {course.name}</span>
      </div>

      <div className="exit-row">
        <span className="exit-row-label" id={`${ids}-reason`}>Reason</span>
        <div>
          <div
            className="exit-radios"
            role="radiogroup"
            ref={reasonRef}
            aria-labelledby={`${ids}-reason`}
            aria-invalid={Boolean(errors.reasonType)}
            aria-describedby={errors.reasonType ? `${ids}-reason-error` : undefined}
          >
            {REASONS.map((reason) => (
              <label className="exit-radio" key={reason.value}>
                <input
                  type="radio"
                  name={`${ids}-reason-choice`}
                  value={reason.value}
                  checked={values.reasonType === reason.value}
                  onChange={() => change('reasonType', reason.value)}
                  disabled={submitting}
                />
                {reason.label}
              </label>
            ))}
          </div>
          {errors.reasonType && <p className="exit-error" id={`${ids}-reason-error`}>{errors.reasonType}</p>}
        </div>
      </div>

      <div className="exit-row">
        <label className="exit-row-label" htmlFor={`${ids}-explanation`}>Explanation</label>
        <div>
          <textarea
            id={`${ids}-explanation`}
            ref={explanationRef}
            rows={5}
            value={values.explanation}
            onChange={(event) => change('explanation', event.target.value)}
            maxLength={MAX_EXPLANATION}
            disabled={submitting}
            placeholder={`e.g. ${course.code} is not offered again before the student graduates.`}
            aria-invalid={Boolean(errors.explanation)}
            aria-describedby={`${ids}-count${errors.explanation ? ` ${ids}-explanation-error` : ''}`}
          />
          <p className="exit-count" id={`${ids}-count`}>{values.explanation.trim().length} / {MAX_EXPLANATION} characters</p>
          {errors.explanation && <p className="exit-error" id={`${ids}-explanation-error`}>{errors.explanation}</p>}
        </div>
      </div>

      <div className="exit-actions">
        <button type="button" className="secondary-button" onClick={onCancel} disabled={submitting}>Cancel</button>
        <button type="submit" className="primary-button" disabled={submitting}>
          {submitting ? 'Submitting…' : 'Submit request'}
        </button>
      </div>
    </form>
  );
}

// The sent request, read-only, with the Coordinator's response once decided (req 109) and what
// it means for the graduation plan. A rejection means the course must be placed in a valid
// term, so no new request is offered here.
function RequestView({ request, notice, onClose }) {
  const meaning = decisionMeaning(request);
  return (
    <div className="exit-form">
      {notice && <div className="notice error exit-form-error" role="alert">{notice}</div>}
      <RequestProgress request={request} />
      <RequestDetailsTable request={request} />
      {meaning && <p className="overview-dialog-text exit-meaning">{meaning}</p>}
      <div className="exit-actions">
        <button type="button" className="secondary-button" data-autofocus onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

// Req 108: the "EXIT EXAM" box, the third box of the advising-overview facts row (label,
// one-line value, one short line). See the comment above "let value" for when it is shown.
function ExitExamSection({ token, studentId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  // 'request' (the form), 'view' (the sent request), 'decide' (req 109, Coordinator) or null.
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  // Why a decision was not saved (e.g. another Coordinator decided first), shown in the view.
  const [conflict, setConflict] = useState('');
  const buttonRef = useRef(null);
  // After sending, the button changes into "View exit-exam request"; focus moves to it once
  // the new status has loaded.
  const focusAfterLoad = useRef(false);
  const ids = useId();
  // Stable, so the toast's timer is not restarted when the section re-renders.
  const hideToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    let cancelled = false;
    setError('');
    getStudentExitExams(token, studentId)
      .then((result) => { if (!cancelled) setData(result); })
      .catch((fetchError) => { if (!cancelled) setError(fetchError.message); });
    return () => { cancelled = true; };
  }, [token, studentId, attempt]);

  useEffect(() => {
    if (data && focusAfterLoad.current) {
      focusAfterLoad.current = false;
      buttonRef.current?.focus();
    }
  }, [data]);

  // A cobalt link line ("… →"), the same as "15 courses missing →".
  const linkLine = (text, onClick, describedBy) => (
    <button type="button" className="exit-link" ref={buttonRef} aria-describedby={describedBy} onClick={onClick}>
      {text} <span aria-hidden="true">→</span>
    </button>
  );

  // The box has exactly the same structure as ALLOWED HOURS and BACHELOR PROJECT:
  // label, one-line value, one short line. Extras (toast, dialog) live inside it, because a
  // <dl> may only contain its items.
  const box = (value, line, extras = null) => (
    <div className="overview-fact">
      <dt className="overview-label"><FactIcon name="exam" />Exit exam</dt>
      <dd>
        <span className="overview-value" id={`${ids}-value`}>{value}</span>
        {line}
        {extras}
      </dd>
    </div>
  );

  if (error) {
    return box('—', linkLine('Could not load. Try again', () => setAttempt((value) => value + 1)));
  }

  // Still loading: no box yet (the row shows its other boxes meanwhile).
  if (!data) return null;

  const course = data.eligibility.failedCourse;
  // The latest request (any status): its status is the value and "View request" opens it.
  const latest = data.requests[0] ?? null;
  // Advisors may request when the student qualifies and nothing is pending or approved
  // (decided by the server).
  const canRequest = data.isAdvisor && data.canRequest && Boolean(course);

  // When the box is shown:
  // - a request exists (everyone who sees the overview);
  // - an Advisor and exactly one remaining failed course: "Available";
  // - an Advisor and 2 or more remaining failed courses: "Not available".
  // Otherwise (no remaining failed course, no academic records, or a Coordinator /
  // Administrator without a request) it is hidden and the other two boxes share the row.
  const tooManyFailed = data.isAdvisor && data.eligibility.reason === 'too_many_failed_courses';
  if (!latest && !canRequest && !tooManyFailed) return null;

  // Req 109: a Coordinator decides a pending request from here (or from the Exit Exams page).
  const canDecide = Boolean(data.isCoordinator && latest?.status === 'pending');

  const open = (name) => { setToast(''); setConflict(''); setDialog(name); };

  let value;
  let line;
  if (latest) {
    // A request exists: its status is the value; the course stays inside the view.
    value = latest.statusLabel;
    line = canDecide
      ? linkLine('Review request', () => open('decide'), `${ids}-value`)
      : linkLine('View request', () => open('view'), `${ids}-value`);
  } else if (canRequest) {
    value = 'Available';
    line = linkLine('Request exit exam', () => open('request'));
  } else {
    // 2 or more remaining failed courses: calm muted text, not an error style.
    value = 'Not available';
    line = <span className="overview-line">Needs exactly one failed course</span>;
  }

  return box(value, line, (
    <>
      {toast && <Toast message={toast} onDone={hideToast} />}

      <OverviewDialog
        open={dialog !== null}
        title={dialog === 'request' ? 'Request exit exam' : dialog === 'decide' && canDecide ? 'Review exit-exam request' : 'Exit-exam request'}
        busy={busy}
        returnFocusTo={buttonRef}
        onClose={() => setDialog(null)}
      >
        {dialog === 'request' && course && (
          <RequestForm
            token={token}
            studentId={studentId}
            course={course}
            onSubmittingChange={setBusy}
            onCancel={() => setDialog(null)}
            onCreated={() => {
              // Success is shown only after the server confirmed; reload to show the status.
              setToast('Exit-exam request sent');
              focusAfterLoad.current = true;
              setDialog(null);
              setAttempt((value) => value + 1);
            }}
          />
        )}
        {dialog === 'decide' && canDecide && (
          <ExitExamDecision
            token={token}
            request={latest}
            onBusyChange={setBusy}
            onConflict={(message) => { setConflict(message); setAttempt((value) => value + 1); }}
            onDecided={(_, decision) => {
              // Shown only after the server confirmed; reload to show the new status.
              setToast(decision === 'approved' ? 'Request approved' : 'Request rejected');
              focusAfterLoad.current = true;
              setDialog(null);
              setAttempt((value) => value + 1);
            }}
          />
        )}
        {(dialog === 'view' || (dialog === 'decide' && !canDecide)) && latest && (
          <RequestView
            request={latest}
            notice={conflict}
            onClose={() => setDialog(null)}
          />
        )}
      </OverviewDialog>
    </>
  ));
}

export default ExitExamSection;
