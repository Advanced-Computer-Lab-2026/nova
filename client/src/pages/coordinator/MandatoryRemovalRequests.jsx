import React, { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';
import { BusyButton, Skeleton, EmptyState, Pill } from '../pageKit.jsx';
import './mandatoryRemovalRequests.css';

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
  return <section className="dashboard-section removal-review">
    <header className="removal-heading"><div><h2>Mandatory-course removal requests</h2><p className="section-hint">Review advisor requests and decide whether a course should remain mandatory.</p></div>
      <button className="secondary-button" disabled={loading || busy} onClick={() => { setError(''); setRefresh(n => n + 1); }}>Refresh list</button></header>
    {error && <div className="notice error" role="alert">{error}</div>}
    {message && <div className="notice success" role="status">{message}</div>}
    <div className="removal-filters">
      <label className="removal-search">Search<input value={filters.search} maxLength={100} placeholder="Student ID, course code, advisor name or email" onChange={e => filter('search', e.target.value)} /></label>
      <label>Advisor<select value={filters.advisor} onChange={e => filter('advisor', e.target.value)}><option value="">All advisors</option>{data?.advisors.map(a => <option key={a._id} value={a._id}>{a.fullName}</option>)}</select></label>
      <label>Status<select value={filters.status} onChange={e => filter('status', e.target.value)}><option value="">All statuses</option>{['pending', 'approved', 'rejected'].map(s => <option key={s} value={s}>{s}</option>)}</select></label>
      <label>Submitted from<input type="date" value={filters.from} onChange={e => filter('from', e.target.value)} /></label>
      <label>Submitted through<input type="date" value={filters.to} min={filters.from || undefined} onChange={e => filter('to', e.target.value)} /></label>
      <button className="text-button" onClick={() => { setFilters(emptyFilters); setPage(1); setError(''); }}>Clear filters</button>
    </div>
    <p className="section-hint">Dates and times are shown in Cairo time.</p>
    {loading && <Skeleton rows lines={4} label="Loading requests" />}
    {data && <>
      <p>{data.total} request{data.total === 1 ? '' : 's'}</p>
      {data.requests.length ? <div className="table-wrap"><table className="student-table"><thead><tr><th>Student</th><th>Course</th><th>Advisor</th><th>Submitted</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {data.requests.map(r => <tr key={r._id}><td><strong>{r.student?.fullName || 'Unavailable student'}</strong><small>{r.student?.student?.studentId}</small></td><td>{r.course?.code || 'Unavailable course'}</td><td>{r.requestedBy?.fullName || 'Not recorded'}</td><td>{formatDate(r.createdAt)}</td><td><Pill tone={r.status === 'approved' ? 'success' : 'muted'}>{r.status}</Pill></td><td><button className="secondary-button" disabled={busy || detailsLoading} onClick={() => open(r._id)}>View details</button></td></tr>)}
      </tbody></table></div> : !loading && <EmptyState title="No matching requests">Clear filters or wait for an advisor to submit a removal request.</EmptyState>}
      <div className="kit-actions"><button className="secondary-button" disabled={page === 1 || loading} onClick={() => setPage(n => n - 1)}>Previous</button><span>Page {data.page} of {data.pages}</span><button className="secondary-button" disabled={page >= data.pages || loading} onClick={() => setPage(n => n + 1)}>Next</button></div>
    </>}
    {detailsLoading && <Skeleton lines={4} label="Loading request details" />}
    {selected && <section ref={detailRef} tabIndex={-1} className="removal-details" aria-label="Removal request details">
      {error && <div className="notice error" role="alert">{error}</div>}
      {message && <div className="notice success" role="status">{message}</div>}
      <div className="removal-heading"><h3>{selected.course?.code} — {selected.course?.name}</h3><button className="text-button" disabled={busy} onClick={() => setSelected(null)}>Close details</button></div>
      <dl className="profile-grid"><dt>Student</dt><dd>{selected.student?.fullName} · {selected.student?.student?.studentId}</dd><dt>Requesting advisor</dt><dd>{selected.requestedBy?.fullName || 'Not recorded'} · {selected.requestedBy?.email}</dd><dt>Submitted</dt><dd>{formatDate(selected.createdAt)}</dd><dt>Status</dt><dd>{selected.status}</dd><dt>Advisor’s reason</dt><dd className="removal-note">{selected.reason || 'No reason recorded for this older request.'}</dd></dl>
      {selected.status === 'pending' ? <form onSubmit={submit}>
        <p className="notice">Approval removes this course from the mandatory list and all unprocessed schedules, releases its reserved seats, and returns affected review-ready schedules to draft. Processed schedules stay unchanged. Rejection leaves the course mandatory.</p>
        <label>Decision<select value={decision} disabled={busy} onChange={e => setDecision(e.target.value)}><option value="approved">Approve removal</option><option value="rejected">Reject removal</option></select></label>
        <label>Response note (required)<textarea required rows={4} maxLength={1000} value={note} disabled={busy} onChange={e => setNote(e.target.value)} /></label>
        <BusyButton type="submit" busy={busy} busyLabel="Saving decision…" disabled={!note.trim() || detailsLoading}>Confirm {decision === 'approved' ? 'approval' : 'rejection'}</BusyButton>
      </form> : <dl className="profile-grid"><dt>Reviewed by</dt><dd>{selected.reviewedBy?.fullName || 'Not recorded'}</dd><dt>Reviewed at</dt><dd>{formatDate(selected.reviewedAt || selected.updatedAt)}</dd><dt>Response note</dt><dd className="removal-note">{selected.responseNote || 'Not recorded'}</dd></dl>}
    </section>}
  </section>;
}
