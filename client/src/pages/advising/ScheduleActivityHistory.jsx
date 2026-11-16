import { useEffect, useState } from 'react';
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

export default function ScheduleActivityHistory({ token }) {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const [activities, setActivities] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function load(chosenFilters, requestedPage = 1, append = false) {
    if (chosenFilters.from && chosenFilters.to && chosenFilters.from > chosenFilters.to) {
      setError('The start date must be on or before the end date.');
      return;
    }
    setLoading(true); setError('');
    try {
      const params = filterParams(chosenFilters);
      params.set('page', String(requestedPage));
      const result = await apiRequest(`/schedule-activity?${params.toString()}`, { token });
      setActivities(current => append ? [...current, ...(result.activities || [])] : (result.activities || []));
      setPage(result.page || requestedPage);
      setHasMore(Boolean(result.hasMore));
      setAppliedFilters(chosenFilters);
    }
    catch (loadError) { setError(loadError.message); } finally { setLoading(false); }
  }

  useEffect(() => { load(EMPTY_FILTERS); }, [token]);

  function updateFilter(name, value) { setFilters(current => ({ ...current, [name]: value })); }
  function applyFilters(event) { event.preventDefault(); load(filters); }
  function clearFilters() { setFilters(EMPTY_FILTERS); load(EMPTY_FILTERS); }

  const isFiltered = Object.values(appliedFilters).some(Boolean);

  return <section className="advising-panel schedule-activity-history" aria-labelledby="schedule-activity-title">
    <p className="requirement-label">Audit history</p><h2 id="schedule-activity-title">Schedule activity history</h2>
    <p>Review processing and reopening history across advising schedules.</p>
    <form className="activity-filters" onSubmit={applyFilters}>
      <div className="field activity-search"><label htmlFor="history-search">Search</label><p className="field-hint" id="history-search-hint">Student ID (e.g. 61-27272), staff name or staff email (e.g. name@guc.edu.eg)</p><input id="history-search" aria-describedby="history-search-hint" type="search" maxLength={100} value={filters.search} onChange={e => updateFilter('search', e.target.value)} placeholder="Student ID, staff name or GUC email"/></div>
      <div className="field"><label htmlFor="history-action">Action type</label><select id="history-action" value={filters.action} onChange={e => updateFilter('action', e.target.value)}><option value="">All actions</option><option value="processed">Schedule processed</option><option value="reopened">Schedule reopened</option></select></div>
      <div className="field"><label htmlFor="history-from">From</label><input id="history-from" type="date" value={filters.from} max={filters.to || undefined} onChange={e => updateFilter('from', e.target.value)}/></div>
      <div className="field"><label htmlFor="history-to">To</label><input id="history-to" type="date" value={filters.to} min={filters.from || undefined} onChange={e => updateFilter('to', e.target.value)}/></div>
      <div className="activity-filter-actions"><button className="primary-button" disabled={loading}>{loading ? 'Loading…' : 'Apply filters'}</button><button className="secondary-button" type="button" disabled={loading} onClick={clearFilters}>Clear</button></div>
    </form>
    {error && <div className="notice error" role="alert">{error}</div>}
    {activities.length ? <><div className="schedule-activity-list">{activities.map(item => <article key={item._id}><div><strong>{item.action === 'processed' ? 'Schedule processed' : 'Schedule reopened'}</strong><span>Student {item.studentId} · Version {item.scheduleVersion}</span></div><p>{item.staffFullName} · {item.staffEmail} · {item.staffRole.replaceAll('_', ' ')}</p><time dateTime={item.occurredAt}>{new Date(item.occurredAt).toLocaleString()}</time>{item.reopeningReason && <p>Reason: {item.reopeningReason}</p>}</article>)}</div>{hasMore && <button className="secondary-button" type="button" disabled={loading} onClick={() => load(appliedFilters, page + 1, true)}>{loading ? 'Loading…' : 'Load more history'}</button>}</> : !loading && <p className="empty-state">{isFiltered ? 'No schedule activity matches these filters.' : 'No schedule activity has been recorded yet.'}</p>}
  </section>;
}
