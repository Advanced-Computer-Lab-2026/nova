import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Every filter starts as '' (= "All"). The names match the GET /api/students query parameters.
export const EMPTY_FILTERS = Object.freeze({
  studentType: '',
  advisor: '',
  major: '',
  semester: '',
  academicStanding: '',
  workflowStatus: '',
  blockingStep: '',
  accountStatus: ''
});

const FILTER_LABELS = {
  studentType: 'Student type',
  advisor: 'Assigned Advisor',
  major: 'Major',
  semester: 'Current semester',
  academicStanding: 'Academic standing',
  workflowStatus: 'Workflow status',
  blockingStep: 'Blocking step',
  accountStatus: 'Account status'
};

export function countActiveFilters(values) {
  return Object.values(values).filter((value) => value !== '').length;
}

// The words shown on an active-filter chip: the same words as in the dropdown.
function valueLabel(name, value, options) {
  const { none } = options;
  switch (name) {
    case 'studentType': return options.studentTypes.find((type) => type.value === value)?.label ?? value;
    case 'advisor': return value === none ? 'No Advisor assigned' : options.advisors.find((advisor) => advisor.id === value)?.fullName ?? value;
    case 'semester': return `Semester ${value}`;
    case 'workflowStatus': return value === none ? 'No status (—)' : value;
    case 'blockingStep': return value === none ? 'Nothing blocking (—)' : value;
    case 'accountStatus': return options.accountStatuses.find((status) => status.value === value)?.label ?? value;
    default: return value;
  }
}

// Phones get a slide-in drawer instead of the popover.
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

function FilterSelect({ name, value, onChange, allLabel, children }) {
  return (
    <label className={value !== '' ? 'filter-field is-active' : 'filter-field'}>
      <span>{FILTER_LABELS[name]}</span>
      <select value={value} onChange={(event) => onChange(name, event.target.value)}>
        <option value="">{allLabel}</option>
        {children}
      </select>
    </label>
  );
}

// Req 8: the filter panel with all eight filters. Filters apply as soon as they change and
// work together with each other and with the search box. Esc or a click outside closes it.
function StudentFilters({ id, open, onClose, buttonRef, options, values, onChange, onClear, canClear }) {
  const { none } = options;
  const panelRef = useRef(null);
  const closeRef = useRef(onClose);
  const isPhone = useIsPhone();

  useEffect(() => { closeRef.current = onClose; });

  // Opening moves focus into the panel.
  useEffect(() => {
    if (open) panelRef.current?.querySelector('select')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    function handleKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current(true);
      }
    }
    function handlePointer(event) {
      if (panelRef.current?.contains(event.target) || buttonRef.current?.contains(event.target)) return;
      // Focus goes back to the Filters button, unless the click landed on another control.
      closeRef.current(!event.target.closest('input, select, textarea, button, a, [tabindex]'));
    }
    document.addEventListener('keydown', handleKey);
    document.addEventListener('pointerdown', handlePointer);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('pointerdown', handlePointer);
    };
  }, [open, buttonRef]);

  if (!open) return null;

  const panel = (
    <>
      {isPhone && <div className="filter-backdrop" aria-hidden="true" />}
      <div id={id} ref={panelRef} className={isPhone ? 'filter-panel is-drawer' : 'filter-panel'} role="dialog" aria-label="Filter students">
        <h3 className="filter-panel-title">Filters</h3>
        <div className="filter-panel-grid">
          <FilterSelect name="studentType" value={values.studentType} onChange={onChange} allLabel="All types">
            {options.studentTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
          </FilterSelect>

          <FilterSelect name="advisor" value={values.advisor} onChange={onChange} allLabel="All advisors">
            <option value={none}>No Advisor assigned</option>
            {options.advisors.map((advisor) => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
          </FilterSelect>

          <FilterSelect name="major" value={values.major} onChange={onChange} allLabel="All majors">
            {options.majors.map((major) => <option key={major} value={major}>{major}</option>)}
          </FilterSelect>

          <FilterSelect name="semester" value={values.semester} onChange={onChange} allLabel="All semesters">
            {options.semesters.map((semester) => <option key={semester} value={semester}>Semester {semester}</option>)}
          </FilterSelect>

          <FilterSelect name="academicStanding" value={values.academicStanding} onChange={onChange} allLabel="All standings">
            {options.academicStandings.map((standing) => <option key={standing} value={standing}>{standing}</option>)}
          </FilterSelect>

          <FilterSelect name="workflowStatus" value={values.workflowStatus} onChange={onChange} allLabel="All statuses">
            {options.workflowStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
            <option value={none}>No status (—)</option>
          </FilterSelect>

          <FilterSelect name="blockingStep" value={values.blockingStep} onChange={onChange} allLabel="All blocking steps">
            {options.blockingSteps.map((step) => <option key={step} value={step}>{step}</option>)}
            <option value={none}>Nothing blocking (—)</option>
          </FilterSelect>

          <FilterSelect name="accountStatus" value={values.accountStatus} onChange={onChange} allLabel="All accounts">
            {options.accountStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
          </FilterSelect>
        </div>

        <div className="filter-panel-actions">
          <button type="button" className="secondary-button" onClick={onClear} disabled={!canClear}>Clear all</button>
          <button type="button" className="primary-button" onClick={() => onClose(true)}>Close</button>
        </div>
      </div>
    </>
  );

  // The drawer is placed on the app shell so the glass card around it cannot clip it.
  const host = isPhone ? document.querySelector('.app-shell') || document.body : null;
  return host ? createPortal(panel, host) : panel;
}

// The active filters as removable chips under the search bar.
export function ActiveFilterChips({ options, values, onChange, onClear }) {
  const active = Object.keys(EMPTY_FILTERS).filter((name) => values[name] !== '');
  if (active.length === 0) return null;

  return (
    <div className="active-filters">
      <ul aria-label="Active filters">
        {active.map((name) => {
          const text = `${FILTER_LABELS[name]}: ${options ? valueLabel(name, values[name], options) : values[name]}`;
          return (
            <li key={name} className="active-filter-chip">
              <span>{text}</span>
              <button type="button" aria-label={`Remove filter ${text}`} onClick={() => onChange(name, '')}>×</button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="text-button" onClick={onClear}>Clear all</button>
    </div>
  );
}

export default StudentFilters;
