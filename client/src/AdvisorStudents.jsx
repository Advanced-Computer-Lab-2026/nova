import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import StudentPreferencesView, { CreateAdvisingDraft } from './StudentPreferencesView.jsx';
import AcademicRecordPanel from './pages/academic/AcademicRecordPanel.jsx';
import AdvisingOverview from './pages/advisingOverview/AdvisingOverview.jsx';
import { MeetingHistory } from './pages/appointments/Appointments.jsx';
import { EmptyState, formatDateTime, Pill, Skeleton } from './pages/pageKit.jsx';
import { StaggerList, staggerItem } from './theme/nebulaMotion.jsx';
import { motion } from 'motion/react';
import './pages/pageKit.css';
import './pages/schedule/draftWorkflow.css';

const EMPTY_FILTERS = { advisor: '', major: '', advisingReason: '', workflowStatus: '', pendingRequestType: '' };

const formatLabel = value => (value ? String(value).replaceAll('_', ' ') : '—');

// Ring colour of the avatar and tone of the status pill, by workflow status (always shown with words too).
const STATUS_TONES = { Processed: 'success', 'Ready for Student Review': 'warning', Draft: 'violet', 'Not Started': 'muted' };
const statusTone = status => STATUS_TONES[status] ?? 'info';
const initials = name => String(name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('');

// Phones get a slide-in drawer instead of the popover (same as the student directory).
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

function SearchIcon() {
  return <svg className="sh-search-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
}
function FilterIcon() {
  return <svg className="sh-filter-icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>;
}

// The search box stays visible; the other filters open from a "Filters" button, and the active ones
// show as removable chips with "Clear all". Used by the advising students, the schedule history and
// the finance records. `fields` are rendered inside the panel by the page (`children`).
export function FilterBar({
  id, label, searchLabel, searchValue, onSearchChange, searchPlaceholder, searchHint, onSearchSubmit,
  activeCount, chips, onRemoveChip, onClearAll, canClear, panelTitle, panelActions, toolbarActions, children
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const isPhone = useIsPhone();

  function close(returnFocus) {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }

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

  const panel = open && (
    <>
      {isPhone && <div className="sh-filter-backdrop" aria-hidden="true" />}
      <div id={`${id}-panel`} ref={panelRef} className={isPhone ? 'sh-filter-panel is-drawer' : 'sh-filter-panel'} role="dialog" aria-label={panelTitle}>
        <h3>Filters</h3>
        <div className="sh-filter-grid">{children}</div>
        <div className="sh-filter-actions">
          <button type="button" className="secondary-button" onClick={onClearAll} disabled={!canClear}>Clear all</button>
          {panelActions ? panelActions(() => close(true)) : <button type="button" className="primary-button" onClick={() => close(true)}>Apply filters</button>}
        </div>
      </div>
    </>
  );
  const host = isPhone && open ? document.querySelector('.app-shell') || document.body : null;

  // Pages without a search (no onSearchChange) get only the Filters button and chips.
  const search = onSearchChange && (
    <div className="sh-search">
      <label className="visually-hidden" htmlFor={`${id}-search`}>{searchLabel}</label>
      <SearchIcon />
      <input id={`${id}-search`} type="search" value={searchValue} onChange={event => onSearchChange(event.target.value)}
        placeholder={searchPlaceholder} maxLength={100} aria-describedby={searchHint ? `${id}-search-hint` : undefined} />
    </div>
  );

  return (
    <div aria-label={label}>
      {onSearchSubmit ? (
        <form className="sh-toolbar" role="search" onSubmit={event => { event.preventDefault(); onSearchSubmit(); }}>
          {search}
          <button type="submit" className="secondary-button sh-filter-button">Search</button>
          <div className="sh-filter-anchor">
            <button ref={buttonRef} type="button" className={`secondary-button sh-filter-button ${activeCount ? 'is-active' : ''}`}
              aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen(value => !value)}>
              <FilterIcon />Filters{activeCount ? ` (${activeCount})` : ''}
            </button>
            {!host && panel}
          </div>
          {/* Optional extra buttons in the same row (e.g. Refresh). */}
          {toolbarActions}
        </form>
      ) : (
        <div className="sh-toolbar" role="search">
          {search}
          <div className="sh-filter-anchor">
            <button ref={buttonRef} type="button" className={`secondary-button sh-filter-button ${activeCount ? 'is-active' : ''}`}
              aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen(value => !value)}>
              <FilterIcon />Filters{activeCount ? ` (${activeCount})` : ''}
            </button>
            {!host && panel}
          </div>
          {/* Optional extra buttons in the same row (e.g. Refresh). */}
          {toolbarActions}
        </div>
      )}
      {host && createPortal(panel, host)}
      {searchHint && <p className="ah-search-hint" id={`${id}-search-hint`}>{searchHint}</p>}
      {chips.length > 0 && (
        <div className="sh-chips">
          <ul aria-label="Active filters">
            {chips.map(chip => (
              <li key={chip.name} className="sh-chip">
                <span>{chip.text}</span>
                <button type="button" aria-label={`Remove filter ${chip.text}`} onClick={() => onRemoveChip(chip.name)}>×</button>
              </li>
            ))}
          </ul>
          {!open && <button type="button" className="text-button" onClick={onClearAll}>Clear all</button>}
        </div>
      )}
    </div>
  );
}

