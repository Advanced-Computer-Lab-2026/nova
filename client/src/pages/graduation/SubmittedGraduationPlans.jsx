import React, { useCallback, useEffect, useState } from 'react';
import { listSubmittedGraduationPlans } from '../../api/graduationPlans.js';
import { EmptyState, Pill, Skeleton, formatDateTime } from '../pageKit.jsx';
import { PLAN_STATUS } from './planFormat.js';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Req 110: submitted graduation plans and their statuses. An Advisor sees the plans they
// submitted; a Coordinator sees every submitted plan (with the Advisor column). Drafts never
// appear. `params` carries the filters added by req 111; `filters` renders above the table.
export default function SubmittedGraduationPlans({ session, showAdvisor, params = {}, filters, isFiltering, onClearFilters, onOpen, title = 'Submitted plans', hint }) {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const paramsKey = JSON.stringify(params);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await listSubmittedGraduationPlans(session.token, JSON.parse(paramsKey));
      setPlans(result.plans);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, [session.token, paramsKey]);

  useEffect(() => { load(); }, [load]);

  return (
    <section className="kit-card" aria-label={title}>
      <div className="kit-card-heading">
        <h2>{title}</h2>
        {!error && !loading && <span className="count-pill">{plans.length}</span>}
        {hint && <p>{hint}</p>}
      </div>
      {filters}
      {loading && plans.length === 0 && <Skeleton rows lines={4} label="Loading submitted plans" />}
      {loading && plans.length > 0 && <p className="kit-inline-progress"><span className="kit-spinner" aria-hidden="true" />Updating…</p>}
      {error && <div className="notice error" role="alert">{error} <button type="button" className="kit-link-button" onClick={load}>Retry</button></div>}
      {!loading && !error && plans.length === 0 && (
        isFiltering
          ? <EmptyState title="No plans match these filters" action={<button type="button" className="secondary-button" onClick={onClearFilters}>Clear filters</button>} />
          : <EmptyState title="No submitted plans yet">{showAdvisor ? 'Plans appear here once an Advisor submits them.' : 'Plans you submit appear here with their status.'}</EmptyState>
      )}
      {plans.length > 0 && (
        <div className="kit-table-wrap">
          <table className="kit-table">
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Student ID</th>
                {showAdvisor && <th scope="col">Advisor</th>}
                <th scope="col">Plan</th>
                <th scope="col">Status</th>
                <th scope="col">Submitted</th>
                <th scope="col"><span className="visually-hidden">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {plans.map((plan) => {
                const status = PLAN_STATUS[plan.status] ?? { label: plan.status, tone: 'muted' };
                const courses = plan.terms.reduce((total, term) => total + term.courses.length, 0);
                return (
                  <tr key={plan.id} className="is-selectable" onClick={() => onOpen(plan)}>
                    <td><strong>{plan.student.fullName}</strong><small>{plan.student.major ?? ''}</small></td>
                    <td className="is-nowrap">{plan.student.studentId ?? '—'}</td>
                    {showAdvisor && <td>{plan.advisor.fullName}<small>{plan.advisor.email}</small></td>}
                    <td className="is-nowrap">{plural(courses, 'course')} · {plural(plan.terms.length, 'term')}</td>
                    <td><Pill tone={status.tone}>{status.label}</Pill></td>
                    <td className="is-nowrap">{formatDateTime(plan.submittedAt)}</td>
                    <td><div className="kit-row-actions"><button type="button" className="secondary-button" onClick={(event) => { event.stopPropagation(); onOpen(plan); }}>Open</button></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
