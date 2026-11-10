import React, { useCallback, useEffect, useState } from 'react';
import { decideSlotChangeRequest, getSlotChangeAlternatives } from '../../api/slotChangeRequests.js';
import { capitalize, slotLabel } from './slotChangeFormat.js';

const MAX_NOTE_LENGTH = 500;

function seatsText(slot) {
  if (slot.remainingSeats === null || slot.remainingSeats === undefined) return '—';
  return `${slot.remainingSeats} of ${slot.maximumCapacity} left`;
}

// Req 47: compare the student's current slot with the available alternatives, their remaining
// seats and timetable clashes.
// Req 48: approve (choosing the exact replacement slot) or reject, with an optional response note.
function SlotChangeDecision({ token, request, onDecided }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(null); // 'approve' | 'reject' | null
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const load = useCallback(() => {
    setLoadError('');
    return getSlotChangeAlternatives(token, request.id)
      .then((result) => {
        setData(result);
        // A slot that just became full or clashing can no longer stay selected.
        setSelectedSlotId((current) =>
          result.alternatives.some((slot) => String(slot.slotId) === current && slot.canChoose) ? current : ''
        );
      })
      .catch((error) => setLoadError(error.message));
  }, [token, request.id]);

  useEffect(() => { load(); }, [load]);

  const selected = data?.alternatives.find((slot) => String(slot.slotId) === selectedSlotId) ?? null;

  async function submit(decision) {
    if (saving) return;
    setSaving(true);
    setSaveError('');
    try {
      const body = decision === 'approve'
        ? { decision, replacementSlotId: selectedSlotId, responseNote: note }
        : { decision, responseNote: note };
      const result = await decideSlotChangeRequest(token, request.id, body);
      setConfirming(null);
      onDecided(result);
    } catch (error) {
      // Keep the note and the choice; refresh seats and clashes in case they changed.
      setSaveError(error.message);
      setConfirming(null);
      load();
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="slot-change-panel slot-change-decision" aria-labelledby="slot-change-decision-heading">
      <h4 id="slot-change-decision-heading">Compare and decide</h4>

      {!data && !loadError && (
        <div className="slot-change-skeleton" aria-hidden="true"><span /><span /><span /></div>
      )}
      {loadError && (
        <div className="notice error slot-change-error" role="alert">
          <span>The alternatives could not be loaded. {loadError}</span>
          <button type="button" className="text-button" onClick={load}>Retry</button>
        </div>
      )}

      {data && (
        <>
          {!data.canDecide && (
            <div className="notice" role="status"><strong>This request cannot be decided.</strong> {data.blockedReason}</div>
          )}

          <p className="section-hint">
            Choose the exact replacement {request.componentType} for {request.course?.code}. Full slots and slots that clash
            with the student&apos;s other classes cannot be chosen.
          </p>
          {request.preferenceNote && (
            <blockquote className="slot-change-quote">
              <span className="slot-change-quote-label">The student wrote</span>
              {request.preferenceNote}
            </blockquote>
          )}

          <fieldset className="slot-change-compare" disabled={!data.canDecide || saving}>
            <legend className="visually-hidden">Replacement slot</legend>
            <div className="table-wrap">
              <table className="student-table slot-change-table slot-change-cards slot-change-compare-table">
                <thead>
                  <tr>
                    <th scope="col"><span className="visually-hidden">Choose</span></th>
                    <th scope="col">Group</th>
                    <th scope="col">Day and time</th>
                    <th scope="col">Room</th>
                    <th scope="col">Seats</th>
                    <th scope="col">Timetable</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="is-current">
                    <td data-label="Choose"><span className="slot-change-tag">Current</span></td>
                    <td data-label="Group"><strong>{capitalize(data.current.type)} {data.current.groupNumber}</strong></td>
                    <td data-label="Day and time">{data.current.day} {data.current.startTime}–{data.current.endTime}</td>
                    <td data-label="Room">{data.current.room}</td>
                    <td data-label="Seats">{seatsText(data.current)}</td>
                    <td data-label="Timetable"><span className="slot-change-muted">Student&apos;s current slot</span></td>
                  </tr>
                  {data.alternatives.map((slot) => {
                    const id = String(slot.slotId);
                    const inputId = `slot-change-option-${id}`;
                    return (
                      <tr key={id} className={`${selectedSlotId === id ? 'is-selected' : ''} ${slot.canChoose ? '' : 'is-unavailable'}`}>
                        <td data-label="Choose">
                          <input
                            id={inputId}
                            type="radio"
                            name="replacement-slot"
                            value={id}
                            checked={selectedSlotId === id}
                            disabled={!slot.canChoose}
                            onChange={() => { setSelectedSlotId(id); setSaveError(''); }}
                            aria-describedby={`${inputId}-status`}
                          />
                        </td>
                        <td data-label="Group">
                          <label htmlFor={inputId}><strong>{capitalize(slot.type)} {slot.groupNumber}</strong></label>
                        </td>
                        <td data-label="Day and time">{slot.day} {slot.startTime}–{slot.endTime}</td>
                        <td data-label="Room">{slot.room}</td>
                        <td data-label="Seats">{slot.isFull ? <strong className="slot-change-bad">Full</strong> : seatsText(slot)}</td>
                        <td data-label="Timetable" id={`${inputId}-status`}>
                          {slot.clashes.length === 0
                            ? <span className="slot-change-good">No clash</span>
                            : <span className="slot-change-bad">Clashes with {slot.clashes.join('; ')}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {data.alternatives.length === 0 && (
              <p className="empty-state">This course has no other {request.componentType} groups to move the student to. You can still reject the request.</p>
            )}

            <label className="field note-field">
              <span>Response note <em className="slot-change-optional">Optional</em></span>
              <textarea
                rows={3}
                maxLength={MAX_NOTE_LENGTH}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="For example: Moved you to the Wednesday group you asked for."
              />
              <small>{note.length}/{MAX_NOTE_LENGTH} characters. The student sees this note.</small>
            </label>

            {saveError && <div className="notice error" role="alert">Not saved — {saveError}</div>}

            {confirming === 'approve' && selected && (
              <div className="slot-change-confirm-box" role="alertdialog" aria-label="Confirm approval">
                <p>
                  Move <strong>{request.student?.fullName}</strong> from <strong>{slotLabel(data.current)}</strong> to{' '}
                  <strong>{slotLabel(selected)}</strong>? Seats and clashes are checked again when you confirm.
                </p>
                <div className="slot-change-button-row">
                  <button type="button" className="primary-button" onClick={() => submit('approve')} disabled={saving}>
                    {saving ? 'Approving…' : 'Confirm approval'}
                  </button>
                  <button type="button" className="secondary-button" onClick={() => setConfirming(null)} disabled={saving}>Cancel</button>
                </div>
              </div>
            )}

            {confirming === 'reject' && (
              <div className="slot-change-confirm-box is-reject" role="alertdialog" aria-label="Confirm rejection">
                <p>Reject this request? The student keeps <strong>{slotLabel(data.current)}</strong>.</p>
                <div className="slot-change-button-row">
                  <button type="button" className="danger-button" onClick={() => submit('reject')} disabled={saving}>
                    {saving ? 'Rejecting…' : 'Confirm rejection'}
                  </button>
                  <button type="button" className="secondary-button" onClick={() => setConfirming(null)} disabled={saving}>Cancel</button>
                </div>
              </div>
            )}

            {!confirming && (
              <div className="slot-change-button-row slot-change-decision-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={!selected || !data.canDecide}
                  onClick={() => { setSaveError(''); setConfirming('approve'); }}
                >
                  {selected ? `Approve and move to ${capitalize(selected.type)} ${selected.groupNumber}` : 'Choose a slot to approve'}
                </button>
                <button
                  type="button"
                  className="danger-button"
                  disabled={!data.canDecide}
                  onClick={() => { setSaveError(''); setConfirming('reject'); }}
                >
                  Reject request
                </button>
              </div>
            )}
          </fieldset>
        </>
      )}
    </section>
  );
}

export default SlotChangeDecision;
