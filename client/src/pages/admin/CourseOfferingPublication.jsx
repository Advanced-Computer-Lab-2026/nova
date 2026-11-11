import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';
import { getCourseOfferingFormOptions, listCourseOfferings } from '../../api/courseOfferings.js';
import { termLabel } from './courseOfferingShared.jsx';
import './courseOfferingPublication.css';

// Req 27: the administrator publishes or unpublishes the course offerings of a term.
// Only published offerings can be used in schedule creation, templates and slot changes; the
// server blocks unpublishing an offering that active or processed schedules still use.

const STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'published', label: 'Published' },
  { value: 'unpublished', label: 'Unpublished' }
];

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const formatDate = (value) => (value ? dateFormat.format(new Date(value)) : '?');
const termOptionLabel = (term) => `${termLabel(term)} · ${formatDate(term.startDate)} – ${formatDate(term.endDate)}`;

// The term to open on: the one running today, otherwise the newest (the list is newest first).
function defaultTermId(terms) {
  const now = Date.now();
  const current = terms.find((term) =>
    term.startDate && term.endDate && new Date(term.startDate) <= now && now <= new Date(term.endDate));
  return (current ?? terms[0])?._id ?? '';
}

function publishOffering(token, offeringId, publish) {
  return apiRequest(`/course-offerings/${encodeURIComponent(offeringId)}/${publish ? 'publish' : 'unpublish'}`, {
    method: 'PATCH',
    token
  });
}

// The status in words with an icon, never colour alone.
function StatusText({ published }) {
  return (
    <span className={published ? 'pub-status is-published' : 'pub-status'}>
      <span className="pub-status-icon" aria-hidden="true">{published ? '✓' : '○'}</span>
      {published ? 'Published' : 'Unpublished'}
    </span>
  );
}

