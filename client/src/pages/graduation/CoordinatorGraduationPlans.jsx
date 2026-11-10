import React, { useState } from 'react';
import { getGraduationPlan } from '../../api/graduationPlans.js';
import { Skeleton } from '../pageKit.jsx';
import GraduationPlanView from './GraduationPlanView.jsx';
import SubmittedGraduationPlans from './SubmittedGraduationPlans.jsx';

// Coordinator page for graduation plans.
// Req 110: view every submitted graduation plan and its status, and open one read-only.
// Private drafts are never shown.
export default function CoordinatorGraduationPlans({ session }) {
  const [opened, setOpened] = useState(null);
  const [error, setError] = useState('');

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
        <SubmittedGraduationPlans session={session} showAdvisor onOpen={open} title="Submitted plans" />
      </div>
    </div>
  );
}
