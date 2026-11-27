import React, { useEffect, useId, useState } from 'react';
import { getMyExitExams } from '../../api/exitExams.js';
import { RequestProgress, ResponseQuote, StatusPill } from './ExitExamDecision.jsx';
import './myExitExams.css';

// Req 115: the advising student's own exit-exam requests: status and the Coordinator's response.
// Shown in "My academic history" above the tabs, only when the student has at least one request.

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const formatDate = (value) => (value ? dateFormat.format(new Date(value)) : '—');

// What each status means for the student.
const MEANING = {
  pending: "Waiting for the Coordinator's decision.",
  approved: 'This course will be represented by an exit exam in your graduation plan.',
  rejected: 'Your advisor will place this course in a valid term in your graduation plan.'
};

export default function MyExitExams({ token }) {
  const ids = useId();
  const [requests, setRequests] = useState(null); // null = loading
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setRequests(null);
    setError('');
    getMyExitExams(token)
      .then((result) => { if (!cancelled) setRequests(result.requests ?? []); })
      .catch((loadError) => { if (!cancelled) { setError(loadError.message); setRequests([]); } });
    return () => { cancelled = true; };
  }, [token, attempt]);

  if (error) {
    return (
      <div className="notice error my-exit-error" role="alert">
        <span>Your exit-exam requests could not be loaded: {error}</span>
        <button type="button" className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
      </div>
    );
  }

  // Loading: a slim placeholder in the same shape (label, value, one line).
  if (requests === null) {
    return (
      <div className="my-exit" aria-busy="true">
        <p className="my-exit-hidden" role="status">Loading your exit-exam requests…</p>
        <span className="my-exit-skeleton is-label" aria-hidden="true" />
        <span className="my-exit-skeleton is-value" aria-hidden="true" />
        <span className="my-exit-skeleton is-line" aria-hidden="true" />
      </div>
    );
  }

  // No request yet: say so, and what would lead to one (empty state instead of a missing section).
  if (!requests.length) {
    return (
      <section className="my-exit" aria-labelledby={`${ids}-title`}>
        <h3 className="my-exit-label" id={`${ids}-title`}>Exit exam</h3>
        <p className="section-hint">No exit-exam requests. Your advisor can request one if exactly one failed course remains.</p>
      </section>
    );
  }

  return (
    <section className="my-exit" aria-labelledby={`${ids}-title`}>
      <h3 className="my-exit-label" id={`${ids}-title`}>
        Exit exam{requests.length > 1 ? ` requests (${requests.length})` : ''}
      </h3>
      <ul className="my-exit-list">
        {requests.map((request) => (
          // One glass card per request: course as the title, a big status pill, the progress line.
          <li className="my-exit-item" key={request.id}>
            <div className="my-exit-head">
              <p className="my-exit-course">
                <strong className="my-exit-code">{request.course.code}</strong> {request.course.name}
                <span className="my-exit-date"> · Requested {formatDate(request.requestedAt)}</span>
              </p>
              <p className={`my-exit-status is-${request.status}`}>
                <StatusPill status={request.status} label={request.statusLabel} large />
              </p>
            </div>
            <RequestProgress request={request} />
            {MEANING[request.status] && <p className="my-exit-meaning">{MEANING[request.status]}</p>}
            {request.decision && (
              <div className="my-exit-response">
                <ResponseQuote
                  note={<span className="my-exit-note">{request.decision.note || 'No note.'}</span>}
                  label={<span className="my-exit-response-label">Coordinator&apos;s response · {formatDate(request.decision.decidedAt)}</span>}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
