import React, { useCallback, useEffect, useState } from 'react';
import { getSlotChangeRequest } from '../../api/slotChangeRequests.js';
import SlotChangeDecision from './SlotChangeDecision.jsx';
import { capitalize, EMPTY, formatDate, slotLabel, statusTone } from './slotChangeFormat.js';
import { RequestProgress } from './MySlotChangeRequests.jsx';
import { Pill, Skeleton } from '../pageKit.jsx';
import '../pageKit.css';
import './slotChange.css';

function DetailsSkeleton() {
  return <Skeleton lines={6} label="Loading the request" />;
}

// What happened to the request, newest first: decided / withdrawn, then submitted.
function DecisionTimeline({ request }) {
  const events = [];
  if (request.response) {
    events.push({
      key: 'decided',
      tone: request.status === 'rejected' ? 'is-bad' : '',
      title: request.statusLabel,
      who: request.response.respondedBy?.fullName ?? EMPTY,
      at: request.response.respondedAt,
      body: <>
        {request.response.replacementSlot && <p><strong>New slot:</strong> {slotLabel(request.response.replacementSlot)}</p>}
        <p>{request.response.note ? `“${request.response.note}”` : <span className="sc-muted">No note</span>}</p>
      </>
    });
  }
  if (request.withdrawnAt) {
    events.push({ key: 'withdrawn', tone: 'is-off', title: 'Withdrawn', who: request.student?.fullName ?? EMPTY, at: request.withdrawnAt });
  }
  events.push({ key: 'submitted', tone: '', title: 'Submitted', who: request.student?.fullName ?? EMPTY, at: request.submittedAt });
  return (
    <ol className="sc-timeline" aria-label="Decision timeline, newest first">
      {events.map((event) => (
        <li key={event.key} className={event.tone}>
          <strong>{event.title}</strong>
          <small>{event.who} · <time dateTime={event.at}>{formatDate(event.at)}</time></small>
          {event.body}
        </li>
      ))}
    </ol>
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
    <div className="sc-details">
      <button type="button" className="kit-back" onClick={onBack}>
        <span aria-hidden="true">←</span> Back to results
      </button>

      {!request && !error && <DetailsSkeleton />}
      {error && (
        <div className="notice error sc-error" role="alert">
          <span>This request could not be loaded. {error}</span>
          <button type="button" className="secondary-button" onClick={load}>Try again</button>
        </div>
      )}

      {message && <div className="notice success" role="status">{message}</div>}

      {request && (
        <>
          <div className="sc-details-head">
            <h2>{request.student?.fullName ?? EMPTY} · {request.course?.code ?? EMPTY} {capitalize(request.componentType)}</h2>
            <Pill tone={statusTone(request.status)}>{request.statusLabel}</Pill>
          </div>
          <p className="sc-subtitle">
            Submitted {formatDate(request.submittedAt)}
            {request.term && <> · {capitalize(request.term.season)} {request.term.academicYear}</>}
          </p>
          <RequestProgress status={request.status} />

          <div className="sc-panels">
            <section className="sc-panel" aria-labelledby="slot-change-request-heading">
              <h3 id="slot-change-request-heading">Request</h3>
              <dl className="sc-dl">
                <dt>Course</dt><dd>{request.course ? `${request.course.code} — ${request.course.name}` : EMPTY}</dd>
                <dt>Component</dt><dd>{capitalize(request.componentType)}</dd>
                <dt>Current slot</dt><dd>{slotLabel(request.currentSlot)}</dd>
                <dt>Preference note</dt>
                <dd>{request.preferenceNote ? <blockquote className="sc-quote">{request.preferenceNote}</blockquote> : <span className="sc-muted">No note</span>}</dd>
                {request.withdrawnAt && <><dt>Withdrawn</dt><dd>{formatDate(request.withdrawnAt)}</dd></>}
              </dl>
            </section>

            <section className="sc-panel" aria-labelledby="slot-change-student-heading">
              <h3 id="slot-change-student-heading">Student</h3>
              <dl className="sc-dl">
                <dt>Student ID</dt><dd>{request.student?.studentId ?? EMPTY}</dd>
                <dt>Full name</dt><dd>{request.student?.fullName ?? EMPTY}</dd>
                <dt>GUC email</dt><dd>{request.student?.email ?? EMPTY}</dd>
                <dt>Major</dt><dd>{request.student?.major ?? EMPTY}</dd>
                <dt>Advisor</dt><dd>{request.student?.advisor?.fullName ?? 'No Advisor assigned'}</dd>
              </dl>
            </section>

            <section className="sc-panel" aria-labelledby="slot-change-response-heading">
              <h3 id="slot-change-response-heading">{request.response ? 'Response' : 'Timeline'}</h3>
              <DecisionTimeline request={request} />
            </section>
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
