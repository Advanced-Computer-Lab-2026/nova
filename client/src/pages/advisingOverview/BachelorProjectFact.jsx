import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { getBachelorProject, removeBachelorProject, setBachelorProject } from '../../api/advisingOverview.js';
import { Toast } from '../exitExams/ExitExamDecision.jsx';
import { Skeleton } from '../pageKit.jsx';
import OverviewDialog from './OverviewDialog.jsx';
import { FactIcon } from './factIcons.jsx';

// Req 60: the BACHELOR PROJECT box of the advising overview for an ELIGIBLE student. Same shape
// as the other boxes (label, value, one line). The line adds the project to the student's draft
// schedule, or changes Winter / Spring. Not-eligible students keep the req 59 box.

const SEASONS = [
  { value: 'winter', label: 'Winter' },
  { value: 'spring', label: 'Spring' }
];
const seasonLabel = (season) => SEASONS.find((item) => item.value === season)?.label ?? season;
const CATEGORY_LABELS = { core: 'Core', humanities: 'Humanities', other: 'Not allowed' };

// "Remove bachelor project?" — the small confirmation on top of the dialog (same as the exit-exam one).
function ConfirmRemove({ open, busy, onCancel, onConfirm }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const ids = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) { dialog.showModal(); cancelRef.current?.focus(); }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="exit-dialog is-compact exit-confirm-dialog"
      aria-labelledby={`${ids}-title`}
      aria-describedby={`${ids}-text`}
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}
    >
      {open && (
        <>
          <h3 className="exit-dialog-title exit-confirm-title" id={`${ids}-title`}>Remove bachelor project?</h3>
          <p className="exit-confirm-text" id={`${ids}-text`}>The draft schedule keeps its courses.</p>
          <div className="exit-actions exit-actions-equal">
            <button type="button" className="secondary-button" ref={cancelRef} onClick={onCancel} disabled={busy}>Cancel</button>
            <button type="button" className="secondary-button exit-danger" onClick={onConfirm} disabled={busy}>
              {busy ? 'Removing…' : 'Remove'}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

// The dialog's form: Winter / Spring, the courses next to the project, the extra-hours note.
function ProjectForm({ token, studentId, draft, onSaved, onRemoved, onCancel, onBusyChange }) {
  const ids = useId();
  const [season, setSeason] = useState(draft.season ?? '');
  const [seasonError, setSeasonError] = useState('');
  const [formError, setFormError] = useState('');
  const [problems, setProblems] = useState(draft.problems ?? []);
  const [busy, setBusy] = useState(null); // 'save' | 'remove' | null
  const [confirmRemove, setConfirmRemove] = useState(false);
  const radiosRef = useRef(null);
  const removeRef = useRef(null);
  const existing = Boolean(draft.season);

  const setBusyBoth = (value) => { setBusy(value); onBusyChange(Boolean(value)); };

  async function save(event) {
    event.preventDefault();
    setFormError('');
    if (!season) {
      setSeasonError('Choose Winter or Spring.');
      radiosRef.current?.querySelector('input')?.focus();
      return;
    }
    setBusyBoth('save');
    try {
      const result = await setBachelorProject(token, studentId, season);
      setBusyBoth(null);
      onSaved(result);
    } catch (error) {
      setBusyBoth(null);
      // Keep the choice; show the reason (rule problems as a list, the field error next to it).
      if (error.errors?.season) setSeasonError(error.errors.season);
      if (error.problems?.length) setProblems(error.problems);
      setFormError(`Not saved: ${error.message}`);
    }
  }

  async function remove() {
    setBusyBoth('remove');
    try {
      const result = await removeBachelorProject(token, studentId);
      setBusyBoth(null);
      setConfirmRemove(false);
      onRemoved(result);
    } catch (error) {
      setBusyBoth(null);
      setConfirmRemove(false);
      setFormError(`Not removed: ${error.message}`);
      removeRef.current?.focus();
    }
  }

  return (
    <form className="exit-form bp-form" onSubmit={save} noValidate>
      {formError && <div className="notice error exit-form-error" role="alert">{formError}</div>}

      <div className="exit-row">
        <span className="exit-row-label">Draft schedule</span>
        <span className="exit-readonly">{draft.term ?? 'Current draft'}</span>
      </div>

      <div className="exit-row">
        <span className="exit-row-label" id={`${ids}-season`}>Taken in</span>
        <div>
          <div
            className="exit-radios bp-seasons"
            role="radiogroup"
            ref={radiosRef}
            aria-labelledby={`${ids}-season`}
            aria-invalid={Boolean(seasonError)}
            aria-describedby={seasonError ? `${ids}-season-error` : undefined}
          >
            {SEASONS.map((item) => (
              <label className="exit-radio" key={item.value}>
                <input
                  type="radio"
                  name={`${ids}-season-choice`}
                  value={item.value}
                  checked={season === item.value}
                  onChange={() => { setSeason(item.value); setSeasonError(''); }}
                  disabled={Boolean(busy)}
                />
                {item.label}
              </label>
            ))}
          </div>
          {seasonError && <p className="exit-error" id={`${ids}-season-error`}>{seasonError}</p>}
        </div>
      </div>

      <div className="exit-row">
        <span className="exit-row-label">Other courses</span>
        <div className="bp-courses">
          <p className="bp-counts">
            Core {draft.counts.core} of {draft.limits.core} · Humanities {draft.counts.humanities} of {draft.limits.humanities}
          </p>
          {draft.courses.length > 0 ? (
            <ul className="bp-course-list">
              {draft.courses.map((course) => (
                <li key={course.code} className={course.category === 'other' ? 'is-not-allowed' : undefined}>
                  <strong className="bp-code">{course.code}</strong> {course.name}
                  <span className="bp-category"> · {CATEGORY_LABELS[course.category]}{course.creditHours ? ` · ${course.creditHours} h` : ''}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="bp-muted">No other courses on the draft yet.</p>
          )}
          {problems.length > 0 && (
            <ul className="bp-problems" role="alert">
              {problems.map((problem) => <li key={problem}><span aria-hidden="true">⚠</span> {problem}</li>)}
            </ul>
          )}
        </div>
      </div>

      <p className="overview-dialog-text exit-meaning">
        With the project, at most 2 core courses and 2 humanities (German, Introduction to Management, Project
        Management). They count as extra hours and need an approved extra-hours request.
      </p>

      <div className="exit-actions bp-actions">
        {existing && (
          <button type="button" ref={removeRef} className="secondary-button exit-danger bp-remove" onClick={() => setConfirmRemove(true)} disabled={Boolean(busy)}>
            Remove project
          </button>
        )}
        <button type="button" className="secondary-button" onClick={onCancel} disabled={Boolean(busy)}>Cancel</button>
        <button type="submit" className="primary-button" disabled={Boolean(busy)}>
          {busy === 'save' ? 'Saving…' : existing ? 'Save' : 'Add project'}
        </button>
      </div>

      <ConfirmRemove
        open={confirmRemove}
        busy={busy === 'remove'}
        onCancel={() => { setConfirmRemove(false); requestAnimationFrame(() => removeRef.current?.focus()); }}
        onConfirm={remove}
      />
    </form>
  );
}

// Without a draft schedule, the hint follows the schedule's workflow status (the same status the
// overview shows; nothing is changed here): the project can only be added to a draft.
const NO_DRAFT_HINTS = {
  Processed: 'Schedule is processed. Reopen it to add the project.',
  'Ready for Student Review': 'Schedule is with the student for review. The project can be added once it is a draft again.'
};

function BachelorProjectFact({ token, studentId, summary, workflowStatus }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const lineRef = useRef(null);
  const hideToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    let cancelled = false;
    setError('');
    getBachelorProject(token, studentId)
      .then((result) => { if (!cancelled) setData(result); })
      .catch((loadError) => { if (!cancelled) setError(loadError.message); });
    return () => { cancelled = true; };
  }, [token, studentId, attempt]);

  const link = (text, onClick) => (
    <button type="button" className="exit-link" ref={lineRef} onClick={onClick}>
      {text} <span aria-hidden="true">→</span>
    </button>
  );
  const muted = (text) => <span className="overview-line">{text}</span>;

  // Value and line, each one line (like the other boxes).
  let value = summary.value;
  let line = muted(summary.line);
  const draft = data?.draft;
  if (error) {
    line = link('Could not load the project. Try again', () => setAttempt((count) => count + 1));
  } else if (!data) {
    // Until the schedule status has loaded: a one-line skeleton instead of a hint that would change.
    line = <Skeleton lines={1} label="Loading the bachelor project" />;
  } else if (!draft) {
    line = muted(NO_DRAFT_HINTS[workflowStatus] ?? 'Create a draft schedule first');
  } else if (draft?.season) {
    value = `In schedule · ${seasonLabel(draft.season)}`;
    line = data.canEdit ? link('Change', () => setOpen(true)) : muted(`Draft ${draft.term ?? ''}`.trim());
  } else if (draft) {
    line = data.canEdit ? link('Add to schedule', () => setOpen(true)) : muted('Not in the schedule yet');
  }

  const finish = (result, message) => {
    setData(result);
    setOpen(false);
    setToast(message);
    requestAnimationFrame(() => lineRef.current?.focus());
  };

  return (
    <div className="overview-fact">
      <dt className="overview-label"><FactIcon name="project" />Bachelor project</dt>
      <dd>
        <span className="overview-value">{value}</span>
        {line}
        {toast && <Toast message={toast} onDone={hideToast} />}
        <OverviewDialog
          open={open && Boolean(draft)}
          title="Bachelor project"
          busy={busy}
          returnFocusTo={lineRef}
          onClose={() => setOpen(false)}
        >
          {draft && (
            <ProjectForm
              token={token}
              studentId={studentId}
              draft={draft}
              onBusyChange={setBusy}
              onCancel={() => setOpen(false)}
              onSaved={(result) => finish(result, result.message ?? 'Bachelor project saved')}
              onRemoved={(result) => finish(result, 'Bachelor project removed')}
            />
          )}
        </OverviewDialog>
      </dd>
    </div>
  );
}

export default BachelorProjectFact;
