import React, { useEffect, useRef, useState } from 'react';
import { reopenSchedule } from '../../api/advisingDrafts.js';
import { BusyButton } from '../pageKit.jsx';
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

  useEffect(() => {
    if (!open) return undefined;
    reasonRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape' && !busy) setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy]);

  function start() { setReason(''); setError(''); setOpen(true); }

  async function reopen(event) {
    event.preventDefault();
    if (!reason.trim()) { setError('Write the reason for reopening this schedule.'); return; }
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

      {open && (
        <div className="kit-dialog-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget && !busy) setOpen(false); }}>
          <form className="kit-dialog reopen-dialog" role="dialog" aria-modal="true" aria-labelledby="reopen-title" onSubmit={reopen}>
            <h2 id="reopen-title">Reopen this schedule?</h2>
            <p className="draft-muted">The schedule goes back to Draft and is hidden from {schedule.student.fullName} until it is completed, validated and marked Ready for Student Review again.</p>
            <label htmlFor="reopen-reason">Reason for reopening <span aria-hidden="true">*</span></label>
            <textarea
              id="reopen-reason" ref={reasonRef} rows={4} maxLength={MAX_REASON} required value={reason}
              onChange={(event) => { setReason(event.target.value); if (error) setError(''); }}
              placeholder="e.g. Student failed MATH 203 in the makeup and needs a repeated course."
              aria-invalid={Boolean(error)} aria-describedby="reopen-reason-count"
            />
            <span id="reopen-reason-count" className="reopen-count">{reason.length} / {MAX_REASON}</span>
            {error && <div className="notice error" role="alert">{error}</div>}
            <div className="kit-actions">
              <button type="button" className="secondary-button" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
              <BusyButton type="submit" className="primary-button" busy={busy} busyLabel="Reopening…">Reopen schedule</BusyButton>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
