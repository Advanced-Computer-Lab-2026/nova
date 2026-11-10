import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createSlotChangeRequest,
  getMySlotChangeOptions,
  getMySlotChangeRequests,
  withdrawSlotChangeRequest
} from '../../api/slotChangeRequests.js';
import { capitalize, EMPTY, formatDate, slotLabel, statusPillClass } from './slotChangeFormat.js';
import './slotChange.css';

const MAX_NOTE_LENGTH = 500;
const EMPTY_FORM = { courseId: '', slotId: '', preferenceNote: '' };

function SkeletonRows({ count = 3 }) {
  return (
    <div className="slot-change-skeleton" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => <span key={index} />)}
    </div>
  );
}

function ErrorNotice({ message, onRetry }) {
  return (
    <div className="notice error slot-change-error" role="alert">
      <span>{message}</span>
      {onRetry && <button type="button" className="text-button" onClick={onRetry}>Retry</button>}
    </div>
  );
}

// Req 41: what the Advisor or Coordinator answered, including any approved replacement slot.
function ResponseCell({ request }) {
  if (request.status === 'pending') {
    return <span className="slot-change-muted">Waiting for your Advisor or Coordinator.</span>;
  }
  if (request.status === 'withdrawn') {
    return <span className="slot-change-muted">You withdrew this request on {formatDate(request.withdrawnAt)}.</span>;
  }
  const { response } = request;
  if (!response) return EMPTY;
  return (
    <div className="slot-change-response">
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
    <section className="auth-card slot-change">
      <p className="eyebrow">Advising</p>
      <h1>Slot-change requests</h1>
      <p className="subheading">
        Ask your Advisor to change one lecture, tutorial or lab slot of your schedule while it is ready for your review.
      </p>

      <section className="dashboard-section" aria-labelledby="slot-change-new">
        <h2 id="slot-change-new">Request a change</h2>

        {!options && !optionsError && <SkeletonRows count={3} />}
        {optionsError && <ErrorNotice message={`Your schedule could not be loaded. ${optionsError}`} onRetry={loadOptions} />}

        {options && !options.canRequest && (
          <div className="notice" role="status">
            <strong>Requests are closed.</strong> {options.reason}
          </div>
        )}

        {options?.canRequest && (
          <form className="slot-change-form" onSubmit={handleSubmit} noValidate>
            <p className="section-hint">
              {options.schedule.term && <>Term: {capitalize(options.schedule.term.season)} {options.schedule.term.academicYear}. </>}
              Requests close on <strong>{formatDate(options.deadline)}</strong>.
            </p>

            <label className="field">
              <span>Course <em className="slot-change-required">Required</em></span>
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
              {fieldErrors.courseId && <small id="slot-change-course-error" className="slot-change-field-error">{fieldErrors.courseId}</small>}
            </label>

            <label className="field">
              <span>Slot to change <em className="slot-change-required">Required</em></span>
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
              {fieldErrors.slotId && <small id="slot-change-slot-error" className="slot-change-field-error">{fieldErrors.slotId}</small>}
              {selectedCourse?.slots.some((slot) => slot.hasPendingRequest) && (
                <small>Slots marked “request pending” already have a request waiting for an answer.</small>
              )}
            </label>

            <label className="field note-field">
              <span>Preference note <em className="slot-change-optional">Optional</em></span>
              <textarea
                rows={3}
                maxLength={MAX_NOTE_LENGTH}
                value={form.preferenceNote}
                onChange={(event) => updateForm({ preferenceNote: event.target.value })}
                placeholder="For example: I would prefer group T4, or any Wednesday slot."
                disabled={submitting}
              />
              <small>{form.preferenceNote.length}/{MAX_NOTE_LENGTH} characters. You cannot change the slot yourself; your Advisor decides.</small>
            </label>

            {formError && <div className="notice error" role="alert">Not submitted — {formError}</div>}
            {formMessage && <div className="notice success" role="status">{formMessage}</div>}

            <button className="primary-button slot-change-submit" type="submit" disabled={submitting}>
              {submitting ? 'Submitting…' : 'Submit request'}
            </button>
          </form>
        )}
      </section>

      <section className="dashboard-section" aria-labelledby="slot-change-mine">
        <h2 id="slot-change-mine">
          My requests
          {requests && <span className="count-pill">{requests.filter((item) => item.status === 'pending').length} pending</span>}
        </h2>

        {!requests && !requestsError && <SkeletonRows count={4} />}
        {requestsError && <ErrorNotice message={`Your requests could not be loaded. ${requestsError}`} onRetry={loadRequests} />}
        {listMessage && <div className="notice success" role="status">{listMessage}</div>}
        {listActionError && <div className="notice error" role="alert">{listActionError}</div>}

        {requests && requests.length === 0 && (
          <p className="empty-state">
            You have not made any slot-change requests yet.
            {options?.canRequest ? ' Use the form above to ask for one.' : ''}
          </p>
        )}

        {requests && requests.length > 0 && (
          <div className="table-wrap">
            <table className="student-table slot-change-table slot-change-cards">
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col">Current slot</th>
                  <th scope="col">Your note</th>
                  <th scope="col">Status</th>
                  <th scope="col">Response</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => (
                  <tr key={request.id}>
                    <td data-label="Course">
                      <strong>{request.course?.code ?? EMPTY}</strong>
                      <small>{request.course?.name}</small>
                    </td>
                    <td data-label="Current slot">
                      {slotLabel(request.currentSlot)}
                      <small>Submitted {formatDate(request.submittedAt)}</small>
                    </td>
                    <td data-label="Your note">{request.preferenceNote || <span className="slot-change-muted">No note</span>}</td>
                    <td data-label="Status"><span className={statusPillClass(request.status)}>{request.statusLabel}</span></td>
                    <td data-label="Response"><ResponseCell request={request} /></td>
                    <td className="slot-change-actions">
                      {request.status === 'pending' && confirmingId !== request.id && (
                        <button type="button" className="text-button" onClick={() => { setConfirmingId(request.id); setListMessage(''); setListActionError(''); }}>
                          Withdraw
                        </button>
                      )}
                      {request.status === 'pending' && confirmingId === request.id && (
                        <div className="slot-change-confirm" role="group" aria-label="Confirm withdrawal">
                          <span>Withdraw this request?</span>
                          <button type="button" className="danger-button slot-change-small-button" disabled={withdrawingId === request.id} onClick={() => handleWithdraw(request.id)}>
                            {withdrawingId === request.id ? 'Withdrawing…' : 'Yes, withdraw'}
                          </button>
                          <button type="button" className="secondary-button slot-change-small-button" disabled={withdrawingId === request.id} onClick={() => setConfirmingId(null)}>
                            Keep it
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}

export default MySlotChangeRequests;
