import React, { useCallback, useEffect, useState } from 'react';
import { getScheduleValidation, markScheduleReady, processSchedule, saveDraft } from '../../api/advisingDrafts.js';
import { BusyButton, ConfirmDialog, formatDateTime, Pill, Skeleton } from '../pageKit.jsx';
import { celebrate, CountUp } from '../../theme/nebulaMotion.jsx';
import '../pageKit.css';
import './draftWorkflow.css';

const STAGES = [
  { status: 'draft', label: 'Draft' },
  { status: 'ready_for_student_review', label: 'Ready for student review' },
  { status: 'processed', label: 'Processed' }
];

// The 3 stops of an advising schedule; the aurora line fills up to the current one.
export function WorkflowStepper({ status }) {
  const current = Math.max(0, STAGES.findIndex((stage) => stage.status === status));
  return (
    <ol className="draft-stepper" aria-label="Schedule progress">
      {STAGES.map((stage, index) => (
        <li key={stage.status} className={`draft-step${index <= current ? ' is-reached' : ''}${index === current ? ' is-current' : ''}`}
          aria-current={index === current ? 'step' : undefined}>
          <span className="draft-step-dot" aria-hidden="true">{index < current ? '✓' : index + 1}</span>
          <span>{stage.label}</span>
        </li>
      ))}
    </ol>
  );
}

