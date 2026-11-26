import React, { useCallback, useEffect, useRef, useState } from 'react';
import { reopenSchedule } from '../../api/advisingDrafts.js';
import { ConfirmDialog } from '../pageKit.jsx';
import { WorkflowStepper } from './DraftWorkflowPanel.jsx';
import '../pageKit.css';
import './draftWorkflow.css';

const MAX_REASON = 1000;

// Req 82: shown to Advisors and Coordinators under a processed advising schedule. Reopening needs a
// reason and puts the schedule back to Draft, hidden from the student until it is ready again.
export default function ReopenSchedulePanel({ token, schedule, onReopened }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reasonRef = useRef(null);

  // The shared dialog closes itself on Escape and on a click outside it.
  const close = useCallback(() => setOpen(false), []);

  // The shared dialog focuses Cancel first; the reason box takes focus right after it.
  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => reasonRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [open]);

  function start() { setReason(''); setError(''); setOpen(true); }

  async function reopen(event) {
    event?.preventDefault();
    if (!reason.trim()) { setError('Write the reason for reopening this schedule.'); reasonRef.current?.focus(); return; }
    setBusy(true);
    setError('');
    try {
      const response = await reopenSchedule(token, schedule.id, reason.trim());
      setOpen(false);
      onReopened(response.message);
    } catch (reopenError) {
      setError(reopenError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="draft-panel" aria-label="Processed schedule">
      <header>
        <div>
          <h3>Processed schedule</h3>
          <p className="draft-muted">This schedule is final. To change it, reopen it with a reason. It goes back to Draft and {schedule.student.fullName} cannot see it until you mark it Ready for Student Review again.</p>
        </div>
        <button type="button" className="secondary-button reopen-button" onClick={start}>Reopen schedule</button>
      </header>

      <WorkflowStepper status={schedule.status} />

      {open && (
        <ConfirmDialog title="Reopen this schedule?" confirmLabel="Reopen schedule" busyLabel="Reopening…" busy={busy} tone="primary" onConfirm={reopen} onCancel={close}>
          The schedule goes back to Draft and is hidden from {schedule.student.fullName} until it is completed, validated and marked Ready for Student Review again.
          <label className={error ? 'reopen-field has-error' : 'reopen-field'} htmlFor="reopen-reason">
            <span>Reason for reopening <span aria-hidden="true">*</span></span>
            <textarea
              id="reopen-reason" ref={reasonRef} rows={4} maxLength={MAX_REASON} required value={reason}
              onChange={(event) => { setReason(event.target.value); if (error) setError(''); }}
              placeholder="e.g. Student failed MATH 203 in the makeup and needs a repeated course."
              aria-invalid={Boolean(error)} aria-describedby={error ? 'reopen-reason-count reopen-reason-error' : 'reopen-reason-count'}
            />
            <span id="reopen-reason-count" className="reopen-count">{reason.length} / {MAX_REASON}</span>
            {error && <span id="reopen-reason-error" className="kit-field-error" role="alert">{error}</span>}
          </label>
        </ConfirmDialog>
      )}
    </section>
  );
}
