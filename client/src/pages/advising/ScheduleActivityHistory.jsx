import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';

const EMPTY_FILTERS = { search: '', action: '', from: '', to: '' };

// Turns the chosen filters into query parameters. Dates are whole local days:
// "from" starts at 00:00 and "to" ends at 23:59:59.999 on the chosen day.
function filterParams(filters) {
  const params = new URLSearchParams();
  if (filters.search.trim()) params.set('search', filters.search.trim());
  if (filters.action) params.set('action', filters.action);
  if (filters.from) params.set('from', new Date(`${filters.from}T00:00:00`).toISOString());
  if (filters.to) params.set('to', new Date(`${filters.to}T23:59:59.999`).toISOString());
  return params;
}

// Dates read the same here and in the exported CSV, in Cairo time: "12 Nov 2026, 18:45".
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
});
const formatDateTime = (value) => dateFormat.format(new Date(value));

// Server or connection failures get a message that says what happened and what to do next.
function friendlyError(error) {
  if (!error.status || error.status >= 500) return "Couldn't reach the server. Please try again in a moment.";
  return error.message;
}

export default function ScheduleActivityHistory({ token }) {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const [activities, setActivities] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [counts, setCounts] = useState({ matching: 0, overall: 0 });
  const [error, setError] = useState('');
  // What to run again when the user presses "Try again" after a failure.
  const [retry, setRetry] = useState(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const latestRequest = useRef(0);
  const appliedRef = useRef(EMPTY_FILTERS);

  // Req 126: downloads every entry matching the applied filters and search as a CSV file.
  async function exportHistory() {
    setExporting(true); setError(''); setRetry(null);
    try {
      const blob = await apiRequest(`/schedule-activity/export?${filterParams(appliedFilters).toString()}`, { token, responseType: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `schedule-activity-history-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link); link.click(); link.remove();
      URL.revokeObjectURL(url);
    }
    catch (exportError) { setError(friendlyError(exportError)); setRetry(() => exportHistory); } finally { setExporting(false); }
  }

  async function load(chosenFilters, requestedPage = 1, append = false) {
    if (chosenFilters.from && chosenFilters.to && chosenFilters.from > chosenFilters.to) {
      setError('The start date must be on or before the end date.');
      return;
    }
    const requestId = ++latestRequest.current;
    setLoading(true); setError(''); setRetry(null);
    try {
      const params = filterParams(chosenFilters);
      params.set('page', String(requestedPage));
      const result = await apiRequest(`/schedule-activity?${params.toString()}`, { token });
      // While typing, an older search can answer after a newer one; only the newest result is shown.
      if (requestId !== latestRequest.current) return;
      appliedRef.current = chosenFilters;
      setActivities(current => append ? [...current, ...(result.activities || [])] : (result.activities || []));
      setPage(result.page || requestedPage);
      setHasMore(Boolean(result.hasMore));
      setCounts({ matching: result.total ?? 0, overall: result.overallTotal ?? result.total ?? 0 });
      setAppliedFilters(chosenFilters);
    }
    catch (loadError) {
      if (requestId === latestRequest.current) {
        setError(friendlyError(loadError));
        setRetry(() => () => load(chosenFilters, requestedPage, append));
      }
    }
    finally { if (requestId === latestRequest.current) setLoading(false); }
  }

  useEffect(() => { load(EMPTY_FILTERS); }, [token]);

  // Live search: results update a moment after the user stops typing, without pressing a button.
  useEffect(() => {
    if (filters.search.trim() === appliedRef.current.search.trim()) return undefined;
    const timer = setTimeout(() => load({ ...appliedRef.current, search: filters.search }), 300);
    return () => clearTimeout(timer);
  }, [filters.search]);

  function updateFilter(name, value) { setFilters(current => ({ ...current, [name]: value })); }
  // Search runs by itself as you type; the filters keep whatever search is in the box.
  function applyFilters(event) { event.preventDefault(); load({ ...filters }); }
  function clearFilters() { setFilters(current => ({ ...EMPTY_FILTERS, search: current.search })); load({ ...EMPTY_FILTERS, search: filters.search }); }

  const isFiltered = Object.values(appliedFilters).some(Boolean);

  return <section className="advising-panel schedule-activity-history" aria-labelledby="schedule-activity-title">
    <p className="requirement-label">Audit history</p><h2 id="schedule-activity-title">Schedule activity history</h2>
    <p>Review processing and reopening history across advising schedules.</p>
    <form className="activity-search-form" role="search" onSubmit={event => event.preventDefault()}>
      <div className="field"><label htmlFor="history-search">Search</label><p className="field-hint" id="history-search-hint">Student ID (e.g. 61-27272), staff name or staff email (e.g. name@guc.edu.eg)</p>
        <div className="activity-search-row"><input id="history-search" aria-describedby="history-search-hint" type="search" maxLength={100} value={filters.search} onChange={e => updateFilter('search', e.target.value)} placeholder="Student ID, staff name or GUC email"/></div>
      </div>
    </form>
    <form className="activity-filters" onSubmit={applyFilters}>
      <div className="field"><label htmlFor="history-action">Action type</label><select id="history-action" value={filters.action} onChange={e => updateFilter('action', e.target.value)}><option value="">All actions</option><option value="processed">Schedule processed</option><option value="reopened">Schedule reopened</option></select></div>
      <div className="field"><label htmlFor="history-from">From</label><input id="history-from" type="date" value={filters.from} max={filters.to || undefined} onChange={e => updateFilter('from', e.target.value)}/></div>
      <div className="field"><label htmlFor="history-to">To</label><input id="history-to" type="date" value={filters.to} min={filters.from || undefined} onChange={e => updateFilter('to', e.target.value)}/></div>
      <div className="activity-filter-actions"><button className="primary-button" disabled={loading}>Apply filters</button><button className="secondary-button" type="button" disabled={loading} onClick={clearFilters}>Clear filters</button><button className="secondary-button activity-export" type="button" disabled={loading || exporting || !activities.length} title={activities.length ? 'Download the displayed history as a CSV file' : 'There is no history to export'} onClick={exportHistory}>{exporting ? 'Exporting…' : 'Export CSV'}</button></div>
    </form>
    {error && <div className="notice error activity-error" role="alert"><span>{error}</span>{retry && <button className="secondary-button" type="button" disabled={loading || exporting} onClick={retry}>Try again</button>}</div>}
    {loading && <p className="activity-count" role="status">{filters.search.trim() ? 'Searching…' : 'Loading…'}</p>}
    {activities.length ? <>{!loading && <p className="activity-count" aria-live="polite">Showing <strong>{activities.length}</strong> of <strong>{counts.overall}</strong> entries</p>}<div className={`schedule-activity-list${loading ? ' is-loading' : ''}`} aria-busy={loading}>{activities.map(item => <article key={item._id}><div><strong>{item.action === 'processed' ? 'Schedule processed' : 'Schedule reopened'}</strong><span>Student {item.studentId} · Version {item.scheduleVersion}</span></div><p>{item.staffFullName} · {item.staffEmail} · {item.staffRole.replaceAll('_', ' ')}</p><time dateTime={item.occurredAt}>{formatDateTime(item.occurredAt)}</time>{item.reopeningReason && <p>Reason: {item.reopeningReason}</p>}</article>)}</div>{hasMore && <button className="secondary-button" type="button" disabled={loading} onClick={() => load(appliedFilters, page + 1, true)}>{loading ? 'Loading…' : 'Load more history'}</button>}</> : !loading && !error && <p className="empty-state">{isFiltered ? 'No schedule activity matches your search or filters.' : 'No schedule activity has been recorded yet.'}</p>}
  </section>;
}
