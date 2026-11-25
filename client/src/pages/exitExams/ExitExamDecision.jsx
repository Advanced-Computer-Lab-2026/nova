import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { decideExitExamRequest } from '../../api/exitExams.js';
import '../advisingOverview/advisingOverview.css';
// The shared status pill, progress line and response quote are styled in exitExams.css.
import './exitExams.css';

// Req 109 pieces shared by the student's Advising overview (EXIT EXAM box) and the Coordinator's
// "Exit Exams" page: the request details, the decision form, and the toast.

const MIN_NOTE = 3;
const MAX_NOTE = 1000;
const TOAST_MS = 4000;

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const formatDate = (value) => (value ? dateFormat.format(new Date(value)) : '—');
const capitalize = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '');

// A short message that disappears by itself, announced politely. Rendered into <body> so it is
// pinned to the screen corner wherever it is used.
export function Toast({ message, onDone }) {
  useEffect(() => {
    const timer = setTimeout(onDone, TOAST_MS);
    return () => clearTimeout(timer);
  }, [onDone]);

  return createPortal(<div className="exit-toast" role="status" aria-live="polite">{message}</div>, document.body);
}

// What an approved / rejected request means for the graduation plan (req 109 text).
export function decisionMeaning(request) {
  const code = request.course?.code ?? 'the course';
  if (request.status === 'approved') return `${code} can be represented by an exit exam in the graduation plan.`;
  // Req 109: after a rejection the course must be placed in a valid term (no new request is offered).
  if (request.status === 'rejected') return `Place ${code} in a valid term in the graduation plan.`;
  return null;
}

// ---- Shared look (UI guide, Area G) ----

// Status icons: clock = pending, tick = approved, cross = rejected (always next to the words).
const STATUS_ICON_PATHS = {
  pending: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  approved: <path d="m5.5 12.5 4.2 4L18.5 7.5" />,
  rejected: <path d="M7 7l10 10M17 7 7 17" />
};

export function StatusPill({ status, label, large = false }) {
  return (
    <span className={`ee-pill is-${status}${large ? ' is-large' : ''}`}>
      <svg viewBox="0 0 24 24" width={large ? 18 : 14} height={large ? 18 : 14} fill="none" stroke="currentColor"
        strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        {STATUS_ICON_PATHS[status] ?? <circle cx="12" cy="12" r="3" />}
      </svg>
      {label}
    </span>
  );
}

// The 3-dot progress line: Sent → In review → Decided, with who and when under the dots.
export function RequestProgress({ request }) {
  const decided = request.status === 'approved' || request.status === 'rejected';
  const steps = [
    { label: 'Sent', state: 'done', detail: [request.requestedBy?.fullName, formatDate(request.requestedAt)].filter(Boolean).join(' · ') },
    { label: 'In review', state: decided ? 'done' : 'current', detail: decided ? null : 'Waiting for the Coordinator' },
    {
      label: 'Decided',
      state: decided ? `done is-${request.status}` : 'todo',
      detail: request.decision ? [request.decision.decidedBy?.fullName, formatDate(request.decision.decidedAt)].filter(Boolean).join(' · ') : null
    }
  ];
  const stateWords = { done: 'completed', current: 'current', todo: 'not reached' };

  return (
    <ol className="ee-progress" aria-label="Request progress">
      {steps.map((step) => (
        <li key={step.label} className={`ee-progress-step is-${step.state}`} aria-current={step.state === 'current' ? 'step' : undefined}>
          <span className="ee-progress-dot" aria-hidden="true" />
          <span className="ee-progress-label">
            {step.label}
            <span className="ee-visually-hidden">, {stateWords[step.state.split(' ')[0]]}</span>
          </span>
          {step.detail && <span className="ee-progress-detail">{step.detail}</span>}
        </li>
      ))}
    </ol>
  );
}

