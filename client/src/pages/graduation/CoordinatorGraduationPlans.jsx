import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getGraduationPlan, getSubmittedPlanFilterOptions } from '../../api/graduationPlans.js';
import { FieldError, formatDay, Skeleton } from '../pageKit.jsx';
import OverviewDialog from '../advisingOverview/OverviewDialog.jsx';
import { PLAN_STATUS } from './planFormat.js';
import CoordinatorPlanView from './CoordinatorPlanView.jsx';
import SubmittedGraduationPlans from './SubmittedGraduationPlans.jsx';
import GraduationPlanDecision from './GraduationPlanDecision.jsx';
import { Toast } from '../exitExams/ExitExamDecision.jsx';

// Coordinator page for graduation plans.
// Req 110: view every submitted graduation plan and its status, and open one read-only.
// Private drafts are never shown.
// Req 111: filter the submitted plans by status, Advisor and submission date (combinable).
// Req 112: search by student ID, Advisor name or GUC email (combines with the filters).
const EMPTY_FILTERS = { search: '', status: '', advisorId: '', submittedFrom: '', submittedTo: '' };

// The filters inside the "Filters" dialog (req 111). Nothing is applied until "Apply"; Cancel,
// Esc or × keep the previous filters.
const DIALOG_FIELDS = ['status', 'advisorId', 'submittedFrom', 'submittedTo'];

