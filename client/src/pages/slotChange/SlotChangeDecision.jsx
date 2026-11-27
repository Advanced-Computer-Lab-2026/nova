import React, { useCallback, useEffect, useState } from 'react';
import { decideSlotChangeRequest, getSlotChangeAlternatives } from '../../api/slotChangeRequests.js';
import { capitalize, slotLabel } from './slotChangeFormat.js';
import { BusyButton, EmptyState, Skeleton } from '../pageKit.jsx';

const WEEK = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

// A one-slot week strip: the slot's day lights up with its time.
function MiniSchedule({ title, slot, isCurrent }) {
  if (!slot) {
    return (
      <div className="sc-mini is-target is-empty">
        <h4>{title}</h4>
        <p>Choose a replacement slot below to compare it here.</p>
      </div>
    );
  }
  return (
    <div className={`sc-mini ${isCurrent ? '' : 'is-target'}`}>
      <h4>{title}</h4>
      <strong>{capitalize(slot.type)} {slot.groupNumber} · {slot.room}</strong>
      <ol className="sc-week" aria-label={`${slot.day} ${slot.startTime}–${slot.endTime}`}>
        {WEEK.map((day) => (
          <li key={day} className={day === slot.day ? `is-on${isCurrent ? ' is-current' : ''}` : undefined} aria-hidden={day === slot.day ? undefined : 'true'}>
            {day.slice(0, 3)}
            {day === slot.day && <span>{slot.startTime}–{slot.endTime}</span>}
          </li>
        ))}
      </ol>
      <p>Seats: {seatsText(slot)}</p>
    </div>
  );
}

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
    <section className="sc-panel sc-decision" aria-labelledby="slot-change-decision-heading">
      <h3 id="slot-change-decision-heading">Compare and decide</h3>

      {!data && !loadError && <Skeleton lines={4} label="Loading the alternatives" />}
      {loadError && (
        <div className="notice error sc-error" role="alert">
          <span>The alternatives could not be loaded. {loadError}</span>
          <button type="button" className="secondary-button" onClick={load}>Try again</button>
        </div>
      )}

      {data && (
        <>
          {!data.canDecide && (
            <div className="notice" role="status"><strong>This request cannot be decided.</strong> {data.blockedReason}</div>
          )}

          <p className="sc-subtitle">
            Choose the exact replacement {request.componentType} for {request.course?.code}. Full slots and slots that clash
            with the student&apos;s other classes cannot be chosen.
          </p>
          {request.preferenceNote && (
            <blockquote className="sc-quote">
              <span className="sc-quote-label">The student wrote</span>
              {request.preferenceNote}
            </blockquote>
          )}

          <div className="sc-compare">
            <MiniSchedule title="Current slot" slot={data.current} isCurrent />
            <span className="sc-arrow" aria-hidden="true">→</span>
            <MiniSchedule title="Replacement" slot={selected} />
          </div>

          <fieldset disabled={!data.canDecide || saving}>
            <legend className="visually-hidden">Replacement slot</legend>
            {data.alternatives.length > 0 ? (
              <ul className="sc-options">
                {data.alternatives.map((slot) => {
                  const id = String(slot.slotId);
                  const inputId = `slot-change-option-${id}`;
                  return (
                    <li key={id} className={`sc-option ${selectedSlotId === id ? 'is-selected' : ''} ${slot.canChoose ? '' : 'is-unavailable'}`}>
                      <label htmlFor={inputId}>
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
                        <span>
                          <strong>{capitalize(slot.type)} {slot.groupNumber}</strong>
                          <small>{slot.day} {slot.startTime}–{slot.endTime} · {slot.room}</small>
                        </span>
                        <span className="sc-option-status" id={`${inputId}-status`}>
                          <span>{slot.isFull ? <strong className="sc-bad">Full</strong> : seatsText(slot)}</span>
                          {slot.clashes.length === 0
                            ? <span className="sc-good">No clash</span>
                            : <span className="sc-bad">Clashes with {slot.clashes.join('; ')}</span>}
                          {slot.groupConflict && <span className="sc-bad">Would assign a second {slot.type} group</span>}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title="No other groups">This course has no other {request.componentType} groups to move the student to. You can still reject the request.</EmptyState>
            )}

            <label className="kit-field">
              <span className="sc-field-label">Response note <em className="sc-tag is-optional">Optional</em></span>
              <textarea
                rows={3}
                maxLength={MAX_NOTE_LENGTH}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="For example: Moved you to the Wednesday group you asked for."
              />
              <small className="sc-help">{note.length}/{MAX_NOTE_LENGTH} characters. The student sees this note.</small>
            </label>

            {saveError && <div className="notice error" role="alert">Not saved — {saveError}</div>}

            {confirming === 'approve' && selected && (
              <div className="sc-confirm-box" role="alertdialog" aria-label="Confirm approval">
                <p>
                  Move <strong>{request.student?.fullName}</strong> from <strong>{slotLabel(data.current)}</strong> to{' '}
                  <strong>{slotLabel(selected)}</strong>? Seats and clashes are checked again when you confirm.
                </p>
                <div className="sc-buttons">
                  <button type="button" className="secondary-button" onClick={() => setConfirming(null)} disabled={saving}>Cancel</button>
                  <BusyButton type="button" busy={saving} busyLabel="Approving…" onClick={() => submit('approve')}>Confirm approval</BusyButton>
                </div>
              </div>
            )}

            {confirming === 'reject' && (
              <div className="sc-confirm-box is-reject" role="alertdialog" aria-label="Confirm rejection">
                <p>Reject this request? The student keeps <strong>{slotLabel(data.current)}</strong>.</p>
                <div className="sc-buttons">
                  <button type="button" className="secondary-button" onClick={() => setConfirming(null)} disabled={saving}>Cancel</button>
                  <BusyButton type="button" className="danger-button" busy={saving} busyLabel="Rejecting…" onClick={() => submit('reject')}>Confirm rejection</BusyButton>
                </div>
              </div>
            )}

            {!confirming && (
              <div className="sc-buttons sc-decision-actions">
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
