import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getSlotChangeFilterOptions, getSlotChangeRequests } from '../../api/slotChangeRequests.js';
import SlotChangeRequestDetails from './SlotChangeRequestDetails.jsx';
import { capitalize, EMPTY, formatDate, slotLabel, statusTone } from './slotChangeFormat.js';
import { EmptyState, Pill, Skeleton } from '../pageKit.jsx';
import '../pageKit.css';
import './slotChange.css';

// Search runs this long after the user stops typing, instead of on every key press.
const SEARCH_DELAY_MS = 300;

// Every filter starts as '' (= "All"). The names match the GET /api/slot-change-requests query parameters.
const EMPTY_FILTERS = Object.freeze({ status: '', advisor: '', course: '', submittedFrom: '', submittedTo: '' });

function SkeletonRows({ count = 4 }) {
  return <Skeleton lines={count} rows label="Loading requests" />;
}

const FILTER_LABELS = { status: 'Status', advisor: 'Advisor', course: 'Course', submittedFrom: 'Submitted from', submittedTo: 'Submitted to' };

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

// The other filters open from a "Filters" button; the search box stays visible next to it.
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
    {isPhone && <div className="sc-filter-backdrop" aria-hidden="true" />}
    <div id="sc-filter-panel" ref={panelRef} className={isPhone ? 'sc-filter-panel is-drawer' : 'sc-filter-panel'} role="dialog" aria-label="Filter slot-change requests">
      <h3>Filters</h3>
      <div className="sc-filter-grid">{children}</div>
      <div className="sc-filter-actions">
        <button type="button" className="secondary-button" onClick={onClearAll} disabled={!canClear}>Clear all</button>
        <button type="button" className="primary-button" onClick={() => close(true)}>Close</button>
      </div>
    </div>
  </>;
  const host = isPhone && open ? document.querySelector('.app-shell') || document.body : null;
  return <div className="sc-filter-anchor">
    <button ref={buttonRef} type="button" className={`secondary-button sc-filter-button${activeCount ? ' is-active' : ''}`} aria-expanded={open} aria-controls="sc-filter-panel" onClick={() => setOpen(value => !value)}>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>Filters{activeCount ? ` (${activeCount})` : ''}
    </button>
    {!host && panel}
    {host && createPortal(panel, host)}
  </div>;
}

