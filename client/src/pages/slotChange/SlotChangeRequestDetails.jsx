import React, { useCallback, useEffect, useState } from 'react';
import { getSlotChangeRequest } from '../../api/slotChangeRequests.js';
import SlotChangeDecision from './SlotChangeDecision.jsx';
import { capitalize, EMPTY, formatDate, slotLabel, statusPillClass } from './slotChangeFormat.js';

function DetailsSkeleton() {
  return (
    <div className="slot-change-skeleton" aria-hidden="true">
      <span style={{ height: 32, width: '45%' }} />
      <span style={{ height: 120 }} />
      <span style={{ height: 120 }} />
    </div>
  );
}

// Req 46: the details of one slot-change request, opened from the search or filter results.
function SlotChangeRequestDetails({ token, requestId, onBack }) {
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(() => {
    setError('');
    return getSlotChangeRequest(token, requestId)
      .then((result) => setRequest(result.request))
      .catch((fetchError) => setError(fetchError.message));
  }, [token, requestId]);

  useEffect(() => {
    setRequest(null);
    setMessage('');
    load();
  }, [load]);

  // Req 48: after a decision, show the saved result (only after the server confirmed it).
  function handleDecided(result) {
    setRequest(result.request);
    setMessage(result.message);
  }

  return (
    <div>
      <button type="button" className="secondary-button slot-change-back" onClick={onBack}>
        <span aria-hidden="true">←</span> Back to results
      </button>

      {!request && !error && <DetailsSkeleton />}
      {error && (
        <div className="notice error slot-change-error" role="alert">
          <span>This request could not be loaded. {error}</span>
          <button type="button" className="text-button" onClick={load}>Retry</button>
        </div>
      )}

      {message && <div className="notice success" role="status">{message}</div>}

      {request && (
        <>
          <div className="slot-change-details-heading">
            <h3>{request.student?.fullName ?? EMPTY} · {request.course?.code ?? EMPTY} {capitalize(request.componentType)}</h3>
            <span className={statusPillClass(request.status)}>{request.statusLabel}</span>
          </div>
          <p className="slot-change-subtitle">
            Submitted {formatDate(request.submittedAt)}
            {request.term && <> · {capitalize(request.term.season)} {request.term.academicYear}</>}
          </p>

          <div className="slot-change-panels">
            <section className="slot-change-panel" aria-labelledby="slot-change-request-heading">
              <h4 id="slot-change-request-heading">Request</h4>
              <dl className="slot-change-dl">
                <dt>Course</dt><dd>{request.course ? `${request.course.code} — ${request.course.name}` : EMPTY}</dd>
                <dt>Component</dt><dd>{capitalize(request.componentType)}</dd>
                <dt>Current slot</dt><dd>{slotLabel(request.currentSlot)}</dd>
                <dt>Preference note</dt>
                <dd>{request.preferenceNote ? <blockquote className="slot-change-quote">{request.preferenceNote}</blockquote> : <span className="slot-change-muted">No note</span>}</dd>
                {request.withdrawnAt && <><dt>Withdrawn</dt><dd>{formatDate(request.withdrawnAt)}</dd></>}
              </dl>
            </section>

            <section className="slot-change-panel" aria-labelledby="slot-change-student-heading">
              <h4 id="slot-change-student-heading">Student</h4>
              <dl className="slot-change-dl">
                <dt>Student ID</dt><dd>{request.student?.studentId ?? EMPTY}</dd>
                <dt>Full name</dt><dd>{request.student?.fullName ?? EMPTY}</dd>
                <dt>GUC email</dt><dd>{request.student?.email ?? EMPTY}</dd>
                <dt>Major</dt><dd>{request.student?.major ?? EMPTY}</dd>
                <dt>Advisor</dt><dd>{request.student?.advisor?.fullName ?? 'No Advisor assigned'}</dd>
              </dl>
            </section>

            {request.response && (
              <section className="slot-change-panel" aria-labelledby="slot-change-response-heading">
                <h4 id="slot-change-response-heading">Response</h4>
                <dl className="slot-change-dl">
                  <dt>Decision</dt><dd>{request.statusLabel}</dd>
                  {request.response.replacementSlot && <><dt>New slot</dt><dd>{slotLabel(request.response.replacementSlot)}</dd></>}
                  <dt>Note</dt><dd>{request.response.note || <span className="slot-change-muted">No note</span>}</dd>
                  <dt>By</dt><dd>{request.response.respondedBy?.fullName ?? EMPTY}</dd>
                  <dt>On</dt><dd>{formatDate(request.response.respondedAt)}</dd>
                </dl>
              </section>
            )}
          </div>

          {request.status === 'pending' && (
            <SlotChangeDecision token={token} request={request} onDecided={handleDecided} />
          )}
        </>
      )}
    </div>
  );
}

export default SlotChangeRequestDetails;
