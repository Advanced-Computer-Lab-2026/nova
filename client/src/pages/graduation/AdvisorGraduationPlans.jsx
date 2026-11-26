import React, { useState } from 'react';
import { createGraduationPlan, deleteGraduationPlan, getGraduationPlan, getPlanningData, saveDraftGraduationPlan, submitGraduationPlan, updateGraduationPlan } from '../../api/graduationPlans.js';
import { BusyButton, ConfirmDialog, Skeleton } from '../pageKit.jsx';
import GraduationPlanner from './GraduationPlanner.jsx';
import GraduationPlanView from './GraduationPlanView.jsx';
import MyGraduationPlans from './MyGraduationPlans.jsx';
import SubmittedGraduationPlans from './SubmittedGraduationPlans.jsx';
import StudentPicker from './StudentPicker.jsx';
import { PLAN_STATUS, termsToAssignments } from './planFormat.js';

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
// Req 106: save an unfinished plan as a private draft; the Advisor's drafts are listed first.
// Req 104: open an own draft and update it.
// Req 105: delete an own draft (after confirmation).
// Req 107: submit a finished draft; it becomes read-only while awaiting the Coordinator's decision.
// Req 110: the Advisor's submitted plans and their statuses are listed under the drafts.
export default function AdvisorGraduationPlans({ session }) {
  const [view, setView] = useState({ name: 'home' });
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [submitting, setSubmitting] = useState(null);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState(null);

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

  function saved(plan, message) {
    setNotice(message);
    setView({ name: 'view', plan });
  }

  async function openPlan(planId) {
    setLoadError('');
    setSubmitError(null);
    setDeleteError('');
    setView({ name: 'loading' });
    try {
      const result = await getGraduationPlan(session.token, planId);
      setView({ name: 'view', plan: result.plan });
    } catch (error) {
      setLoadError(error.message);
      setView({ name: 'home' });
    }
  }

  async function editPlan(plan) {
    setNotice('');
    setLoadError('');
    setView({ name: 'loading' });
    try {
      const planning = await getPlanningData(session.token, plan.student.id);
      setView({ name: 'edit', plan, planning });
    } catch (error) {
      setLoadError(error.message);
      setView({ name: 'view', plan });
    }
  }

  async function confirmDelete() {
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await deleteGraduationPlan(session.token, deleting.id);
      setNotice(`Deleted. The draft plan for ${deleting.student.fullName} was removed.`);
      setDeleting(null);
      setView({ name: 'home' });
    } catch (error) {
      setDeleteError(error.message);
      setDeleting(null);
    } finally {
      setDeleteBusy(false);
    }
  }

  async function confirmSubmit() {
    setSubmitBusy(true);
    setSubmitError(null);
    try {
      const result = await submitGraduationPlan(session.token, submitting.id);
      setNotice(`Submitted. The plan for ${result.plan.student.fullName} is now read-only while it awaits the Coordinator's decision.`);
      setView({ name: 'view', plan: result.plan });
    } catch (error) {
      setSubmitError({ message: error.message, issues: error.response?.issues ?? [] });
    } finally {
      setSubmitBusy(false);
      setSubmitting(null);
    }
  }

  const backToStart = () => { setView({ name: 'home' }); setLoadError(''); setSubmitError(null); setDeleteError(''); };

  return (
    <div className="kit-page">
      <header className="kit-header">
        <div>
          <p className="eyebrow">Advising</p>
          <h1>Graduation plans</h1>
          <p className="kit-hint">Place each remaining course of an advising student in one of the next Winter, Spring or Summer terms, respecting offering seasons, prerequisites and the student's credit-hour limit.</p>
        </div>
        {view.name === 'home' && (
          <div className="kit-header-actions">
            <button type="button" className="primary-button" onClick={() => { setNotice(''); setView({ name: 'pick' }); }}>New graduation plan</button>
          </div>
        )}
      </header>

      {notice && <div className="notice success" role="status">{notice}</div>}
      {loadError && <div className="notice error" role="alert">{loadError}</div>}

      {view.name === 'loading' && <section className="kit-card"><Skeleton lines={8} label="Loading" /></section>}

      {view.name === 'home' && (
        <MyGraduationPlans
          session={session}
          status="draft"
          title="My private drafts"
          hint="Drafts are visible only to you. The Coordinator, the student and other Advisors cannot see them until you submit."
          emptyTitle="No drafts"
          emptyText="Start a new graduation plan; you can save it as a draft at any time and finish it later."
          onOpen={(plan) => openPlan(plan.id)}
        />
      )}

      {view.name === 'home' && (
        <SubmittedGraduationPlans
          session={session}
          title="My submitted plans"
          hint="Plans you submitted, with their current status. They are read-only."
          onOpen={(plan) => openPlan(plan.id)}
        />
      )}

      {view.name === 'pick' && (
        <>
          <button type="button" className="kit-back" onClick={backToStart}>← Back to my plans</button>
          <StudentPicker session={session} onPick={openPlanner} />
        </>
      )}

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
              onSaved={saved}
            />
          )}
        </>
      )}

      {view.name === 'view' && (
        <GraduationPlanView
          plan={view.plan}
          onBack={backToStart}
          backLabel="← Back to my plans"
          notice={(
            <>
              {deleteError && <div className="notice error" role="alert"><strong>Not deleted.</strong> {deleteError}</div>}
              {submitError && (
                <div className="notice error" role="alert">
                  <strong>Not submitted.</strong> {submitError.message}
                  {submitError.issues.length > 0 && (
                    <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>{submitError.issues.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul>
                  )}
                  <div style={{ marginTop: 8 }}>Use “Edit plan” to fix these, then submit again.</div>
                </div>
              )}
              {view.plan.status !== 'draft' && <div className="notice" role="status">This plan has been submitted and is read-only.</div>}
            </>
          )}
          actions={view.plan.status === 'draft' && (
            <>
              <button type="button" className="primary-button" onClick={() => { setSubmitError(null); setSubmitting(view.plan); }}>Submit plan</button>
              <button type="button" className="secondary-button" onClick={() => editPlan(view.plan)}>Edit plan</button>
              <span className="kit-actions-spacer" />
              <button type="button" className="danger-button" onClick={() => { setDeleteError(''); setDeleting(view.plan); }}>Delete draft</button>
            </>
          )}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete this draft?"
          confirmLabel="Delete draft"
          busyLabel="Deleting…"
          busy={deleteBusy}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        >
          The draft graduation plan for {deleting.student.fullName} will be permanently deleted. This cannot be undone.
        </ConfirmDialog>
      )}

      {submitting && (
        <ConfirmDialog
          title="Submit this graduation plan?"
          tone="primary"
          confirmLabel="Submit plan"
          busyLabel="Submitting…"
          busy={submitBusy}
          onConfirm={confirmSubmit}
          onCancel={() => setSubmitting(null)}
        >
          The plan for {submitting.student.fullName} becomes visible to the Coordinator and read-only: you can no longer update or delete it while it awaits a decision.
        </ConfirmDialog>
      )}

      {view.name === 'edit' && (
        <>
          <PlanStudentHeader planning={view.planning} onBack={() => setView({ name: 'view', plan: view.plan })} backLabel="← Back to the plan" />
          <EditPlanBoard
            session={session}
            plan={view.plan}
            planning={view.planning}
            onSaved={saved}
            onCancel={() => setView({ name: 'view', plan: view.plan })}
          />
        </>
      )}
    </div>
  );
}

