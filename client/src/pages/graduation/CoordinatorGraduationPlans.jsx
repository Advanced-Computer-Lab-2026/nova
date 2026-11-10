import React, { useEffect, useState } from 'react';
import { getGraduationPlan, getSubmittedPlanFilterOptions } from '../../api/graduationPlans.js';
import { FieldError, Skeleton } from '../pageKit.jsx';
import { PLAN_STATUS } from './planFormat.js';
import GraduationPlanView from './GraduationPlanView.jsx';
import SubmittedGraduationPlans from './SubmittedGraduationPlans.jsx';

// Coordinator page for graduation plans.
// Req 110: view every submitted graduation plan and its status, and open one read-only.
// Private drafts are never shown.
// Req 111: filter the submitted plans by status, Advisor and submission date (combinable).
const EMPTY_FILTERS = { status: '', advisorId: '', submittedFrom: '', submittedTo: '' };

function PlanFilters({ options, values, onChange, onClear, canClear, dateError }) {
  return (
    <div className="kit-toolbar" role="group" aria-label="Filter submitted plans">
      <label className="kit-field" htmlFor="plan-filter-status">
        Status
        <select id="plan-filter-status" value={values.status} onChange={(event) => onChange('status', event.target.value)}>
          <option value="">All statuses</option>
          {(options?.statuses ?? ['submitted', 'accepted']).map((status) => <option key={status} value={status}>{PLAN_STATUS[status]?.label ?? status}</option>)}
        </select>
      </label>
      <label className="kit-field" htmlFor="plan-filter-advisor">
        Advisor
        <select id="plan-filter-advisor" value={values.advisorId} onChange={(event) => onChange('advisorId', event.target.value)}>
          <option value="">All Advisors</option>
          {(options?.advisors ?? []).map((advisor) => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
        </select>
      </label>
      <label className="kit-field" htmlFor="plan-filter-from">
        Submitted from
        <input id="plan-filter-from" type="date" value={values.submittedFrom} max={values.submittedTo || undefined} onChange={(event) => onChange('submittedFrom', event.target.value)} />
      </label>
      <label className={`kit-field ${dateError ? 'has-error' : ''}`} htmlFor="plan-filter-to">
        Submitted to
        <input id="plan-filter-to" type="date" value={values.submittedTo} min={values.submittedFrom || undefined} onChange={(event) => onChange('submittedTo', event.target.value)} />
        <FieldError message={dateError} />
      </label>
      <div className="kit-field">
        <span aria-hidden="true">&nbsp;</span>
        <button type="button" className="secondary-button" onClick={onClear} disabled={!canClear}>Clear filters</button>
      </div>
    </div>
  );
}

export default function CoordinatorGraduationPlans({ session }) {
  const [opened, setOpened] = useState(null);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [options, setOptions] = useState(null);
  const [optionsError, setOptionsError] = useState('');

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
      {opened && !opened.loading && <GraduationPlanView plan={opened} onBack={() => setOpened(null)} backLabel="← Back to submitted plans" />}
      <div hidden={Boolean(opened)}>
        {optionsError && <div className="notice error" role="alert">The Advisor filter could not be loaded: {optionsError}</div>}
        <SubmittedGraduationPlans
          session={session}
          showAdvisor
          onOpen={open}
          title="Submitted plans"
          params={appliedFilters}
          isFiltering={isFiltering}
          onClearFilters={() => setFilters(EMPTY_FILTERS)}
          filters={(
            <PlanFilters
              options={options}
              values={filters}
              onChange={(name, value) => setFilters((current) => ({ ...current, [name]: value }))}
              onClear={() => setFilters(EMPTY_FILTERS)}
              canClear={isFiltering}
              dateError={dateError}
            />
          )}
        />
      </div>
    </div>
  );
}
