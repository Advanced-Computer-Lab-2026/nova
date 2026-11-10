import React, { useState } from 'react';
import { createGraduationPlan, getGraduationPlan, getPlanningData } from '../../api/graduationPlans.js';
import { BusyButton, Skeleton } from '../pageKit.jsx';
import GraduationPlanner from './GraduationPlanner.jsx';
import GraduationPlanView from './GraduationPlanView.jsx';
import StudentPicker from './StudentPicker.jsx';
import { PLAN_STATUS } from './planFormat.js';

// The student being planned for, with the per-term credit-hour limit used by the rules.
export function PlanStudentHeader({ planning, onBack, backLabel = '← Choose another student' }) {
  const { student, creditHourLimit, remaining, exitExamCourse } = planning;
  const remainingHours = remaining.reduce((total, course) => total + course.creditHours, 0);
  return (
    <section className="kit-card">
      {onBack && <button type="button" className="kit-back" onClick={onBack}>{backLabel}</button>}
      <div className="plan-student" style={{ marginTop: onBack ? 16 : 0 }}>
        <div>
          <p className="eyebrow">Graduation plan for</p>
          <h2 style={{ margin: 0 }}>{student.fullName}</h2>
        </div>
        <dl className="kit-details">
          <div><dt>Student ID</dt><dd>{student.studentId ?? '—'}</dd></div>
          <div><dt>Major · semester</dt><dd>{student.major ?? '—'} · {student.currentSemester ?? '—'}</dd></div>
          <div><dt>Remaining</dt><dd>{remaining.length} courses · {remainingHours} h</dd></div>
          <div>
            <dt>Credit-hour limit per term</dt>
            <dd>
              {creditHourLimit.hours !== null ? `${creditHourLimit.hours} h` : 'Not applicable'}
              {creditHourLimit.onProbation && <small style={{ display: 'block', color: 'var(--nova-muted)', fontWeight: 450 }}>Probation: 25% less than the standard {creditHourLimit.standardHours} h</small>}
              {creditHourLimit.hours === null && creditHourLimit.note && <small style={{ display: 'block', color: 'var(--nova-muted)', fontWeight: 450 }}>{creditHourLimit.note}</small>}
            </dd>
          </div>
          {exitExamCourse && <div><dt>Approved exit exam</dt><dd>{exitExamCourse.code}</dd></div>}
        </dl>
      </div>
    </section>
  );
}

// Advisor page for graduation plans.
// Req 103: choose an advising student and create a plan that assigns every remaining course to
// the next Winter, Spring or Summer terms.
export default function AdvisorGraduationPlans({ session }) {
  const [view, setView] = useState({ name: 'pick' });
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');

  async function openPlanner(student) {
    setNotice('');
    setLoadError('');
    setView({ name: 'loading' });
    try {
      const planning = await getPlanningData(session.token, student.id);
      setView({ name: 'plan', planning });
    } catch (error) {
      setLoadError(error.message);
      setView({ name: 'pick' });
    }
  }

  async function openPlan(planId) {
    setLoadError('');
    setView({ name: 'loading' });
    try {
      const result = await getGraduationPlan(session.token, planId);
      setView({ name: 'view', plan: result.plan });
    } catch (error) {
      setLoadError(error.message);
      setView({ name: 'pick' });
    }
  }

  const backToStart = () => { setView({ name: 'pick' }); setLoadError(''); };

  return (
    <div className="kit-page">
      <header className="kit-header">
        <div>
          <p className="eyebrow">Advising</p>
          <h1>Graduation plans</h1>
          <p className="kit-hint">Place each remaining course of an advising student in one of the next Winter, Spring or Summer terms, respecting offering seasons, prerequisites and the student's credit-hour limit.</p>
        </div>
      </header>

      {notice && <div className="notice success" role="status">{notice}</div>}
      {loadError && <div className="notice error" role="alert">{loadError}</div>}

      {view.name === 'loading' && <section className="kit-card"><Skeleton lines={8} label="Loading" /></section>}

      {view.name === 'pick' && <StudentPicker session={session} onPick={openPlanner} />}

      {view.name === 'plan' && (
        <>
          <PlanStudentHeader planning={view.planning} onBack={backToStart} />
          {view.planning.openPlan ? (
            <div className="notice" role="status">
              You already have a graduation plan for this student ({PLAN_STATUS[view.planning.openPlan.status]?.label.toLowerCase()}).{' '}
              <button type="button" className="kit-link-button" onClick={() => openPlan(view.planning.openPlan.id)}>Open it</button>
            </div>
          ) : (
            <CreatePlanBoard
              session={session}
              planning={view.planning}
              onCreated={(plan) => { setNotice(`Saved. The graduation plan for ${plan.student.fullName} was created as a private draft.`); setView({ name: 'view', plan }); }}
            />
          )}
        </>
      )}

      {view.name === 'view' && <GraduationPlanView plan={view.plan} onBack={backToStart} backLabel="← Back to students" />}
    </div>
  );
}

function CreatePlanBoard({ session, planning, onCreated }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create(terms) {
    setBusy(true);
    setError('');
    try {
      const result = await createGraduationPlan(session.token, planning.student.id, terms);
      onCreated(result.plan);
    } catch (createError) {
      setError(createError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <GraduationPlanner
      session={session}
      planning={planning}
      renderActions={({ terms, check }) => {
        const ready = check && check.issues.length === 0;
        return (
          <>
            {error && <div className="notice error" role="alert" style={{ marginTop: 12 }}><strong>Not saved.</strong> {error} Your plan is kept.</div>}
            <div className="kit-actions">
              <BusyButton type="button" busy={busy} busyLabel="Creating…" disabled={!ready} onClick={() => create(terms)}>
                Create graduation plan
              </BusyButton>
              {!ready && <span className="kit-save-state">Assign every remaining course and fix all issues to create the plan.</span>}
            </div>
          </>
        );
      }}
    />
  );
}