function CreatePlanBoard({ session, planning, onSaved }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const name = planning.student.fullName;

  async function save(terms, asDraft) {
    setBusy(asDraft ? 'draft' : 'create');
    setError('');
    try {
      const result = asDraft
        ? await saveDraftGraduationPlan(session.token, planning.student.id, terms)
        : await createGraduationPlan(session.token, planning.student.id, terms);
      onSaved(result.plan, asDraft
        ? `Saved. The unfinished plan for ${name} is stored as a private draft.`
        : `Saved. The graduation plan for ${name} was created as a private draft.`);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy('');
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
              <BusyButton type="button" busy={busy === 'create'} busyLabel="Creating…" disabled={!ready || Boolean(busy)} onClick={() => save(terms, false)}>
                Create graduation plan
              </BusyButton>
              <BusyButton type="button" className="secondary-button" busy={busy === 'draft'} busyLabel="Saving…" disabled={Boolean(busy)} onClick={() => save(terms, true)}>
                Save as draft
              </BusyButton>
              {!ready && <span className="kit-save-state">Unfinished? Save it as a private draft and finish later. Creating needs every course assigned and no issues.</span>}
            </div>
          </>
        );
      }}
    />
  );
}

// Req 104: update an own draft. Assignments start from the saved plan; terms that are no longer
// upcoming are dropped so those courses show as not assigned.
function EditPlanBoard({ session, plan, planning, onSaved, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upcoming = new Set(planning.upcomingTerms.map((term) => term.key));
  const initial = Object.fromEntries(Object.entries(termsToAssignments(plan.terms)).filter(([, key]) => upcoming.has(key)));

  async function save(terms) {
    setBusy(true);
    setError('');
    try {
      const result = await updateGraduationPlan(session.token, plan.id, terms);
      onSaved(result.plan, `Saved. Your changes to the plan for ${planning.student.fullName} were saved.`);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <GraduationPlanner
      session={session}
      planning={planning}
      initialAssignments={initial}
      renderActions={({ terms }) => (
        <>
          {error && <div className="notice error" role="alert" style={{ marginTop: 12 }}><strong>Not saved.</strong> {error} Your changes are kept. Try again.</div>}
          <div className="kit-actions">
            <BusyButton type="button" busy={busy} busyLabel="Saving…" onClick={() => save(terms)}>Save changes</BusyButton>
            <button type="button" className="secondary-button" onClick={onCancel} disabled={busy}>Cancel</button>
            <span className="kit-save-state">The plan stays a private draft. Unassigned courses and open issues can be fixed later.</span>
          </div>
        </>
      )}
    />
  );
}
