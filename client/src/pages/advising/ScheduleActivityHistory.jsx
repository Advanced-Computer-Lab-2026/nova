import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { apiRequest } from '../../api/apiClient.js';
import { FilterBar, FilterField } from '../../AdvisorStudents.jsx';
import { EmptyState, Pill, Skeleton } from '../pageKit.jsx';
import { CountUp, MagneticButton, StaggerList, staggerItem } from '../../theme/nebulaMotion.jsx';
import '../pageKit.css';
import '../schedule/draftWorkflow.css';

const EMPTY_FILTERS = { search: '', action: '', from: '', to: '' };

// Turns the chosen filters into query parameters. Dates are whole local days:
// "from" starts at 00:00 and "to" ends at 23:59:59.999 on the chosen day.
function filterParams(filters, studentId) {
  const params = new URLSearchParams();
  if (studentId) params.set('studentId', studentId);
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

export default function ScheduleActivityHistory({ token, studentId }) {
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
      const blob = await apiRequest(`/schedule-activity/export?${filterParams(appliedFilters, studentId).toString()}`, { token, responseType: 'blob' });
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
      const params = filterParams(chosenFilters, studentId);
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

  useEffect(() => { load(EMPTY_FILTERS); }, [token, studentId]);

  // Live search: results update a moment after the user stops typing, without pressing a button.
  useEffect(() => {
    if (filters.search.trim() === appliedRef.current.search.trim()) return undefined;
    const timer = setTimeout(() => load({ ...appliedRef.current, search: filters.search }), 300);
    return () => clearTimeout(timer);
  }, [filters.search]);

  function updateFilter(name, value) { setFilters(current => ({ ...current, [name]: value })); }
  // Search runs by itself as you type; the filters keep whatever search is in the box.
  function applyFilters(event) { event?.preventDefault(); load({ ...filters }); }
  // Removing one chip keeps the other applied filters and the search in the box.
  function removeFilter(name) {
    setFilters(current => ({ ...current, [name]: '' }));
    load({ ...appliedRef.current, search: filters.search, [name]: '' });
  }
  function clearFilters() { setFilters(current => ({ ...EMPTY_FILTERS, search: current.search })); load({ ...EMPTY_FILTERS, search: filters.search }); }

  const isFiltered = Object.values(appliedFilters).some(Boolean);
  const actionLabels = { processed: 'Schedule processed', reopened: 'Schedule reopened' };
  const chips = [
    appliedFilters.action && { name: 'action', text: `Action: ${actionLabels[appliedFilters.action]}` },
    appliedFilters.from && { name: 'from', text: `From: ${appliedFilters.from}` },
    appliedFilters.to && { name: 'to', text: `To: ${appliedFilters.to}` }
  ].filter(Boolean);
  const dateError = filters.from && filters.to && filters.from > filters.to;

  return <div className="kit-page schedule-activity-history">
    <header className="kit-header">
      <div>
        <p className="eyebrow">Audit history</p>
        <h1 id="schedule-activity-title">Schedule activity history</h1>
        <p className="kit-hint">{studentId ? `Processing and reopening history for ${studentId}.` : 'Review processing and reopening history across advising schedules.'}</p>
      </div>
      <div className="kit-header-actions">
        <MagneticButton type="button" disabled={loading || exporting || !activities.length} title={activities.length ? 'Download the displayed history as a CSV file' : 'There is no history to export'} onClick={exportHistory}>{exporting ? 'Exporting…' : 'Export CSV'}</MagneticButton>
      </div>
    </header>

    <section className="kit-card" aria-labelledby="schedule-activity-list-title">
      <div className="kit-card-heading">
        <div className="sh-heading"><h2 id="schedule-activity-list-title">Activity</h2><span className="sh-count" aria-label={`${counts.overall} entries`}><CountUp value={counts.overall} /></span></div>
      </div>

      <FilterBar
        id="history" label="Search and filter schedule activity" searchLabel="Search schedule activity"
        searchValue={filters.search} onSearchChange={value => updateFilter('search', value)}
        searchPlaceholder="Student ID, staff name or GUC email"
        searchHint="Student ID (e.g. 61-27272), staff name or staff email (e.g. name@guc.edu.eg)"
        activeCount={chips.length} chips={chips} onRemoveChip={removeFilter} onClearAll={clearFilters}
        canClear={Boolean(filters.action || filters.from || filters.to || chips.length)} panelTitle="Filter schedule activity"
        panelActions={closePanel => <button type="button" className="primary-button" disabled={loading || dateError} onClick={() => { applyFilters(); closePanel(); }}>Apply filters</button>}
      >
        <FilterField id="history-action" label="Action type" active={Boolean(filters.action)}>
          <select id="history-action" value={filters.action} onChange={e => updateFilter('action', e.target.value)}><option value="">All actions</option><option value="processed">Schedule processed</option><option value="reopened">Schedule reopened</option></select>
        </FilterField>
        <FilterField id="history-from" label="From" active={Boolean(filters.from)}>
          <input id="history-from" type="date" value={filters.from} max={filters.to || undefined} onChange={e => updateFilter('from', e.target.value)}/>
        </FilterField>
        <FilterField id="history-to" label="To" active={Boolean(filters.to)}>
          <input id="history-to" type="date" value={filters.to} min={filters.from || undefined} onChange={e => updateFilter('to', e.target.value)}/>
        </FilterField>
        {dateError && <p className="kit-field-error sh-filter-error" role="alert">The start date must be on or before the end date.</p>}
      </FilterBar>

      {error && <div className="notice error ah-error" role="alert"><span>{error}</span>{retry && <button className="secondary-button" type="button" disabled={loading || exporting} onClick={retry}>Try again</button>}</div>}
      {loading && <p className="visually-hidden" role="status">{filters.search.trim() ? 'Searching…' : 'Loading…'}</p>}
      {loading && !activities.length && !error && <Skeleton lines={4} label="Loading schedule activity" />}
      {activities.length ? <>
        {!loading && <p className="ah-search-hint" aria-live="polite">Showing <strong>{activities.length}</strong> of <strong>{counts.overall}</strong> entries</p>}
        <div className={`ah-list${loading ? ' is-loading' : ''}`} aria-busy={loading}>
          <StaggerList as="ol" className="ah-timeline">
            {activities.map((item, index) => <motion.li key={item._id} variants={index < 12 ? staggerItem : undefined} className={item.action === 'reopened' ? 'ah-entry is-reopened' : 'ah-entry'}>
              <div className="ah-entry-head">
                <div className="ah-entry-title">
                  <strong>{item.action === 'processed' ? 'Schedule processed' : 'Schedule reopened'}</strong>
                  <Pill tone={item.action === 'processed' ? 'success' : 'warning'}>{item.action === 'processed' ? 'Processed' : 'Reopened'}</Pill>
                </div>
                <time dateTime={item.occurredAt}>{formatDateTime(item.occurredAt)}</time>
              </div>
              <p className="ah-meta"><span>Student <b>{item.studentId}</b></span><span>Version <b>{item.scheduleVersion}</b></span></p>
              <p className="ah-meta"><span><b>{item.staffFullName}</b></span><span>{item.staffEmail}</span><span>{item.staffRole.replaceAll('_', ' ')}</span></p>
              {item.reopeningReason && <p className="ah-reason">Reason: {item.reopeningReason}</p>}
            </motion.li>)}
          </StaggerList>
        </div>
        {hasMore && <div className="ah-more"><button className="secondary-button" type="button" disabled={loading} onClick={() => load(appliedFilters, page + 1, true)}>{loading ? 'Loading…' : 'Load more history'}</button></div>}
      </> : !loading && !error && <EmptyState
        title={isFiltered ? 'No schedule activity matches your search or filters' : 'No schedule activity has been recorded yet'}
        action={isFiltered ? <button type="button" className="secondary-button" onClick={() => { setFilters(EMPTY_FILTERS); load(EMPTY_FILTERS); }}>Clear search and filters</button> : null}>
        {isFiltered ? 'Check the student ID or staff email, or remove a filter.' : 'Entries appear here when an advisor or coordinator processes or reopens a schedule.'}
      </EmptyState>}
    </section>
  </div>;
}