// Req 43: Advisors see requests from their assigned advising students; Coordinators see all.
// Req 44: search by student ID, student name or course code.
// Req 45: filter by status, Advisor, course and submission date (search and filters work together).
// Req 46: select a request from the results to open its details.
function StaffSlotChangeRequests({ session }) {
  const { token, user } = session;
  const isAdvisor = user.role === 'advisor';
  const cardRef = useRef(null);
  // The id of the open request, or null while the list is shown. This component stays
  // on screen either way, so the search and filters are kept when going back.
  const [selectedId, setSelectedId] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [filterOptions, setFilterOptions] = useState(null);
  const [filterOptionsError, setFilterOptionsError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getSlotChangeFilterOptions(token)
      .then((result) => { if (!cancelled) setFilterOptions(result); })
      .catch((fetchError) => { if (!cancelled) setFilterOptionsError(fetchError.message); });
    return () => { cancelled = true; };
  }, [token, reloadKey]);

  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(search.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const dateError = filters.submittedFrom && filters.submittedTo && filters.submittedFrom > filters.submittedTo
    ? 'The "from" date must be on or before the "to" date.'
    : '';

  useEffect(() => {
    if (dateError) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    getSlotChangeRequests(token, { search: appliedSearch, ...filters }, controller.signal)
      .then((result) => setRequests(result.requests))
      .catch((fetchError) => {
        if (fetchError.name === 'AbortError') return;
        setError(fetchError.message);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, appliedSearch, filters, dateError, reloadKey]);

  function changeFilter(name, value) {
    setFilters((current) => ({ ...current, [name]: value }));
  }

  // "Clear filters" also clears the search, so one click brings back the full list.
  function clearAll() {
    setSearch('');
    setAppliedSearch('');
    setFilters(EMPTY_FILTERS);
  }

  const retry = useCallback(() => setReloadKey((key) => key + 1), []);

  function openRequest(id) {
    setSelectedId(id);
    cardRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function backToResults() {
    setSelectedId(null);
    // A decision made in the details may have changed a status, so refresh the list.
    retry();
    cardRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  const isFiltering = search.trim() !== '' || Object.values(filters).some((value) => value !== '');
  const pendingCount = requests.filter((request) => request.status === 'pending').length;

  const activeKeys = Object.keys(FILTER_LABELS).filter((key) => filters[key]);
  function chipText(key) {
    const value = filters[key];
    if (key === 'status') return filterOptions?.statuses.find((item) => item.value === value)?.label ?? value;
    if (key === 'advisor') return filterOptions?.advisors.find((item) => item.id === value)?.fullName ?? value;
    if (key === 'course') return filterOptions?.courses.find((item) => item.id === value)?.code ?? value;
    return value;
  }

  if (selectedId) {
    return (
      <div className="kit-page slot-change" ref={cardRef}>
        <section className="kit-card">
          <SlotChangeRequestDetails token={token} requestId={selectedId} onBack={backToResults} />
        </section>
      </div>
    );
  }

  return (
    <div className="kit-page slot-change" ref={cardRef}>
      <header className="kit-header">
        <div>
          <h1>Slot-change requests</h1>
          <p className="kit-hint">
            {isAdvisor
              ? 'Requests from the advising students assigned to you. Select a request to open its details.'
              : 'Requests from all advising students. Select a request to open its details.'}
          </p>
        </div>
      </header>

      <section className="kit-card" aria-labelledby="sc-list-title">
        <div className="kit-card-heading">
          <div className="sc-heading">
            <h2 id="sc-list-title">Requests</h2>
            {!loading && !error && <span className="sc-count">{requests.length} {isFiltering ? 'found' : 'requests'} · {pendingCount} pending</span>}
          </div>
        </div>

        <div className="sc-toolbar" role="search">
          <label className="sc-search">
            <span className="visually-hidden">Search requests by student ID, student name or course code</span>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input
              type="search"
              placeholder="Search by student ID, student name or course code"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          {filterOptions && (
            <FilterPanel activeCount={activeKeys.length} canClear={isFiltering} onClearAll={clearAll}>
              <label className={filters.status ? 'sc-filter-field is-active' : 'sc-filter-field'}>
                <span>Status</span>
                <select value={filters.status} onChange={(event) => changeFilter('status', event.target.value)}>
                  <option value="">All statuses</option>
                  {filterOptions.statuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
                </select>
              </label>
              <label className={filters.advisor ? 'sc-filter-field is-active' : 'sc-filter-field'}>
                <span>Advisor</span>
                <select value={filters.advisor} onChange={(event) => changeFilter('advisor', event.target.value)}>
                  <option value="">{isAdvisor ? 'My assigned students' : 'All advisors'}</option>
                  {!isAdvisor && filterOptions.advisors.map((advisor) => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
                </select>
              </label>
              <label className={filters.course ? 'sc-filter-field is-active' : 'sc-filter-field'}>
                <span>Course</span>
                <select value={filters.course} onChange={(event) => changeFilter('course', event.target.value)}>
                  <option value="">All courses</option>
                  {filterOptions.courses.map((course) => <option key={course.id} value={course.id}>{course.code} — {course.name}</option>)}
                </select>
              </label>
              <label className={filters.submittedFrom ? 'sc-filter-field is-active' : 'sc-filter-field'}>
                <span>Submitted from</span>
                <input type="date" value={filters.submittedFrom} max={filters.submittedTo || undefined} onChange={(event) => changeFilter('submittedFrom', event.target.value)} aria-invalid={Boolean(dateError)} />
              </label>
              <label className={filters.submittedTo ? 'sc-filter-field is-active' : 'sc-filter-field'}>
                <span>Submitted to</span>
                <input type="date" value={filters.submittedTo} min={filters.submittedFrom || undefined} onChange={(event) => changeFilter('submittedTo', event.target.value)} aria-invalid={Boolean(dateError)} />
              </label>
            </FilterPanel>
          )}
        </div>

        {activeKeys.length > 0 && (
          <div className="sc-chips">
            <ul aria-label="Active filters">
              {activeKeys.map((key) => (
                <li key={key} className="sc-chip">
                  <span>{FILTER_LABELS[key]}: {chipText(key)}</span>
                  <button type="button" aria-label={`Remove filter ${FILTER_LABELS[key]}`} onClick={() => changeFilter(key, '')}>×</button>
                </li>
              ))}
            </ul>
            <button type="button" className="text-button" onClick={clearAll}>Clear all</button>
          </div>
        )}
        {dateError && <p className="sc-field-error" role="alert">{dateError}</p>}

        {!filterOptions && !filterOptionsError && <SkeletonRows count={1} />}
        {filterOptionsError && (
          <div className="notice error sc-error" role="alert">
            <span>The filters could not be loaded. {filterOptionsError}</span>
            <button type="button" className="secondary-button" onClick={retry}>Try again</button>
          </div>
        )}

        {loading && requests.length === 0 && !error && <SkeletonRows count={4} />}
        {loading && requests.length > 0 && <p className="sc-refreshing" role="status">Updating results…</p>}
        {error && (
          <div className="notice error sc-error" role="alert">
            <span>The requests could not be loaded. {error}</span>
            <button type="button" className="secondary-button" onClick={retry}>Try again</button>
          </div>
        )}

        {!loading && !error && !dateError && requests.length === 0 && (
          isFiltering ? (
            <EmptyState title="No matching requests" action={<button type="button" className="secondary-button" onClick={clearAll}>Clear search and filters</button>}>
              No requests match your search or filters.
            </EmptyState>
          ) : (
            <EmptyState title="No requests yet">
              {isAdvisor
                ? 'None of your assigned advising students has made a slot-change request yet.'
                : 'No advising student has made a slot-change request yet.'}
            </EmptyState>
          )
        )}

        {requests.length > 0 && !error && (
          <div className="kit-table-wrap" style={{ opacity: loading ? 0.6 : 1 }}>
            <table className="kit-table sc-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Course</th>
                  <th scope="col">Current slot</th>
                  <th scope="col">Advisor</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => (
                  <tr key={request.id} className="is-selectable" onClick={() => openRequest(request.id)}>
                    <td data-label="Student">
                      <strong>{request.student?.fullName ?? EMPTY}</strong>
                      <small>{request.student?.studentId ?? EMPTY}</small>
                    </td>
                    <td data-label="Course">
                      <strong>{request.course?.code ?? EMPTY}</strong>
                      <small>{capitalize(request.componentType)}</small>
                    </td>
                    <td data-label="Current slot">
                      {slotLabel(request.currentSlot)}
                      {request.hasPreferenceNote && <small>Has a preference note</small>}
                    </td>
                    <td data-label="Advisor">{request.student?.advisor?.fullName ?? 'No Advisor assigned'}</td>
                    <td data-label="Submitted" className="is-nowrap">{formatDate(request.submittedAt)}</td>
                    <td data-label="Status"><Pill tone={statusTone(request.status)}>{request.statusLabel}</Pill></td>
                    <td>
                      <div className="kit-row-actions">
                        <button
                          type="button"
                          className="secondary-button"
                          aria-label={`Open the request from ${request.student?.fullName ?? 'this student'}`}
                          onClick={(event) => { event.stopPropagation(); openRequest(request.id); }}
                        >
                          Open
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default StaffSlotChangeRequests;
