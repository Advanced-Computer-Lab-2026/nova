import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createSlotChangeRequest,
  getMySlotChangeOptions,
  getMySlotChangeRequests,
  withdrawSlotChangeRequest
} from '../../api/slotChangeRequests.js';
import { capitalize, EMPTY, formatDate, slotLabel, statusTone } from './slotChangeFormat.js';
import { BusyButton, EmptyState, Pill, Skeleton } from '../pageKit.jsx';
import '../pageKit.css';
import './slotChange.css';

const MAX_NOTE_LENGTH = 500;
const EMPTY_FORM = { courseId: '', slotId: '', preferenceNote: '' };

function SkeletonRows({ count = 3 }) {
  return <Skeleton lines={count} label="Loading" />;
}

function ErrorNotice({ message, onRetry }) {
  return (
    <div className="notice error sc-error" role="alert">
      <span>{message}</span>
      {onRetry && <button type="button" className="secondary-button" onClick={onRetry}>Try again</button>}
    </div>
  );
}

// The 3-dot progress line of a request: Sent → In review → Decided (or Withdrawn).
export function RequestProgress({ status }) {
  const decided = status === 'approved' || status === 'rejected';
  const withdrawn = status === 'withdrawn';
  const steps = [
    { label: 'Sent', lit: true },
    { label: 'In review', lit: status === 'pending' || decided },
    { label: withdrawn ? 'Withdrawn' : 'Decided', lit: decided || withdrawn, tone: status === 'rejected' ? 'is-bad' : withdrawn ? 'is-off no-line' : '' }
  ];
  return (
    <ol className="sc-progress" aria-label="Request progress">
      {steps.map((step) => (
        <li key={step.label} className={`${step.lit ? 'is-lit' : ''} ${step.tone ?? ''}`}>
          <span className="sc-dot" aria-hidden="true" />
          <span>{step.label}{!step.lit && <span className="visually-hidden"> (not yet)</span>}</span>
        </li>
      ))}
    </ol>
  );
}

// Req 41: what the Advisor or Coordinator answered, including any approved replacement slot.
function ResponseCell({ request }) {
  if (request.status === 'pending') {
    return <span className="sc-muted">Waiting for your Advisor or Coordinator.</span>;
  }
  if (request.status === 'withdrawn') {
    return <span className="sc-muted">You withdrew this request on {formatDate(request.withdrawnAt)}.</span>;
  }
  const { response } = request;
  if (!response) return EMPTY;
  return (
    <div className="sc-response">
      {request.status === 'approved' && response.replacementSlot && (
        <p><strong>New slot:</strong> {slotLabel(response.replacementSlot)}</p>
      )}
      {response.note && <p>“{response.note}”</p>}
      <small>
        {response.respondedBy ? `${response.respondedBy.fullName} · ` : ''}{formatDate(response.respondedAt)}
      </small>
    </div>
  );
}