// The Coordinator's response as a quote-style glass block.
export function ResponseQuote({ label, note }) {
  return (
    <figure className="ee-quote">
      <blockquote>{note}</blockquote>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

// The request as a two-column table (shaded labels, a line between rows).
export function RequestDetailsTable({ request, showStudent = false }) {
  const attempt = request.lastFailedAttempt;
  const rows = [
    showStudent && request.student && ['Student', `${request.student.fullName}${request.student.studentId ? ` · ${request.student.studentId}` : ''}`],
    ['Course', `${request.course.code} ${request.course.name}`],
    attempt?.academicYear && ['Last failed', [capitalize(attempt.season), attempt.academicYear, attempt.grade && `grade ${attempt.grade}`].filter(Boolean).join(' · ')],
    ['Status', request.statusLabel],
    ['Advisor', request.requestedBy ? request.requestedBy.fullName : '—'],
    ['Sent', formatDate(request.requestedAt)],
    ['Reason', request.reasonLabel],
    ['Explanation', request.explanation],
    request.decision && ['Response', `${request.decision.note || 'No note.'}${request.decision.decidedBy ? ` (${request.decision.decidedBy.fullName}, ${formatDate(request.decision.decidedAt)})` : ''}`]
  ].filter(Boolean);

  return (
    <table className="exit-details-table">
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// The final check before deciding: a small pop-up on top of the review dialog (native
// <dialog>: focus stays inside, starts on Cancel; Esc or Cancel closes only this pop-up and
// keeps the note).
function ConfirmDecision({ decision, busy, onCancel, onConfirm }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const ids = useId();
  const open = Boolean(decision);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const verb = decision === 'approved' ? 'Approve' : 'Reject';

  return (
    <dialog
      ref={dialogRef}
      className="exit-dialog is-compact exit-confirm-dialog"
      aria-labelledby={`${ids}-title`}
      aria-describedby={`${ids}-text`}
      // Esc: close only this pop-up (not while saving).
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}
    >
      {open && (
        <>
          <h3 className="exit-dialog-title exit-confirm-title" id={`${ids}-title`}>
            {verb} exit exam?
          </h3>
          <p className="exit-confirm-text" id={`${ids}-text`}>This decision is final.</p>
          <div className="exit-actions exit-actions-equal">
            <button type="button" className="secondary-button" ref={cancelRef} onClick={onCancel} disabled={busy}>Cancel</button>
            <button
              type="button"
              className={decision === 'approved' ? 'primary-button' : 'secondary-button exit-danger'}
              onClick={onConfirm}
              disabled={busy}
            >
              {busy ? (decision === 'approved' ? 'Approving…' : 'Rejecting…') : verb}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

// Req 109: the Coordinator's decision on a pending request. A required response note, then
// Reject / Approve (same size). Deciding is final, so a confirmation pop-up opens first.
// The parent is told only after the server confirmed.
export function ExitExamDecision({ token, request, onDecided, onBusyChange, onConflict, showStudent = false }) {
  const ids = useId();
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [formError, setFormError] = useState('');
  const [confirming, setConfirming] = useState(null); // 'approved' | 'rejected' | null
  const [busy, setBusy] = useState(false);
  const noteRef = useRef(null);

  const code = request.course.code;
  const setBusyBoth = (value) => { setBusy(value); onBusyChange?.(value); };

  function checkNote() {
    const text = note.trim();
    if (!text) return 'Write a response note for the advisor and the student.';
    if (text.length < MIN_NOTE) return `Write at least ${MIN_NOTE} characters.`;
    if (text.length > MAX_NOTE) return `Write at most ${MAX_NOTE} characters.`;
    return '';
  }

  function ask(decision) {
    setFormError('');
    const problem = checkNote();
    if (problem) {
      setNoteError(problem);
      noteRef.current?.focus();
      return;
    }
    setConfirming(decision);
  }

  // Close the pop-up and put focus back on the button that opened it (Approve or Reject).
  function cancelConfirm() {
    const decision = confirming;
    setConfirming(null);
    requestAnimationFrame(() => document.getElementById(`${ids}-${decision}`)?.focus());
  }

  async function decide() {
    setBusyBoth(true);
    setFormError('');
    try {
      const decision = confirming;
      const result = await decideExitExamRequest(token, request.id, { decision, note: note.trim() });
      setBusyBoth(false);
      setConfirming(null);
      onDecided(result.request, decision);
    } catch (error) {
      setBusyBoth(false);
      setConfirming(null);
      // Keep the note. Field errors go next to the field; anything else at the top.
      if (error.errors?.note) {
        setNoteError(error.errors.note);
        noteRef.current?.focus();
      } else {
        setFormError(`Not saved: ${error.message}`);
      }
      // Already decided by someone else (or no longer eligible): let the parent reload and keep
      // the reason visible.
      if (error.status === 409) onConflict?.(`Not saved: ${error.message}`);
    }
  }

  return (
    // exit-review: the compact layout, so the whole review fits without scrolling.
    <div className="exit-form exit-review">
      {formError && <div className="notice error exit-form-error" role="alert">{formError}</div>}

      <RequestDetailsTable request={request} showStudent={showStudent} />

      <form className="exit-decision-note" onSubmit={(event) => event.preventDefault()} noValidate>
        <label className="exit-row-label" htmlFor={`${ids}-note`}>Response note</label>
        <textarea
          id={`${ids}-note`}
          ref={noteRef}
          rows={3}
          value={note}
          maxLength={MAX_NOTE}
          disabled={busy || Boolean(confirming)}
          placeholder={`e.g. Approved: ${code} is not offered again before the student graduates.`}
          onChange={(event) => { setNote(event.target.value); setNoteError(''); }}
          aria-invalid={Boolean(noteError)}
          aria-describedby={`${ids}-hint${noteError ? ` ${ids}-error` : ''}`}
        />
        <p className="exit-count" id={`${ids}-hint`}>
          Required for approve and reject. Shown to the advisor and the student · {note.trim().length} / {MAX_NOTE}
        </p>
        {noteError && <p className="exit-error" id={`${ids}-error`}>{noteError}</p>}
      </form>

      <div className="exit-actions exit-actions-equal">
        <button type="button" id={`${ids}-rejected`} className="secondary-button exit-danger" onClick={() => ask('rejected')} disabled={busy}>
          Reject
        </button>
        <button type="button" id={`${ids}-approved`} className="primary-button" onClick={() => ask('approved')} disabled={busy}>
          Approve
        </button>
      </div>

      <ConfirmDecision
        decision={confirming}
        busy={busy}
        onCancel={cancelConfirm}
        onConfirm={decide}
      />
    </div>
  );
}
