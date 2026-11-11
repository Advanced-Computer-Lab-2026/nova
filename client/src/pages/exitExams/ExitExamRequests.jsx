import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { listExitExamRequests } from '../../api/exitExams.js';
import OverviewDialog from '../advisingOverview/OverviewDialog.jsx';
import { decisionMeaning, ExitExamDecision, formatDate, RequestDetailsTable, Toast } from './ExitExamDecision.jsx';
import './exitExams.css';

const STATUS_FILTERS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' }
];

const STATUS_ICONS = { pending: '○', approved: '✓', rejected: '✕' };

function StatusText({ request }) {
  return (
    <span className={`ee-status is-${request.status}`}>
      <span aria-hidden="true">{STATUS_ICONS[request.status] ?? '•'}</span> {request.statusLabel}
    </span>
  );
}

function SkeletonRows() {
  return [1, 2, 3].map((row) => (
    <tr key={row} className="ee-skeleton-row" aria-hidden="true">
      {[1, 2, 3, 4, 5, 6].map((cell) => <td key={cell}><span className="ee-skeleton" /></td>)}
    </tr>
  ));
}

// Req 109: the Coordinator's list of exit-exam requests (pending first). "Review" opens the
// same decision dialog as the student's Advising overview; decided requests open read-only.
export default function ExitExamRequests({ session }) {
  const { token } = session;
  const ids = useId();
  const [status, setStatus] = useState('pending');
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null); // null = loading
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [openId, setOpenId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  // Set when a decision was refused (409, e.g. decided by someone else): reload when the dialog closes.
  const reloadOnClose = useRef(false);
  const rowButtons = useRef(new Map());
  const returnRef = useRef(null);
  const headingRef = useRef(null);
  const hideToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError('');
    listExitExamRequests(token, { status, search })
      .then((result) => { if (!cancelled) setData(result); })
      .catch((loadError) => { if (!cancelled) { setError(loadError.message); setData({ requests: [], total: 0, counts: null }); } });
    return () => { cancelled = true; };
  }, [token, status, search, attempt]);

  const requests = data?.requests ?? [];
  const loading = data === null;
  const selected = requests.find((request) => request.id === openId) ?? null;
  const filtersActive = status !== 'pending' || search !== '';

  function openRequest(request) {
    returnRef.current = rowButtons.current.get(request.id) ?? null;
    setOpenId(request.id);
  }

  // Clears only the search; the status buttons stay as chosen (they are always visible).
  function clearSearch() {
    setSearchDraft('');
    setSearch('');
  }

  // After a decision the row may leave the "Pending" list, so focus goes back to the heading.
  function afterDecision(decision) {
    setOpenId(null);
    setToast(decision === 'approved' ? 'Request approved' : 'Request rejected');
    returnRef.current = headingRef.current;
    setAttempt((value) => value + 1);
  }

  const counts = data?.counts;
  const emptyText = {
    pending: 'No pending exit-exam requests. New requests from advisors appear here.',
    approved: 'No approved exit-exam requests yet.',
    rejected: 'No rejected exit-exam requests yet.',
    all: 'No exit-exam requests yet.'
  }[status];

  return (
    <section className="auth-card ee-card" aria-labelledby={`${ids}-heading`}>
      <h2 id={`${ids}-heading`} ref={headingRef} tabIndex={-1}>Exit-exam requests</h2>
      <p className="section-hint ee-hint">Approve or reject advisors&apos; requests with a response note. Decisions are final.</p>

      {error && (
        <div className="notice error ee-error" role="alert">
          <span>The requests could not be loaded: {error}</span>
          <button type="button" className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </div>
      )}

      <form className="ee-toolbar" onSubmit={(event) => { event.preventDefault(); setSearch(searchDraft.trim()); }}>
        <div className="ee-field">
          <span className="ee-field-label" id={`${ids}-status`}>Status</span>
          <div className="ee-segmented" role="group" aria-labelledby={`${ids}-status`}>
            {STATUS_FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                aria-pressed={status === filter.value}
                className={status === filter.value ? 'is-active' : ''}
                onClick={() => setStatus(filter.value)}
              >
                {filter.label}{counts ? ` (${counts[filter.value]})` : ''}
              </button>
            ))}
          </div>
        </div>
        <label className="ee-field ee-field-grow">
          <span className="ee-field-label">Search</span>
          <input type="search" value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} placeholder="Student name, ID or course code" />
        </label>
        <button type="submit" className="secondary-button ee-search-button">Search</button>
      </form>

      {!loading && (data.total > 0 || filtersActive) && (
        <p className="ee-summary">
          {data.total > requests.length ? `Showing ${requests.length} of ${data.total}` : `${data.total} request${data.total === 1 ? '' : 's'}`}
          {search && <button type="button" className="text-button ee-clear" onClick={clearSearch}>Clear search</button>}
        </p>
      )}

      {!loading && !error && requests.length === 0 ? (
        <div className="ee-empty">
          <p><strong>{search ? 'No requests match this search.' : emptyText}</strong></p>
          {search && <button type="button" className="secondary-button" onClick={clearSearch}>Clear search</button>}
        </div>
      ) : (
        <div className="ee-table-wrap" aria-busy={loading}>
          <table className="ee-table">
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Course</th>
                <th scope="col">Advisor</th>
                <th scope="col">Sent</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? <SkeletonRows /> : requests.map((request) => {
                const pending = request.status === 'pending';
                return (
                  <tr key={request.id}>
                    <td data-label="Student"><strong>{request.student?.fullName ?? '—'}</strong><small>{request.student?.studentId}</small></td>
                    <td data-label="Course"><strong className="ee-code">{request.course.code}</strong><small>{request.course.name}</small></td>
                    <td data-label="Advisor">{request.requestedBy?.fullName ?? '—'}</td>
                    <td data-label="Sent">{formatDate(request.requestedAt)}</td>
                    <td data-label="Status"><StatusText request={request} /></td>
                    <td data-label="Actions" className="ee-cell-action">
                      <button
                        type="button"
                        className={pending ? 'primary-button ee-row-button' : 'secondary-button ee-row-button'}
                        ref={(node) => { if (node) rowButtons.current.set(request.id, node); }}
                        aria-label={`${pending ? 'Review' : 'View'} the request for ${request.student?.fullName ?? 'this student'}, ${request.course.code}`}
                        onClick={() => openRequest(request)}
                      >
                        {pending ? 'Review' : 'View'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {toast && <Toast message={toast} onDone={hideToast} />}

      <OverviewDialog
        open={Boolean(selected)}
        title={selected?.status === 'pending' ? 'Review exit-exam request' : 'Exit-exam request'}
        busy={busy}
        returnFocusTo={returnRef}
        onClose={() => {
          setOpenId(null);
          if (reloadOnClose.current) {
            reloadOnClose.current = false;
            setAttempt((value) => value + 1);
          }
        }}
      >
        {selected?.status === 'pending' && (
          <ExitExamDecision
            token={token}
            request={selected}
            showStudent
            onBusyChange={setBusy}
            onDecided={(_, decision) => afterDecision(decision)}
            // The form shows why (e.g. "already approved by …"); the list reloads on close.
            onConflict={() => { reloadOnClose.current = true; }}
          />
        )}
        {selected && selected.status !== 'pending' && (
          <div className="exit-form">
            <RequestDetailsTable request={selected} showStudent />
            {decisionMeaning(selected) && <p className="overview-dialog-text exit-meaning">{decisionMeaning(selected)}</p>}
            <div className="exit-actions">
              <button type="button" className="secondary-button" data-autofocus onClick={() => setOpenId(null)}>Close</button>
            </div>
          </div>
        )}
      </OverviewDialog>
    </section>
  );
}