function FilterDialogForm({ options, values, onApply, onCancel }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(DIALOG_FIELDS.map((key) => [key, values[key]])));
  const set = (name, value) => setDraft((current) => ({ ...current, [name]: value }));
  // An impossible date range is shown next to the field and not applied.
  const dateError = draft.submittedFrom && draft.submittedTo && draft.submittedFrom > draft.submittedTo
    ? 'Must be on or after the "from" date.'
    : '';

  return (
    <form className="exit-form gp-filter-form" noValidate onSubmit={(event) => { event.preventDefault(); if (!dateError) onApply(draft); }}>
      <div className="gp-filter-grid">
        <label className="kit-field" htmlFor="plan-filter-status">
          Status
          <select id="plan-filter-status" data-autofocus value={draft.status} onChange={(event) => set('status', event.target.value)}>
            <option value="">All</option>
            {(options?.statuses ?? ['submitted', 'accepted']).map((status) => <option key={status} value={status}>{PLAN_STATUS[status]?.label ?? status}</option>)}
          </select>
        </label>
        <label className="kit-field" htmlFor="plan-filter-advisor">
          Advisor
          <select id="plan-filter-advisor" value={draft.advisorId} onChange={(event) => set('advisorId', event.target.value)}>
            <option value="">All</option>
            {(options?.advisors ?? []).map((advisor) => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
          </select>
        </label>
        <label className="kit-field" htmlFor="plan-filter-from">
          Submitted from
          <input id="plan-filter-from" type="date" value={draft.submittedFrom} max={draft.submittedTo || undefined} onChange={(event) => set('submittedFrom', event.target.value)} />
        </label>
        <label className={`kit-field ${dateError ? 'has-error' : ''}`} htmlFor="plan-filter-to">
          Submitted to
          <input id="plan-filter-to" type="date" value={draft.submittedTo} min={draft.submittedFrom || undefined} onChange={(event) => set('submittedTo', event.target.value)} aria-invalid={Boolean(dateError)} />
          <FieldError message={dateError} />
        </label>
      </div>
      <div className="exit-actions exit-actions-equal">
        <button type="button" className="secondary-button" onClick={onCancel}>Cancel</button>
        <button type="submit" className="primary-button">Apply</button>
      </div>
    </form>
  );
}

// Req 112 search (always visible) + a "Filters" button for the req 111 filters, and the active
// filters as removable chips with "Clear all".
function PlanFilters({ options, values, onApply, onClearAll }) {
  const [searchDraft, setSearchDraft] = useState(values.search);
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  useEffect(() => { setSearchDraft(values.search); }, [values.search]);

  const activeCount = DIALOG_FIELDS.filter((key) => values[key]).length;
  const advisorName = options?.advisors?.find((advisor) => advisor.id === values.advisorId)?.fullName ?? 'Selected Advisor';
  const chips = [
    values.search && { key: 'search', label: `Search: ${values.search}` },
    values.status && { key: 'status', label: `Status: ${PLAN_STATUS[values.status]?.label ?? values.status}` },
    values.advisorId && { key: 'advisorId', label: `Advisor: ${advisorName}` },
    values.submittedFrom && { key: 'submittedFrom', label: `From ${formatDay(values.submittedFrom)}` },
    values.submittedTo && { key: 'submittedTo', label: `To ${formatDay(values.submittedTo)}` }
  ].filter(Boolean);

  return (
    <div className="gp-filterbar">
      <form className="gp-search-row" role="search" onSubmit={(event) => { event.preventDefault(); onApply({ search: searchDraft.trim() }); }}>
        <label className="gp-visually-hidden" htmlFor="plan-filter-search">Search plans</label>
        <input id="plan-filter-search" type="search" value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} placeholder="Student ID, Advisor name or email" />
        <button type="submit" className="secondary-button">Search</button>
        <button
          type="button"
          ref={buttonRef}
          className={`secondary-button gp-filter-button ${activeCount ? 'is-active' : ''}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          Filters{activeCount ? ` (${activeCount})` : ''}
        </button>
      </form>

      {chips.length > 0 && (
        <div className="gp-chips" aria-label="Active filters">
          {chips.map((chip) => (
            <span className="gp-chip" key={chip.key}>
              {chip.label}
              <button type="button" className="gp-chip-remove" aria-label={`Remove ${chip.label}`} onClick={() => onApply({ [chip.key]: '' })}>
                <span aria-hidden="true">×</span>
              </button>
            </span>
          ))}
          <button type="button" className="text-button gp-clear-all" onClick={onClearAll}>Clear all</button>
        </div>
      )}

      <OverviewDialog compact open={open} title="Filter plans" returnFocusTo={buttonRef} onClose={() => setOpen(false)}>
        <FilterDialogForm
          options={options}
          values={values}
          onCancel={() => setOpen(false)}
          onApply={(chosen) => { onApply(chosen); setOpen(false); }}
        />
      </OverviewDialog>
    </div>
  );
}

export default function CoordinatorGraduationPlans({ session }) {
  const [opened, setOpened] = useState(null);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [options, setOptions] = useState(null);
  const [optionsError, setOptionsError] = useState('');
  // Req 113: the toast after a decision, and a key that reloads the list afterwards.
  const [toast, setToast] = useState('');
  const [listVersion, setListVersion] = useState(0);
  const hideToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    getSubmittedPlanFilterOptions(session.token).then(setOptions).catch((loadError) => setOptionsError(loadError.message));
  }, [session.token]);

  // An impossible date range is shown next to the field and not sent to the server.
  const dateError = filters.submittedFrom && filters.submittedTo && filters.submittedFrom > filters.submittedTo
    ? 'Must be on or after the "from" date.'
    : '';
  const isFiltering = Object.values(filters).some(Boolean);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  useEffect(() => { if (!dateError) setAppliedFilters(filters); }, [filters, dateError]);

  async function open(plan) {
    setError('');
    setOpened({ loading: true });
    try {
      const result = await getGraduationPlan(session.token, plan.id);
      setOpened(result.plan);
    } catch (loadError) {
      setOpened(null);
      setError(loadError.message);
    }
  }

  return (
    <div className="kit-page">
      <header className="kit-header">
        <div>
          <p className="eyebrow">Coordination</p>
          <h1>Graduation plans</h1>
          <p className="kit-hint">Graduation plans submitted by Advisors and their statuses. Drafts stay private to their Advisor until they are submitted.</p>
        </div>
      </header>
      {error && <div className="notice error" role="alert">The plan could not be opened: {error}</div>}
      {opened?.loading && <section className="kit-card"><Skeleton lines={6} label="Loading plan" /></section>}
      {opened && !opened.loading && (
        <CoordinatorPlanView
          plan={opened}
          onBack={() => setOpened(null)}
          backLabel="← Back to submitted plans"
          // Req 113: accept or reject while the plan is submitted.
          actions={opened.status === 'submitted' ? (
            <GraduationPlanDecision
              key={opened.id}
              token={session.token}
              plan={opened}
              onDecided={(plan, decision) => {
                setOpened(plan);
                setToast(decision === 'accepted' ? 'Graduation plan accepted' : 'Graduation plan returned to the Advisor');
                setListVersion((value) => value + 1);
              }}
              onConflict={() => { open(opened); setListVersion((value) => value + 1); }}
            />
          ) : undefined}
        />
      )}
      {toast && <Toast message={toast} onDone={hideToast} />}
      <div hidden={Boolean(opened)}>
        {optionsError && <div className="notice error" role="alert">The Advisor filter could not be loaded: {optionsError}</div>}
        <SubmittedGraduationPlans
          key={listVersion}
          session={session}
          showAdvisor
          onOpen={open}
          title="Submitted plans"
          params={appliedFilters}
          isFiltering={isFiltering}
          filters={(
            <PlanFilters
              options={options}
              values={filters}
              onApply={(changes) => setFilters((current) => ({ ...current, ...changes }))}
              onClearAll={() => setFilters(EMPTY_FILTERS)}
            />
          )}
        />
      </div>
    </div>
  );
}
