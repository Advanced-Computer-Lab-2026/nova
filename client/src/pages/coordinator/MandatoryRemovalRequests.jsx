import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiRequest } from '../../api/apiClient.js';
import { BusyButton, Skeleton, EmptyState, Pill } from '../pageKit.jsx';
import { Expand } from '../../theme/nebulaMotion.jsx';
import '../pageKit.css';
import './mandatoryRemovalRequests.css';

const statusTone = status => (status === 'approved' ? 'success' : status === 'rejected' ? 'danger' : 'warning');
const filterLabels = { advisor: 'Advisor', status: 'Status', from: 'Submitted from', to: 'Submitted through' };

// Phones get a slide-in drawer instead of the popover (same pattern as the student directory).
const PHONE_QUERY = '(max-width: 640px)';
function useIsPhone() {
  const [isPhone, setIsPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(PHONE_QUERY);
    const update = () => setIsPhone(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return isPhone;
}

// The search stays visible; the other filters open from a "Filters" button and show as removable chips.
function FilterPanel({ activeCount, canClear, onClearAll, children }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const isPhone = useIsPhone();
  function close(returnFocus) { setOpen(false); if (returnFocus) buttonRef.current?.focus(); }
  useEffect(() => {
    if (!open) return undefined;
    panelRef.current?.querySelector('select, input')?.focus();
    function onKey(event) { if (event.key === 'Escape') { event.preventDefault(); close(true); } }
    function onPointer(event) {
      if (panelRef.current?.contains(event.target) || buttonRef.current?.contains(event.target)) return;
      close(!event.target.closest('input, select, textarea, button, a, [tabindex]'));
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onPointer); };
  }, [open]);
  const panel = open && <>
    {isPhone && <div className="rr-filter-backdrop" aria-hidden="true" />}
    <div id="rr-filter-panel" ref={panelRef} className={isPhone ? 'rr-filter-panel is-drawer' : 'rr-filter-panel'} role="dialog" aria-label="Filter removal requests">
      <h3>Filters</h3>
      <div className="rr-filter-grid">{children}</div>
      <div className="rr-filter-actions">
        <button type="button" className="secondary-button" onClick={onClearAll} disabled={!canClear}>Clear all</button>
        <button type="button" className="primary-button" onClick={() => close(true)}>Close</button>
      </div>
    </div>
  </>;
  const host = isPhone && open ? document.querySelector('.app-shell') || document.body : null;
  return <div className="rr-filter-anchor">
    <button ref={buttonRef} type="button" className={`secondary-button rr-filter-button${activeCount ? ' is-active' : ''}`} aria-expanded={open} aria-controls="rr-filter-panel" onClick={() => setOpen(value => !value)}>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>Filters{activeCount ? ` (${activeCount})` : ''}
    </button>
    {!host && panel}
    {host && createPortal(panel, host)}
  </div>;
}

const emptyFilters = { search: '', advisor: '', status: '', from: '', to: '' };
const formatDate = value => value ? new Date(value).toLocaleString('en-GB', { timeZone: 'Africa/Cairo' }) : '—';
export default function MandatoryRemovalRequests({ session }) {
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [note, setNote] = useState('');
  const [decision, setDecision] = useState('approved');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const detailRef = useRef(null);
  const detailSequence = useRef(0);
  const token = session.token;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ page });
      Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
      apiRequest(`/mandatory-removal-requests?${params}`, { token, signal: controller.signal })
        .then(setData).catch(e => { if (e.name !== 'AbortError') setError(e.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filters, page, refresh, token]);
  useEffect(() => {
    if (selected) {
      detailRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      detailRef.current?.focus({ preventScroll: true });
    }
  }, [selected?._id]);
  function filter(key, value) { setFilters(current => ({ ...current, [key]: value })); setPage(1); setError(''); }
  async function open(id) {
    const sequence = ++detailSequence.current;
    setDetailsLoading(true); setError(''); setMessage('');
    try {
      const result = await apiRequest(`/mandatory-removal-requests/${id}`, { token });
      if (sequence === detailSequence.current) { setSelected(result.request); setNote(''); setDecision('approved'); }
    } catch (e) { if (sequence === detailSequence.current) setError(e.message); }
    finally { if (sequence === detailSequence.current) setDetailsLoading(false); }
  }
  async function submit(event) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await apiRequest(`/mandatory-removal-requests/${selected._id}/decision`, { token, method: 'PATCH', body: { status: decision, responseNote: note } });
      setMessage(result.message);
      setSelected(current => ({ ...current, status: decision, responseNote: note.trim(), reviewedBy: session.user, reviewedAt: new Date().toISOString() }));
      setRefresh(n => n + 1);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  const clearFilters = () => { setFilters(emptyFilters); setPage(1); setError(''); };
  const activeKeys = Object.keys(filterLabels).filter(key => filters[key]);
  const chipText = key => {
    if (key === 'advisor') return data?.advisors.find(a => a._id === filters.advisor)?.fullName ?? 'Selected advisor';
    return filters[key];
  };
  const pending = data?.requests.filter(r => r.status === 'pending') ?? [];
  const decided = data?.requests.filter(r => r.status !== 'pending') ?? [];
  const [showDecided, setShowDecided] = useState(false);
  const card = r => <li key={r._id} className={`rr-card${selected?._id === r._id ? ' is-selected' : ''}${r.status !== 'pending' ? ' is-decided' : ''}`}>
    <div className="rr-card-main">
      <span className="rr-course">{r.course?.code || 'Unavailable course'}</span>
      <div><strong>{r.student?.fullName || 'Unavailable student'}</strong><small>{r.student?.student?.studentId}</small></div>
    </div>
    <dl className="rr-card-meta">
      <div><dt>Advisor</dt><dd>{r.requestedBy?.fullName || 'Not recorded'}</dd></div>
      <div><dt>Submitted</dt><dd>{formatDate(r.createdAt)}</dd></div>
    </dl>
    <div className="rr-card-actions"><Pill tone={statusTone(r.status)}>{r.status}</Pill>
      <button className="secondary-button" disabled={busy || detailsLoading} onClick={() => open(r._id)}>View details</button></div>
  </li>;

  return <div className="kit-page removal-review">
    <header className="kit-header">
      <div><h1>Mandatory-course removal requests</h1><p className="kit-hint">Review advisor requests and decide whether a course should remain mandatory.</p></div>
      <div className="kit-header-actions"><button className="secondary-button" disabled={loading || busy} onClick={() => { setError(''); setRefresh(n => n + 1); }}>Refresh list</button></div>
    </header>
    {error && !selected && <div className="notice error" role="alert">{error}</div>}
    {message && !selected && <div className="notice success" role="status">{message}</div>}

    <section className="kit-card" aria-labelledby="rr-list-title">
      <div className="kit-card-heading">
        <div className="rr-heading"><h2 id="rr-list-title">Requests</h2>{data && <span className="rr-count">{data.total} request{data.total === 1 ? '' : 's'}</span>}</div>
        <p>Dates and times are shown in Cairo time.</p>
      </div>
      <div className="rr-toolbar" role="search">
        <label className="rr-search"><span className="visually-hidden">Search</span>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" value={filters.search} maxLength={100} placeholder="Student ID, course code, advisor name or email" onChange={e => filter('search', e.target.value)} />
        </label>
        <FilterPanel activeCount={activeKeys.length} canClear={Object.values(filters).some(Boolean)} onClearAll={clearFilters}>
          <label className={filters.advisor ? 'rr-filter-field is-active' : 'rr-filter-field'}>Advisor<select value={filters.advisor} onChange={e => filter('advisor', e.target.value)}><option value="">All advisors</option>{data?.advisors.map(a => <option key={a._id} value={a._id}>{a.fullName}</option>)}</select></label>
          <label className={filters.status ? 'rr-filter-field is-active' : 'rr-filter-field'}>Status<select value={filters.status} onChange={e => filter('status', e.target.value)}><option value="">All statuses</option>{['pending', 'approved', 'rejected'].map(s => <option key={s} value={s}>{s}</option>)}</select></label>
          <label className={filters.from ? 'rr-filter-field is-active' : 'rr-filter-field'}>Submitted from<input type="date" value={filters.from} onChange={e => filter('from', e.target.value)} /></label>
          <label className={filters.to ? 'rr-filter-field is-active' : 'rr-filter-field'}>Submitted through<input type="date" value={filters.to} min={filters.from || undefined} onChange={e => filter('to', e.target.value)} /></label>
        </FilterPanel>
      </div>
      {activeKeys.length > 0 && <div className="rr-chips">
        <ul aria-label="Active filters">{activeKeys.map(key => <li key={key} className="rr-chip"><span>{filterLabels[key]}: {chipText(key)}</span><button type="button" aria-label={`Remove filter ${filterLabels[key]}`} onClick={() => filter(key, '')}>×</button></li>)}</ul>
        <button type="button" className="text-button" onClick={clearFilters}>Clear all</button>
      </div>}

      {loading && !data && <Skeleton rows lines={4} label="Loading requests" />}
      {data && <div aria-busy={loading} style={{ opacity: loading ? 0.6 : 1 }}>
        {data.requests.length ? <>
          {pending.length > 0 ? <ul className="rr-cards" aria-label="Pending requests">{pending.map(card)}</ul>
            : <p className="rr-none">No pending requests on this page.</p>}
          {decided.length > 0 && <div className="rr-decided">
            <button type="button" className="rr-decided-toggle" aria-expanded={showDecided} onClick={() => setShowDecided(value => !value)}>
              <span aria-hidden="true">{showDecided ? '▾' : '▸'}</span> Decided ({decided.length})
            </button>
            <Expand open={showDecided}><ul className="rr-cards" aria-label="Decided requests">{decided.map(card)}</ul></Expand>
          </div>}
        </> : !loading && <EmptyState title="No matching requests" action={Object.values(filters).some(Boolean) ? <button type="button" className="secondary-button" onClick={clearFilters}>Clear filters</button> : null}>Clear filters or wait for an advisor to submit a removal request.</EmptyState>}
        {/* Pager only when there is more than one page (or when on a later page). */}
        {(data.pages > 1 || page > 1) && <div className="kit-actions rr-pager"><button className="secondary-button" disabled={page === 1 || loading} onClick={() => setPage(n => n - 1)}>Previous</button><span>Page {data.page} of {data.pages}</span><button className="secondary-button" disabled={page >= data.pages || loading} onClick={() => setPage(n => n + 1)}>Next</button></div>}
      </div>}
    </section>

    {detailsLoading && <Skeleton lines={4} label="Loading request details" />}
    {selected && <section ref={detailRef} tabIndex={-1} className="kit-card removal-details" aria-label="Removal request details">
      <button type="button" className="kit-back" disabled={busy} onClick={() => setSelected(null)}>← Back to requests</button>
      {error && <div className="notice error" role="alert">{error}</div>}
      {message && <div className="notice success" role="status">{message}</div>}
      <div className="rr-detail-head"><h2>{selected.course?.code} — {selected.course?.name}</h2><Pill tone={statusTone(selected.status)}>{selected.status}</Pill></div>
      <dl className="kit-details">
        <div><dt>Student</dt><dd>{selected.student?.fullName} · {selected.student?.student?.studentId}</dd></div>
        <div><dt>Requesting advisor</dt><dd>{selected.requestedBy?.fullName || 'Not recorded'} · {selected.requestedBy?.email}</dd></div>
        <div><dt>Submitted</dt><dd>{formatDate(selected.createdAt)}</dd></div>
        <div><dt>Status</dt><dd>{selected.status}</dd></div>
      </dl>
      <blockquote className="rr-quote"><span>Advisor’s reason</span><p className="removal-note">{selected.reason || 'No reason recorded for this older request.'}</p></blockquote>
      {selected.status === 'pending' ? <form className="rr-decision" onSubmit={submit}>
        <p className="notice rr-impact">Approval removes this course from the mandatory list and all unprocessed schedules, releases its reserved seats, and returns affected review-ready schedules to draft. Processed schedules stay unchanged. Rejection leaves the course mandatory.</p>
        <fieldset className="rr-choice" disabled={busy}>
          <legend>Decision</legend>
          <button type="button" className={decision === 'approved' ? 'is-on is-approve' : ''} aria-pressed={decision === 'approved'} onClick={() => setDecision('approved')}>Approve removal</button>
          <button type="button" className={decision === 'rejected' ? 'is-on is-reject' : ''} aria-pressed={decision === 'rejected'} onClick={() => setDecision('rejected')}>Reject removal</button>
        </fieldset>
        <label className="kit-field">Response note (required)<textarea required rows={4} maxLength={1000} value={note} disabled={busy} onChange={e => setNote(e.target.value)} /></label>
        <div className="kit-actions">
          <BusyButton type="submit" className={decision === 'approved' ? 'primary-button' : 'danger-button'} busy={busy} busyLabel="Saving decision…" disabled={!note.trim() || detailsLoading}>Confirm {decision === 'approved' ? 'approval' : 'rejection'}</BusyButton>
        </div>
      </form> : <><dl className="kit-details">
        <div><dt>Reviewed by</dt><dd>{selected.reviewedBy?.fullName || 'Not recorded'}</dd></div>
        <div><dt>Reviewed at</dt><dd>{formatDate(selected.reviewedAt || selected.updatedAt)}</dd></div>
      </dl>
      <blockquote className="rr-quote"><span>Response note</span><p className="removal-note">{selected.responseNote || 'Not recorded'}</p></blockquote></>}
    </section>}
  </div>;
}
