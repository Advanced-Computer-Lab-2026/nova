import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getSlotChangeFilterOptions, getSlotChangeRequests } from '../../api/slotChangeRequests.js';
import SlotChangeRequestDetails from './SlotChangeRequestDetails.jsx';
import { capitalize, EMPTY, formatDate, slotLabel, statusPillClass } from './slotChangeFormat.js';
import './slotChange.css';

// Search runs this long after the user stops typing, instead of on every key press.
const SEARCH_DELAY_MS = 300;

// Every filter starts as '' (= "All"). The names match the GET /api/slot-change-requests query parameters.
const EMPTY_FILTERS = Object.freeze({ status: '', advisor: '', course: '', submittedFrom: '', submittedTo: '' });

function SkeletonRows({ count = 4 }) {
  return (
    <div className="slot-change-skeleton" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => <span key={index} />)}
    </div>
  );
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

  if (selectedId) {
    return (
      <section className="auth-card slot-change" ref={cardRef}>
        <div className="slot-change-heading">
          <h2>Slot-change request</h2>
        </div>
        <SlotChangeRequestDetails token={token} requestId={selectedId} onBack={backToResults} />
      </section>
    );
  }

  return (
    <section className="auth-card slot-change" ref={cardRef}>
      <div className="slot-change-heading">
        <h2>Slot-change requests</h2>
        {!loading && !error && <span className="count-pill">{requests.length} {isFiltering ? 'found' : 'requests'} · {pendingCount} pending</span>}
      </div>
      <p className="section-hint">
        {isAdvisor
          ? 'Requests from the advising students assigned to you. Select a request to open its details.'
          : 'Requests from all advising students. Select a request to open its details.'}
      </p>

      <div>
        <input
          type="search"
          className="slot-change-search"
          aria-label="Search requests by student ID, student name or course code"
          placeholder="Search by student ID, student name or course code"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {filterOptions && (
        <div className="slot-change-filters">
          <label className="slot-change-filter">
            <span>Status</span>
            <select value={filters.status} onChange={(event) => changeFilter('status', event.target.value)}>
              <option value="">All statuses</option>
              {filterOptions.statuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
            </select>
          </label>
          <label className="slot-change-filter">
            <span>Advisor</span>
            <select value={filters.advisor} onChange={(event) => changeFilter('advisor', event.target.value)}>
              <option value="">{isAdvisor ? 'My assigned students' : 'All advisors'}</option>
              {!isAdvisor && filterOptions.advisors.map((advisor) => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
            </select>
          </label>
          <label className="slot-change-filter">
            <span>Course</span>
            <select value={filters.course} onChange={(event) => changeFilter('course', event.target.value)}>
              <option value="">All courses</option>
              {filterOptions.courses.map((course) => <option key={course.id} value={course.id}>{course.code} — {course.name}</option>)}
            </select>
          </label>
          <label className="slot-change-filter">
            <span>Submitted from</span>
            <input type="date" value={filters.submittedFrom} max={filters.submittedTo || undefined} onChange={(event) => changeFilter('submittedFrom', event.target.value)} aria-invalid={Boolean(dateError)} />
          </label>
          <label className="slot-change-filter">
            <span>Submitted to</span>
            <input type="date" value={filters.submittedTo} min={filters.submittedFrom || undefined} onChange={(event) => changeFilter('submittedTo', event.target.value)} aria-invalid={Boolean(dateError)} />
          </label>
          <div className="slot-change-filter-actions">
            <button type="button" className="secondary-button" onClick={clearAll} disabled={!isFiltering}>
              Clear filters
            </button>
          </div>
          {dateError && <p className="slot-change-field-error slot-change-filter-error" role="alert">{dateError}</p>}
        </div>
      )}
      {!filterOptions && !filterOptionsError && <SkeletonRows count={1} />}
      {filterOptionsError && (
        <div className="notice error slot-change-error" role="alert">
          <span>The filters could not be loaded. {filterOptionsError}</span>
          <button type="button" className="text-button" onClick={retry}>Retry</button>
        </div>
      )}

      {loading && requests.length === 0 && !error && <SkeletonRows count={4} />}
      {loading && requests.length > 0 && <p className="slot-change-muted slot-change-refreshing" role="status">Updating results…</p>}
      {error && (
        <div className="notice error slot-change-error" role="alert">
          <span>The requests could not be loaded. {error}</span>
          <button type="button" className="text-button" onClick={retry}>Retry</button>
        </div>
      )}

      {!loading && !error && !dateError && requests.length === 0 && (
        isFiltering ? (
          <div className="slot-change-empty">
            <p className="empty-state">No requests match your search or filters.</p>
            <button type="button" className="text-button" onClick={clearAll}>Clear filters</button>
          </div>
        ) : (
          <div className="slot-change-empty">
            <p className="empty-state">
              {isAdvisor
                ? 'None of your assigned advising students has made a slot-change request yet.'
                : 'No advising student has made a slot-change request yet.'}
            </p>
          </div>
        )
      )}

      {requests.length > 0 && !error && (
        <div className="table-wrap">
          <table className="student-table slot-change-cards slot-change-staff-table">
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Course</th>
                <th scope="col">Current slot</th>
                <th scope="col">Advisor</th>
                <th scope="col">Submitted</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.id} className="is-selectable" onClick={() => openRequest(request.id)}>
                  <td data-label="Student">
                    <button
                      type="button"
                      className="slot-change-link"
                      onClick={(event) => { event.stopPropagation(); openRequest(request.id); }}
                    >
                      {request.student?.fullName ?? EMPTY}
                    </button>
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
                  <td data-label="Submitted" className="slot-change-nowrap">{formatDate(request.submittedAt)}</td>
                  <td data-label="Status"><span className={statusPillClass(request.status)}>{request.statusLabel}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default StaffSlotChangeRequests;