// Reqs 40, 41, 42: an Advising Student requests a change to one slot of their completed
// schedule, follows their requests and withdraws a pending one.
function MySlotChangeRequests({ session }) {
  const { token } = session;
  const [options, setOptions] = useState(null);
  const [optionsError, setOptionsError] = useState('');
  const [requests, setRequests] = useState(null);
  const [requestsError, setRequestsError] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formMessage, setFormMessage] = useState('');
  const [confirmingId, setConfirmingId] = useState(null);
  const [withdrawingId, setWithdrawingId] = useState(null);
  const [listMessage, setListMessage] = useState('');
  const [listActionError, setListActionError] = useState('');

  const loadOptions = useCallback(() => {
    setOptionsError('');
    return getMySlotChangeOptions(token)
      .then(setOptions)
      .catch((error) => setOptionsError(error.message));
  }, [token]);

  const loadRequests = useCallback(() => {
    setRequestsError('');
    return getMySlotChangeRequests(token)
      .then((result) => setRequests(result.requests))
      .catch((error) => setRequestsError(error.message));
  }, [token]);

  useEffect(() => {
    loadOptions();
    loadRequests();
  }, [loadOptions, loadRequests]);

  const courses = options?.schedule?.courses ?? [];
  const selectedCourse = useMemo(
    () => courses.find((course) => String(course.courseId) === form.courseId) ?? null,
    [courses, form.courseId]
  );

  function updateForm(changes) {
    setForm((current) => ({ ...current, ...changes }));
    setFormError('');
    setFormMessage('');
    setFieldErrors((current) => {
      const next = { ...current };
      Object.keys(changes).forEach((key) => delete next[key]);
      return next;
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    const missing = {};
    if (!form.courseId) missing.courseId = 'Choose the course of the slot you want to change.';
    if (!form.slotId) missing.slotId = 'Choose the slot you want to change.';
    if (Object.keys(missing).length > 0) {
      setFieldErrors(missing);
      return;
    }
    setSubmitting(true);
    setFormError('');
    setFormMessage('');
    try {
      const result = await createSlotChangeRequest(token, {
        courseId: form.courseId,
        slotId: form.slotId,
        preferenceNote: form.preferenceNote
      });
      setForm(EMPTY_FORM);
      setFormMessage(result.message);
      setRequests((current) => [result.request, ...(current ?? [])]);
      loadOptions();
    } catch (error) {
      // The typed values stay in the form so the student can try again.
      setFormError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWithdraw(id) {
    setWithdrawingId(id);
    setListMessage('');
    setListActionError('');
    try {
      const result = await withdrawSlotChangeRequest(token, id);
      setRequests((current) => current.map((item) => (item.id === id ? result.request : item)));
      setListMessage(result.message);
      setConfirmingId(null);
      loadOptions();
    } catch (error) {
      setListActionError(error.message);
      loadRequests();
    } finally {
      setWithdrawingId(null);
    }
  }

  return (
    <div className="kit-page slot-change">
      <header className="kit-header">
        <div>
          <p className="eyebrow">Advising</p>
          <h1>Slot-change requests</h1>
          <p className="kit-hint">
            Ask your Advisor to change one lecture, tutorial or lab slot of your schedule while it is ready for your review.
          </p>
        </div>
      </header>

      <section className="kit-card" aria-labelledby="slot-change-new">
        <div className="kit-card-heading"><h2 id="slot-change-new">Request a change</h2></div>

        {!options && !optionsError && <SkeletonRows count={3} />}
        {optionsError && <ErrorNotice message={`Your schedule could not be loaded. ${optionsError}`} onRetry={loadOptions} />}

        {options && !options.canRequest && (
          <div className="notice" role="status">
            <strong>Requests are closed.</strong> {options.reason}
          </div>
        )}

        {options?.canRequest && (
          <form className="sc-form" onSubmit={handleSubmit} noValidate>
            <p className="kit-hint sc-muted">
              {options.schedule.term && <>Term: {capitalize(options.schedule.term.season)} {options.schedule.term.academicYear}. </>}
              Requests close on <strong>{formatDate(options.deadline)}</strong>.
            </p>

            <label className="kit-field">
              <span className="sc-field-label">Course <em className="sc-tag is-required">Required</em></span>
              <select
                value={form.courseId}
                onChange={(event) => updateForm({ courseId: event.target.value, slotId: '' })}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.courseId)}
                aria-describedby={fieldErrors.courseId ? 'slot-change-course-error' : undefined}
              >
                <option value="">Choose a course</option>
                {courses.map((course) => (
                  <option key={course.courseId} value={course.courseId}>{course.code} — {course.name}</option>
                ))}
              </select>
              {fieldErrors.courseId && <small id="slot-change-course-error" className="sc-field-error">{fieldErrors.courseId}</small>}
            </label>

            <label className="kit-field">
              <span className="sc-field-label">Slot to change <em className="sc-tag is-required">Required</em></span>
              <select
                value={form.slotId}
                onChange={(event) => updateForm({ slotId: event.target.value })}
                disabled={!selectedCourse || submitting}
                aria-invalid={Boolean(fieldErrors.slotId)}
                aria-describedby={fieldErrors.slotId ? 'slot-change-slot-error' : undefined}
              >
                <option value="">{selectedCourse ? 'Choose the slot' : 'Choose a course first'}</option>
                {selectedCourse?.slots.map((slot) => (
                  <option key={slot.slotId} value={slot.slotId} disabled={slot.hasPendingRequest}>
                    {slotLabel(slot)}{slot.hasPendingRequest ? ' (request pending)' : ''}
                  </option>
                ))}
              </select>
              {fieldErrors.slotId && <small id="slot-change-slot-error" className="sc-field-error">{fieldErrors.slotId}</small>}
              {selectedCourse?.slots.some((slot) => slot.hasPendingRequest) && (
                <small className="sc-help">Slots marked “request pending” already have a request waiting for an answer.</small>
              )}
            </label>

            <label className="kit-field">
              <span className="sc-field-label">Preference note <em className="sc-tag is-optional">Optional</em></span>
              <textarea
                rows={3}
                maxLength={MAX_NOTE_LENGTH}
                value={form.preferenceNote}
                onChange={(event) => updateForm({ preferenceNote: event.target.value })}
                placeholder="For example: I would prefer group T4, or any Wednesday slot."
                disabled={submitting}
              />
              <small className="sc-help">{form.preferenceNote.length}/{MAX_NOTE_LENGTH} characters. You cannot change the slot yourself; your Advisor decides.</small>
            </label>

            {formError && <div className="notice error" role="alert">Not submitted — {formError}</div>}
            {formMessage && <div className="notice success" role="status">{formMessage}</div>}

            <div>
              <BusyButton type="submit" busy={submitting} busyLabel="Submitting…">Submit request</BusyButton>
            </div>
          </form>
        )}
      </section>

      <section className="kit-card" aria-labelledby="slot-change-mine">
        <div className="kit-card-heading">
          <div className="sc-heading">
            <h2 id="slot-change-mine">My requests</h2>
            {requests && <span className="sc-count">{requests.filter((item) => item.status === 'pending').length} pending</span>}
          </div>
        </div>

        {!requests && !requestsError && <SkeletonRows count={4} />}
        {requestsError && <ErrorNotice message={`Your requests could not be loaded. ${requestsError}`} onRetry={loadRequests} />}
        {listMessage && <div className="notice success" role="status">{listMessage}</div>}
        {listActionError && <div className="notice error" role="alert">{listActionError}</div>}

        {requests && requests.length === 0 && (
          <EmptyState title="No requests yet">
            You have not made any slot-change requests yet.
            {options?.canRequest ? ' Use the form above to ask for one.' : ''}
          </EmptyState>
        )}

        {requests && requests.length > 0 && (
          <ul className="sc-cards">
            {requests.map((request) => (
              <li key={request.id} className="sc-card">
                <div className="sc-card-head">
                  <div>
                    <h3>{request.course?.code ?? EMPTY} {request.course?.name && <>· {request.course.name}</>}</h3>
                    <small>Submitted {formatDate(request.submittedAt)}</small>
                  </div>
                  <Pill tone={statusTone(request.status)}>{request.statusLabel}</Pill>
                </div>
                <RequestProgress status={request.status} />
                <dl className="sc-card-facts">
                  <div><dt>Current slot</dt><dd>{slotLabel(request.currentSlot)}</dd></div>
                  <div><dt>Your note</dt><dd>{request.preferenceNote || <span className="sc-muted">No note</span>}</dd></div>
                </dl>
                <ResponseCell request={request} />
                {request.status === 'pending' && (
                  <div className="sc-card-actions">
                    {confirmingId !== request.id && (
                      <button type="button" className="danger-button" onClick={() => { setConfirmingId(request.id); setListMessage(''); setListActionError(''); }}>
                        Withdraw
                      </button>
                    )}
                    {confirmingId === request.id && (
                      <div className="sc-confirm" role="group" aria-label="Confirm withdrawal">
                        <span>Withdraw this request?</span>
                        <button type="button" className="secondary-button" disabled={withdrawingId === request.id} onClick={() => setConfirmingId(null)}>
                          Keep it
                        </button>
                        <BusyButton type="button" className="danger-button" busy={withdrawingId === request.id} busyLabel="Withdrawing…" onClick={() => handleWithdraw(request.id)}>
                          Yes, withdraw
                        </BusyButton>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default MySlotChangeRequests;
