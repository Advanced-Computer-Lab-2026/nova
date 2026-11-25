import React, { useEffect, useId, useRef, useState } from 'react';
import { decideGraduationPlan } from '../../api/graduationPlanDecisions.js';
import { celebrate } from '../../theme/nebulaMotion.jsx';
import '../advisingOverview/advisingOverview.css';
import './graduationDecision.css';

// Req 113: the Coordinator's decision on a SUBMITTED graduation plan, shown under the plan in
// Ahmed's plan view (its `actions` slot). Same style as the exit-exam decision: a required
// response note, Reject / Accept of the same size, a short confirmation, then the parent shows
// the result only after the server confirmed.

const MIN_NOTE = 3;
const MAX_NOTE = 1000;

const CONFIRM = {
  accepted: {
    title: 'Accept graduation plan?',
    text: 'This decision is final.',
    action: 'Accept',
    busy: 'Accepting…'
  },
  rejected: {
    title: 'Return the plan to the advisor?',
    text: 'It becomes a private draft that the Advisor can correct and resubmit.',
    action: 'Return plan',
    busy: 'Returning…'
  }
};

// The small confirmation on top of the page (native <dialog>: focus starts on Cancel; Esc or
// Cancel closes only this pop-up and keeps the note).
function ConfirmPlanDecision({ decision, busy, onCancel, onConfirm }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const ids = useId();
  const open = Boolean(decision);
  const copy = CONFIRM[decision] ?? CONFIRM.accepted;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) { dialog.showModal(); cancelRef.current?.focus(); }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="exit-dialog is-compact exit-confirm-dialog"
      aria-labelledby={`${ids}-title`}
      aria-describedby={`${ids}-text`}
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}
    >
      {open && (
        <>
          <h3 className="exit-dialog-title exit-confirm-title" id={`${ids}-title`}>{copy.title}</h3>
          <p className="exit-confirm-text" id={`${ids}-text`}>{copy.text}</p>
          <div className="exit-actions exit-actions-equal">
            <button type="button" className="secondary-button" ref={cancelRef} onClick={onCancel} disabled={busy}>Cancel</button>
            <button
              type="button"
              className={decision === 'accepted' ? 'primary-button' : 'secondary-button exit-danger'}
              onClick={onConfirm}
              disabled={busy}
            >
              {busy ? copy.busy : copy.action}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

export default function GraduationPlanDecision({ token, plan, onDecided, onConflict }) {
  const ids = useId();
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [formError, setFormError] = useState('');
  const [confirming, setConfirming] = useState(null); // 'accepted' | 'rejected' | null
  const [busy, setBusy] = useState(false);
  const noteRef = useRef(null);

  function checkNote() {
    const text = note.trim();
    if (!text) return 'Write a response note for the Advisor.';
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

  function cancelConfirm() {
    const decision = confirming;
    setConfirming(null);
    requestAnimationFrame(() => document.getElementById(`${ids}-${decision}`)?.focus());
  }

  async function decide() {
    const decision = confirming;
    setBusy(true);
    setFormError('');
    try {
      const result = await decideGraduationPlan(token, plan.id, { decision, note: note.trim() });
      setBusy(false);
      setConfirming(null);
      // A big win (plan accepted): celebrate once, only after the server confirmed.
      if (decision === 'accepted') celebrate();
      onDecided(result.plan, decision);
    } catch (error) {
      setBusy(false);
      setConfirming(null);
      // Keep the note. The field error goes next to the field; anything else above the buttons.
      const fieldError = error.response?.errors?.note;
      if (fieldError) {
        setNoteError(fieldError);
        noteRef.current?.focus();
      } else {
        setFormError(`Not saved: ${error.message}`);
      }
      // Already decided by another Coordinator: let the page reload the plan.
      if (error.status === 409) onConflict?.();
    }
  }

  return (
    <section className="gp-decision" aria-labelledby={`${ids}-title`}>
      <h3 className="gp-decision-title" id={`${ids}-title`}>Coordinator decision</h3>
      <p className="gp-decision-hint">
        Accepting confirms that the student can complete the remaining graduation requirements within one year.
        Rejecting returns the plan to its Advisor as a private draft to correct and resubmit.
      </p>

      {formError && <div className="notice error exit-form-error" role="alert">{formError}</div>}

      <div className="exit-decision-note">
        <label className="exit-row-label" htmlFor={`${ids}-note`}>Response note</label>
        <textarea
          id={`${ids}-note`}
          ref={noteRef}
          rows={3}
          value={note}
          maxLength={MAX_NOTE}
          disabled={busy || Boolean(confirming)}
          placeholder="e.g. All remaining courses fit within one year."
          onChange={(event) => { setNote(event.target.value); setNoteError(''); }}
          aria-invalid={Boolean(noteError)}
          aria-describedby={`${ids}-hint${noteError ? ` ${ids}-error` : ''}`}
        />
        <p className="exit-count" id={`${ids}-hint`}>
          Required for accept and reject. Shown to the Advisor · {note.trim().length} / {MAX_NOTE}
        </p>
        {noteError && <p className="exit-error" id={`${ids}-error`}>{noteError}</p>}
      </div>

      <div className="exit-actions exit-actions-equal gp-decision-actions">
        <button type="button" id={`${ids}-rejected`} className="secondary-button exit-danger" onClick={() => ask('rejected')} disabled={busy}>
          Reject
        </button>
        <button type="button" id={`${ids}-accepted`} className="primary-button" onClick={() => ask('accepted')} disabled={busy}>
          Accept
        </button>
      </div>

      <ConfirmPlanDecision decision={confirming} busy={busy} onCancel={cancelConfirm} onConfirm={decide} />
    </section>
  );
}