// Shown to Advisors and Coordinators under an advising student's draft or review-ready schedule:
// the validation issues, saving an unfinished draft, and marking a valid schedule Ready for Student Review.
export default function DraftWorkflowPanel({ token, schedule, onReady, onSaved }) {
  const studentId = schedule.student.studentId;
  const isDraft = schedule.status === 'draft';
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [marking, setMarking] = useState(false);
  const [confirmingProcess, setConfirmingProcess] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState({ message: '', error: '' });

  // The schedule object is replaced after every edit, so the issues are re-checked after each one.
  const check = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: '' }));
    try {
      setState({ loading: false, error: '', data: await getScheduleValidation(token, studentId, schedule.id) });
    } catch (error) {
      setState({ loading: false, error: error.message, data: null });
    }
  }, [token, studentId, schedule]);

  useEffect(() => { check(); }, [check]);

  async function save() {
    setSaving(true);
    setResult({ message: '', error: '' });
    try {
      const response = await saveDraft(token, studentId, schedule.id);
      setResult({ message: response.message, error: '' });
      onSaved?.();
      await check();
    } catch (error) {
      setResult({ message: '', error: error.message });
    } finally {
      setSaving(false);
    }
  }

  async function markReady() {
    setMarking(true);
    setResult({ message: '', error: '' });
    try {
      const response = await markScheduleReady(token, studentId, schedule.id);
      setConfirming(false);
      onReady(response.message);
    } catch (error) {
      setConfirming(false);
      setResult({ message: '', error: error.message });
      await check();
    } finally {
      setMarking(false);
    }
  }

  // Req 81: finalize the reviewed schedule. The server re-checks everything before processing.
  async function processNow() {
    setProcessing(true);
    setResult({ message: '', error: '' });
    try {
      const response = await processSchedule(token, schedule.id);
      setConfirmingProcess(false);
      celebrate();
      onReady(response.message);
    } catch (error) {
      setConfirmingProcess(false);
      setResult({ message: '', error: error.message });
      await check();
    } finally {
      setProcessing(false);
    }
  }

  const data = state.data;
  const blockers = data?.processing?.blockers ?? [];
  const hours = data?.creditHours;
  const byCategory = data ? data.summary.map((entry) => ({ ...entry, items: data.issues.filter((item) => item.category === entry.category) })) : [];

  return (
    <section className="draft-panel" aria-label="Draft schedule checks">
      <header>
        <div>
          <h3>{isDraft ? 'Draft checks' : 'Schedule checks'}</h3>
          <p className="draft-muted">
            {isDraft
              ? 'Save your progress at any time. The student cannot see the schedule until you mark it Ready for Student Review.'
              : 'This schedule is Ready for Student Review. Issues found after later edits are listed here.'}
          </p>
        </div>
        {data && <Pill tone={data.isValid ? 'success' : 'warning'}>{data.isValid ? 'No issues' : `${data.issueCount} issue${data.issueCount === 1 ? '' : 's'}`}</Pill>}
      </header>

      <WorkflowStepper status={schedule.status} />

      {result.message && <div className="notice success" role="status">{result.message}</div>}
      {result.error && <div className="notice error" role="alert">{result.error}</div>}

      {data?.reopened && (
        // Req 82: why this processed schedule was reopened, until it is processed again.
        <div className="draft-group reopened-note" role="note">
          <h4><span>Reopened after processing</span>{data.reopened.at && <span className="draft-muted">{formatDateTime(data.reopened.at)}{data.reopened.by ? ` · ${data.reopened.by}` : ''}</span>}</h4>
          <p>Reason: {data.reopened.reason}</p>
        </div>
      )}

      {state.loading && !data && <Skeleton lines={3} label="Checking the schedule" />}
      {state.error && (
        <div className="notice error" role="alert">
          {state.error} <button type="button" className="text-button" onClick={check}>Try again</button>
        </div>
      )}

      {data && (
        <>
          {hours && <dl className="draft-hours" aria-label="Credit hour summary">
            <div><dt>Selected hours</dt><dd><CountUp value={hours.selected} /></dd></div>
            <div><dt>Allowed hours</dt><dd>{hours.allowed ?? '—'}</dd></div>
            <div><dt>Extra hours</dt><dd><CountUp value={hours.approvedExtra ?? 0} /></dd></div>
            <div><dt>Remaining hours</dt><dd className={hours.remaining < 0 ? 'is-over' : undefined}>{hours.remaining ?? '—'}</dd></div>
          </dl>}
          {data.isValid ? (
            <p className="draft-ok" role="status">✓ Every course, lecture, tutorial and lab slot is assigned and nothing blocks this schedule.</p>
          ) : (
            // Re-keyed on the issue count so a new issue shakes the list once.
            <div className="draft-groups is-new" key={data.issueCount}>
              {byCategory.map((group) => (
                <section className="draft-group" key={group.category}>
                  <h4><span>{group.label}</span><span className="draft-count">{group.count}</span></h4>
                  <ul>{group.items.map((item) => <li key={item.message}>{item.message}</li>)}</ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      <div className="draft-actions">
        <button type="button" className="secondary-button" onClick={check} disabled={state.loading || saving}>
          {state.loading ? 'Checking…' : 'Check again'}
        </button>
        {isDraft && (
          <>
            <BusyButton type="button" className="secondary-button" busy={saving} busyLabel="Saving…" disabled={marking} onClick={save}>
              Save draft
            </BusyButton>
            <BusyButton type="button" busy={marking} busyLabel="Marking…" disabled={!data?.isValid || saving} onClick={() => setConfirming(true)}>
              Mark Ready for Student Review
            </BusyButton>
          </>
        )}
        {isDraft && data && !data.isValid && <span className="draft-muted">Resolve every issue to mark this schedule ready.</span>}
        {!isDraft && (
          <BusyButton type="button" busy={processing} busyLabel="Processing…" disabled={!data?.processing?.canProcess || state.loading} onClick={() => setConfirmingProcess(true)}>
            Process schedule
          </BusyButton>
        )}
      </div>

      {!isDraft && blockers.length > 0 && (
        <section className="draft-group process-blockers" aria-label="What stops processing">
          <h4><span>Before you can process this schedule</span><span className="draft-count">{blockers.length}</span></h4>
          <ul>{blockers.map((blocker) => <li key={blocker.code}>{blocker.message}</li>)}</ul>
        </section>
      )}

      {confirmingProcess && (
        <ConfirmDialog title="Process this schedule?" confirmLabel="Process schedule" busyLabel="Processing…" busy={processing} tone="primary" onConfirm={processNow} onCancel={() => setConfirmingProcess(false)}>
          This makes the schedule final. {schedule.student.fullName} can view and download it but can no longer send slot-change requests. To change it later, it has to be reopened with a reason.
        </ConfirmDialog>
      )}

      {confirming && (
        <ConfirmDialog title="Mark this schedule ready?" confirmLabel="Mark ready" busyLabel="Marking…" busy={marking} tone="primary" onConfirm={markReady} onCancel={() => setConfirming(false)}>
          {schedule.student.fullName} will be able to view this schedule (read-only) and send slot-change requests. You can still edit it afterwards.
        </ConfirmDialog>
      )}
    </section>
  );
}

