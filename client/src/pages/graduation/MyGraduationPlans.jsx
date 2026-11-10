import React, { useCallback, useEffect, useState } from 'react';
import { listMyGraduationPlans } from '../../api/graduationPlans.js';
import { EmptyState, Pill, Skeleton, formatDateTime } from '../pageKit.jsx';
import { PLAN_STATUS } from './planFormat.js';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const courseCount = (plan) => plan.terms.reduce((total, term) => total + term.courses.length, 0);

// Req 106: the Advisor's private drafts. Only the Advisor who created a draft can see it.
export default function MyGraduationPlans({ session, status = 'draft', title, hint, emptyTitle, emptyText, onOpen, refreshKey = 0 }) {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await listMyGraduationPlans(session.token, status);
      setPlans(result.plans);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, [session.token, status]);

  useEffect(() => { load(); }, [load, refreshKey]);

  return (
    <section className="kit-card" aria-label={title}>
      <div className="kit-card-heading">
        <h2>{title}</h2>
        {!loading && !error && <span className="count-pill">{plans.length}</span>}
        {hint && <p>{hint}</p>}
      </div>
      {loading && plans.length === 0 && <Skeleton rows lines={3} label={`Loading ${title}`} />}
      {error && <div className="notice error" role="alert">{error} <button type="button" className="kit-link-button" onClick={load}>Retry</button></div>}
      {!loading && !error && plans.length === 0 && <EmptyState title={emptyTitle}>{emptyText}</EmptyState>}
      {plans.length > 0 && (
        <div className="kit-table-wrap">
          <table className="kit-table">
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Student ID</th>
                <th scope="col">Courses placed</th>
                <th scope="col">Status</th>
                <th scope="col">{status === 'draft' ? 'Last saved' : 'Submitted'}</th>
                <th scope="col"><span className="visually-hidden">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {plans.map((plan) => {
                const planStatus = PLAN_STATUS[plan.status] ?? { label: plan.status, tone: 'muted' };
                return (
                  <tr key={plan.id} className="is-selectable" onClick={() => onOpen(plan)}>
                    <td><strong>{plan.student.fullName}</strong><small>{plan.student.email}</small></td>
                    <td className="is-nowrap">{plan.student.studentId ?? '—'}</td>
                    <td>{plural(courseCount(plan), 'course')} in {plural(plan.terms.length, 'term')}</td>
                    <td><Pill tone={planStatus.tone}>{planStatus.label}</Pill></td>
                    <td className="is-nowrap">{formatDateTime(status === 'draft' ? plan.updatedAt : plan.submittedAt ?? plan.updatedAt)}</td>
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