// Short confirmation before unpublishing (native <dialog>: focus stays inside, Esc closes).
function ConfirmUnpublish({ offering, onCancel, onConfirm, returnFocusTo }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const ids = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (offering && !dialog.open) {
      dialog.showModal();
      // Start on the safe choice.
      cancelRef.current?.focus();
    }
    if (!offering && dialog.open) dialog.close();
  }, [offering]);

  return (
    <dialog
      ref={dialogRef}
      className="pub-dialog"
      aria-labelledby={`${ids}-title`}
      aria-describedby={`${ids}-text`}
      onClose={() => { onCancel(); returnFocusTo.current?.focus(); }}
    >
      {offering && (
        <>
          <h3 className="pub-dialog-title" id={`${ids}-title`}>Unpublish {offering.course?.code}?</h3>
          <p className="pub-dialog-text" id={`${ids}-text`}>It will no longer appear in schedule creation.</p>
          <div className="pub-dialog-actions">
            <button type="button" className="secondary-button" ref={cancelRef} onClick={() => dialogRef.current?.close()}>
              Cancel
            </button>
            <button type="button" className="secondary-button pub-danger" onClick={() => onConfirm(offering)}>
              Unpublish
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

// Placeholder rows in the same shape as the table while the offerings load.
function SkeletonRows() {
  return [1, 2, 3, 4, 5].map((row) => (
    <tr key={row} className="pub-skeleton-row" aria-hidden="true">
      <td><span className="pub-skeleton is-short" /></td>
      <td><span className="pub-skeleton" /></td>
      <td><span className="pub-skeleton is-short" /></td>
      <td><span className="pub-skeleton is-button" /></td>
    </tr>
  ));
}

export default function CourseOfferingPublication({ session }) {
  const { token } = session;
  const ids = useId();
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState('');
  const [termsError, setTermsError] = useState('');
  const [offerings, setOfferings] = useState(null); // null = loading
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  // Per offering: the action in progress ('publish' | 'unpublish') and the last result message.
  const [busy, setBusy] = useState({});
  const [rowMessages, setRowMessages] = useState({});
  const [confirming, setConfirming] = useState(null);
  const [announcement, setAnnouncement] = useState('');
  const buttonRefs = useRef(new Map());
  const confirmReturnRef = useRef(null);

  // Terms (newest first) from the existing offering form options.
  useEffect(() => {
    let cancelled = false;
    setTermsError('');
    getCourseOfferingFormOptions(token)
      .then((result) => {
        if (cancelled) return;
        const list = result.terms ?? [];
        setTerms(list);
        setTermId(defaultTermId(list));
        if (!list.length) setOfferings([]);
      })
      .catch((error) => { if (!cancelled) { setTermsError(error.message); setOfferings([]); } });
    return () => { cancelled = true; };
  }, [token, attempt]);

  // The offerings of the chosen term.
  useEffect(() => {
    if (!termId) return undefined;
    let cancelled = false;
    setOfferings(null);
    setLoadError('');
    setRowMessages({});
    listCourseOfferings(token, termId)
      .then((result) => { if (!cancelled) setOfferings(result.offerings ?? []); })
      .catch((error) => { if (!cancelled) { setLoadError(error.message); setOfferings([]); } });
    return () => { cancelled = true; };
  }, [token, termId, attempt]);

  const counts = useMemo(() => {
    const list = offerings ?? [];
    const published = list.filter((offering) => offering.isPublished).length;
    return { total: list.length, published, unpublished: list.length - published };
  }, [offerings]);

  const visible = useMemo(() => {
    const text = search.trim().toLowerCase();
    return (offerings ?? []).filter((offering) => {
      if (statusFilter === 'published' && !offering.isPublished) return false;
      if (statusFilter === 'unpublished' && offering.isPublished) return false;
      if (!text) return true;
      return `${offering.course?.code ?? ''} ${offering.course?.name ?? ''}`.toLowerCase().includes(text);
    });
  }, [offerings, statusFilter, search]);

  const filtersActive = statusFilter !== 'all' || search.trim() !== '';
  const clearFilters = () => { setStatusFilter('all'); setSearch(''); };

  const setRowMessage = (id, message) => setRowMessages((current) => ({ ...current, [id]: message }));

  // Runs publish / unpublish. The row changes only after the server confirms.
  const runAction = useCallback(async (offering, publish) => {
    const id = offering._id;
    const code = offering.course?.code ?? 'This offering';
    setBusy((current) => ({ ...current, [id]: publish ? 'publish' : 'unpublish' }));
    setRowMessage(id, null);
    try {
      const result = await publishOffering(token, id, publish);
      const isPublished = result?.data?.isPublished ?? publish;
      setOfferings((current) => current.map((item) => (item._id === id ? { ...item, isPublished } : item)));
      setRowMessage(id, { type: 'success', text: isPublished ? 'Now published.' : 'Now unpublished.' });
      setAnnouncement(`${code} is now ${isPublished ? 'published' : 'unpublished'}.`);
    } catch (error) {
      const count = error.response?.dependentScheduleCount;
      let text;
      if (error.status === 409 && count) {
        text = `Can't unpublish: used by ${count} schedule${count === 1 ? '' : 's'} that ${count === 1 ? 'is' : 'are'} Ready for Student Review or Processed. Remove ${code} from ${count === 1 ? 'that schedule' : 'those schedules'} first, then try again.`;
      } else if (error.status === 409) {
        // e.g. "Used by templates CS semester 3 group 1, CS semester 3 group 2. Remove it from those templates first."
        text = `Can't unpublish ${code}. ${error.message}`;
      } else {
        text = `Not saved: ${error.message} Try again.`;
      }
      setRowMessage(id, { type: 'error', text });
      setAnnouncement(text);
    } finally {
      setBusy((current) => { const next = { ...current }; delete next[id]; return next; });
      // Keep keyboard focus on the row's button (its label may have changed).
      requestAnimationFrame(() => buttonRefs.current.get(id)?.focus());
    }
  }, [token]);

  function askUnpublish(offering) {
    confirmReturnRef.current = buttonRefs.current.get(offering._id) ?? null;
    setConfirming(offering);
  }

  const loading = offerings === null;
  const error = termsError || loadError;

  return (
    <section className="auth-card pub-card" aria-labelledby={`${ids}-heading`}>
      <h2 id={`${ids}-heading`}>Publish course offerings</h2>
      <p className="section-hint pub-hint">Only published offerings can be added to schedules and templates.</p>

      {error && (
        <div className="notice error pub-load-error" role="alert">
          <span>The offerings could not be loaded: {error}</span>
          <button type="button" className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </div>
      )}

      <div className="pub-toolbar">
        <label className="pub-field">
          <span className="pub-field-label">Term</span>
          <select value={termId} onChange={(event) => setTermId(event.target.value)} disabled={!terms.length}>
            {!terms.length && <option value="">No terms yet</option>}
            {terms.map((term) => <option key={term._id} value={term._id}>{termOptionLabel(term)}</option>)}
          </select>
        </label>

        <div className="pub-field">
          <span className="pub-field-label" id={`${ids}-status`}>Status</span>
          <div className="pub-segmented" role="group" aria-labelledby={`${ids}-status`}>
            {STATUS_FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                aria-pressed={statusFilter === filter.value}
                className={statusFilter === filter.value ? 'is-active' : ''}
                onClick={() => setStatusFilter(filter.value)}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        <label className="pub-field pub-field-grow">
          <span className="pub-field-label">Search</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Course code or name, e.g. CSEN301" />
        </label>
      </div>

      {!loading && counts.total > 0 && (
        <p className="pub-summary">
          {filtersActive ? `Showing ${visible.length} of ${counts.total}` : `${counts.total} offerings`}
          {' · '}{counts.published} published · {counts.unpublished} unpublished
          {filtersActive && (
            <button type="button" className="text-button pub-clear" onClick={clearFilters}>Clear filters</button>
          )}
        </p>
      )}

      {/* Read out after each action ("CSEN301 is now unpublished."). */}
      <p className="pub-visually-hidden" role="status" aria-live="polite">{announcement}</p>

      {!loading && !error && counts.total === 0 && (
        <div className="pub-empty">
          <p><strong>This term has no course offerings yet.</strong></p>
          <p>Create one in “Create course offering” above, or choose another term.</p>
        </div>
      )}

      {!loading && counts.total > 0 && visible.length === 0 && (
        <div className="pub-empty">
          <p><strong>No offerings match these filters.</strong></p>
          <button type="button" className="secondary-button" onClick={clearFilters}>Clear filters</button>
        </div>
      )}

      {(loading || visible.length > 0) && (
        <div className="pub-table-wrap" aria-busy={loading}>
          <table className="pub-table">
            <caption className="pub-visually-hidden">Course offerings of the selected term</caption>
            <thead>
              <tr>
                <th scope="col">Code</th>
                <th scope="col">Course</th>
                <th scope="col">Status</th>
                <th scope="col"><span className="pub-visually-hidden">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {loading ? <SkeletonRows /> : visible.map((offering) => {
                const id = offering._id;
                const code = offering.course?.code ?? '—';
                const action = busy[id];
                const message = rowMessages[id];
                return (
                  <React.Fragment key={id}>
                    <tr className={message ? 'has-message' : undefined}>
                      <td className="pub-code">{code}</td>
                      <td className="pub-name">{offering.course?.name ?? 'Course no longer in the catalogue'}</td>
                      <td><StatusText published={offering.isPublished} /></td>
                      <td className="pub-action">
                        {offering.isPublished ? (
                          <button
                            type="button"
                            className="secondary-button"
                            ref={(node) => { if (node) buttonRefs.current.set(id, node); }}
                            disabled={Boolean(action)}
                            aria-label={action ? undefined : `Unpublish ${code}`}
                            onClick={() => askUnpublish(offering)}
                          >
                            {action === 'unpublish' ? 'Unpublishing…' : 'Unpublish'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="primary-button"
                            ref={(node) => { if (node) buttonRefs.current.set(id, node); }}
                            disabled={Boolean(action)}
                            aria-label={action ? undefined : `Publish ${code}`}
                            onClick={() => runAction(offering, true)}
                          >
                            {action === 'publish' ? 'Publishing…' : 'Publish'}
                          </button>
                        )}
                      </td>
                    </tr>
                    {message && (
                      <tr className="pub-message-row">
                        <td colSpan={4}>
                          <p className={message.type === 'error' ? 'pub-row-message is-error' : 'pub-row-message is-success'}>
                            <span aria-hidden="true">{message.type === 'error' ? '⚠' : '✓'}</span> {message.text}
                          </p>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmUnpublish
        offering={confirming}
        returnFocusTo={confirmReturnRef}
        onCancel={() => setConfirming(null)}
        onConfirm={(offering) => { setConfirming(null); runAction(offering, false); }}
      />
    </section>
  );
}