// One filter inside the panel: label above, highlighted while it is on.
export function FilterField({ id, label, active, children }) {
  return <label className={active ? 'sh-filter-field is-active' : 'sh-filter-field'} htmlFor={id}><span>{label}</span>{children}</label>;
}

const FILTER_LABELS = { advisor: 'Advisor', major: 'Major', advisingReason: 'Advising reason', workflowStatus: 'Schedule status', pendingRequestType: 'Pending request' };

function AdvisorStudents({ token, request }) {
  const [options, setOptions] = useState(null);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [opening, setOpening] = useState(null);
  const [reload, setReload] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    request('/advisor/students/filters', token)
      .then(setOptions)
      .catch(fetchError => setError(fetchError.message));
  }, [token, request]);

  // Reload the list whenever the search text or a filter changes (Req 50, 51, 52).
  useEffect(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });

    const timer = setTimeout(() => {
      setLoading(true);
      setError('');
      request(`/advisor/students?${params}`, token)
        .then(result => { setStudents(result.students); setLoaded(true); })
        .catch(fetchError => setError(fetchError.message))
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [search, filters, token, request, reload]);

  async function openStudent(id) {
    if (opening) return;
    setError('');
    setOpening(id);
    try {
      const result = await request(`/advisor/students/${id}`, token);
      setSelected(result.student);
    } catch (fetchError) {
      setError(fetchError.message);
    } finally {
      setOpening(null);
    }
  }

  function updateFilter(key, value) {
    setFilters(current => ({ ...current, [key]: value }));
  }

  function clearFilters() {
    setSearch('');
    setFilters(EMPTY_FILTERS);
  }

  // The logged-in advisor, so their own students can be marked in the list.
  const myId = options?.advisors.find(advisor => advisor.isMe)?.id;

  const hasFilters = search || Object.values(filters).some(Boolean);
  const activeCount = Object.values(filters).filter(Boolean).length;

  // The words on an active-filter chip: the same words as in the dropdown.
  function chipValue(key, value) {
    if (key === 'advisor') {
      if (value === 'me') return 'My assigned students';
      if (value === 'unassigned') return 'Unassigned';
      return options?.advisors.find(advisor => advisor.id === value)?.fullName ?? value;
    }
    return formatLabel(value);
  }
  const chips = Object.keys(EMPTY_FILTERS).filter(key => filters[key]).map(key => ({ name: key, text: `${FILTER_LABELS[key]}: ${chipValue(key, filters[key])}` }));

  // Req 53: advising details of the selected student.
  if (selected) {
    return (
      <div className="kit-page">
        <button type="button" className="kit-back" onClick={() => setSelected(null)}>← Back to advising students</button>
        <section className="kit-card" aria-labelledby="advising-student-name">
          <div className="as-idcard">
            <span className={`as-avatar is-${statusTone(selected.workflowStatus)}`} aria-hidden="true">{initials(selected.fullName)}</span>
            <div>
              <h2 id="advising-student-name">{selected.fullName}</h2>
              <p>
                <span>{selected.studentId}</span>
                <span>{selected.major || '—'}</span>
                <span>Semester {selected.currentSemester ?? '—'}</span>
                {selected.academicStanding && <Pill tone={/probation/i.test(selected.academicStanding) ? 'warning' : 'success'}>{selected.academicStanding}</Pill>}
                <Pill tone={selected.isActive ? 'success' : 'danger'}>{selected.isActive ? 'Active' : 'Inactive'}</Pill>
              </p>
            </div>
          </div>
          {error && <div className="notice error" role="alert">{error}</div>}
          <h3 className="kit-section-title">Advising details</h3>
          <dl className="kit-details">
            <div><dt>GUC email</dt><dd>{selected.email}</dd></div>
            <div><dt>GPA</dt><dd>{selected.gpa ?? '—'}</dd></div>
            <div><dt>Completed hours</dt><dd>{selected.completedHours ?? '—'}</dd></div>
            <div><dt>Advising reason</dt><dd>{formatLabel(selected.advisingReason)}</dd></div>
            <div><dt>Assigned advisor</dt><dd>{selected.assignedAdvisor ? `${selected.assignedAdvisor.fullName} · ${selected.assignedAdvisor.email}` : 'Unassigned'}</dd></div>
            <div><dt>Workflow status</dt><dd>{selected.workflowStatus ? <Pill tone={statusTone(selected.workflowStatus)}>{formatLabel(selected.workflowStatus)}</Pill> : '—'}</dd></div>
            <div><dt>Blocking step</dt><dd>{formatLabel(selected.blockingStep)}</dd></div>
            <div><dt>Pending request</dt><dd>{formatLabel(selected.pendingRequestType)}</dd></div>
            <div><dt>Last update</dt><dd>{formatDateTime(selected.lastUpdatedAt)}</dd></div>
            <div><dt>Account status</dt><dd>{selected.isActive ? 'Active' : 'Inactive'}</dd></div>
          </dl>
        </section>
        <section className="kit-card as-section">
          <h2>Advising overview</h2>
          <AdvisingOverview token={token} studentId={selected.id} />
        </section>
        <section className="kit-card as-section">
          <h2>Advising meeting history</h2>
          <MeetingHistory token={token} studentId={selected.id} />
        </section>
        <section className="kit-card as-section">
          <h2>Scheduling preferences</h2>
          <StudentPreferencesView studentId={selected.id} token={token} request={request} />
          {/* Only the assigned Advisor can work on the draft and its mandatory courses; others see why instead of an error. */}
          {selected.assignedAdvisor?.id && String(selected.assignedAdvisor.id) === String(myId)
            ? <CreateAdvisingDraft studentId={selected.id} token={token} request={request} />
            : <div className="notice" role="note">
                {selected.assignedAdvisor
                  ? `Only ${selected.studentId}'s assigned Advisor, ${selected.assignedAdvisor.fullName}, can create or edit the draft schedule and its mandatory courses. You can still view the preferences above.`
                  : 'This student has no assigned Advisor yet, so no one can create a draft schedule for them. A Coordinator assigns Advisors.'}
              </div>}
        </section>
        <section className="kit-card as-section">
          <h2>Academic history</h2>
          <AcademicRecordPanel token={token} studentId={selected.id} />
        </section>
        <button type="button" className="kit-back" onClick={() => setSelected(null)}>← Back to advising students</button>
      </div>
    );
  }

  return (
    <section className="kit-card" aria-labelledby="advising-students-title">
      <div className="kit-card-heading">
        <div className="sh-heading"><h2 id="advising-students-title">Advising students</h2><span className="sh-count" aria-label={`${students.length} students`}>{students.length}</span></div>
        <p>Search by student ID, full name or GUC email, and combine filters to narrow the list.</p>
      </div>

      <FilterBar
        id="advising-students" label="Search and filter advising students" searchLabel="Search advising students"
        searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search e.g. 64-12345, name or email"
        activeCount={activeCount} chips={chips} onRemoveChip={key => updateFilter(key, '')}
        onClearAll={clearFilters} canClear={Boolean(hasFilters)} panelTitle="Filter advising students"
      >
        <FilterField id="as-filter-advisor" label="Advisor" active={Boolean(filters.advisor)}>
          <select id="as-filter-advisor" value={filters.advisor} onChange={e => updateFilter('advisor', e.target.value)}>
            <option value="">All advisors</option>
            <option value="me">My assigned students</option>
            <option value="unassigned">Unassigned</option>
            {options?.advisors.filter(advisor => !advisor.isMe).map(advisor => (
              <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>
            ))}
          </select>
        </FilterField>
        <FilterField id="as-filter-major" label="Major" active={Boolean(filters.major)}>
          <select id="as-filter-major" value={filters.major} onChange={e => updateFilter('major', e.target.value)}>
            <option value="">All majors</option>
            {options?.majors.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </FilterField>
        <FilterField id="as-filter-reason" label="Advising reason" active={Boolean(filters.advisingReason)}>
          <select id="as-filter-reason" value={filters.advisingReason} onChange={e => updateFilter('advisingReason', e.target.value)}>
            <option value="">All advising reasons</option>
            {options?.advisingReasons.map(value => <option key={value} value={value}>{formatLabel(value)}</option>)}
          </select>
        </FilterField>
        <FilterField id="as-filter-status" label="Schedule status" active={Boolean(filters.workflowStatus)}>
          <select id="as-filter-status" value={filters.workflowStatus} onChange={e => updateFilter('workflowStatus', e.target.value)}>
            <option value="">All schedule statuses</option>
            {options?.workflowStatuses.map(value => <option key={value} value={value}>{formatLabel(value)}</option>)}
          </select>
        </FilterField>
        <FilterField id="as-filter-request" label="Pending request type" active={Boolean(filters.pendingRequestType)}>
          <select id="as-filter-request" value={filters.pendingRequestType} onChange={e => updateFilter('pendingRequestType', e.target.value)}>
            <option value="">All pending requests</option>
            {options?.pendingRequestTypes.map(value => <option key={value} value={value}>{formatLabel(value)}</option>)}
          </select>
        </FilterField>
      </FilterBar>

      {error && (
        <div className="notice error ah-error" role="alert">
          <span>{error}</span>
          <button type="button" className="secondary-button" onClick={() => setReload(value => value + 1)} disabled={loading}>Try again</button>
        </div>
      )}

      {loading && !loaded ? <Skeleton lines={6} rows label="Loading advising students" /> : students.length ? (
        <div className="kit-table-wrap" aria-busy={loading} style={{ opacity: loading ? 0.6 : 1 }}>
          <table className="kit-table as-table">
            <thead>
              <tr>
                <th>Student</th><th>Advisor</th><th>Workflow status</th><th>Blocking step</th><th>Last update</th><th><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <StaggerList as="tbody">
              {students.map((student, index) => (
                <motion.tr key={student.id} variants={index < 12 ? staggerItem : undefined} className="is-selectable"
                  onClick={() => openStudent(student.id)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && openStudent(student.id)}>
                  <td className="as-cell-person" data-label="Student">
                    <div className="as-person">
                      <span className={`as-avatar is-${statusTone(student.workflowStatus)}`} aria-hidden="true">{initials(student.fullName)}</span>
                      <div><strong>{student.fullName}</strong><small>{student.studentId} · {student.email}</small></div>
                    </div>
                  </td>
                  <td data-label="Advisor">
                    {student.assignedAdvisor?.fullName || 'Unassigned'}
                    {student.assignedAdvisor && student.assignedAdvisor.id === myId && <span className="as-you"><Pill tone="info">You</Pill></span>}
                  </td>
                  <td data-label="Workflow status">{student.workflowStatus ? <Pill tone={statusTone(student.workflowStatus)}>{formatLabel(student.workflowStatus)}</Pill> : '—'}</td>
                  <td data-label="Blocking step">{formatLabel(student.blockingStep)}</td>
                  <td data-label="Last update" className="is-nowrap">{formatDateTime(student.lastUpdatedAt)}</td>
                  <td className="as-cell-actions">
                    <div className="kit-row-actions">
                      <button type="button" className="secondary-button as-open" disabled={Boolean(opening)}
                        onClick={event => { event.stopPropagation(); openStudent(student.id); }}
                        aria-label={`Open ${student.fullName}'s advising details`}>
                        {opening === student.id ? 'Opening…' : 'Open'}
                      </button>
                    </div>
                  </td>
                </motion.tr>
              ))}
            </StaggerList>
          </table>
        </div>
      ) : !error && (
        <EmptyState
          title={hasFilters ? 'No advising students match your search' : 'No advising students yet'}
          action={hasFilters ? <button type="button" className="secondary-button" onClick={clearFilters}>Clear search and filters</button> : null}
        >
          {hasFilters ? 'Check the student ID, name or email, or remove a filter.' : 'Advising students appear here once they are added to the advising system.'}
        </EmptyState>
      )}
    </section>
  );
}

export default AdvisorStudents;
