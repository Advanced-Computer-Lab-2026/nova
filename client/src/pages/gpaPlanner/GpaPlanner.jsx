import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { gpaPlanner as api } from '../../api/sprint3.js';
import { BusyButton, ConfirmDialog, EmptyState, FieldError, Pill, Skeleton } from '../pageKit.jsx';

const fmt = (value) => (typeof value === 'number' ? value.toFixed(2) : '—');

// Feature 5: GPA target planner (GUC scale, lower is better: 0.7 best, 5.0 worst).
export default function GpaPlanner({ session }) {
  const token = session.token;
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [target, setTarget] = useState('');
  const [grades, setGrades] = useState({});
  const [projection, setProjection] = useState(null);
  const [projectError, setProjectError] = useState('');
  const [scenarioName, setScenarioName] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.load(token));
      setLoadError('');
    } catch (error) {
      setLoadError(error.message);
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  // Recalculate whenever the target or the expected grades change.
  useEffect(() => {
    if (!data) return undefined;
    const body = { grades: Object.fromEntries(Object.entries(grades).filter(([, grade]) => grade)) };
    if (target !== '') body.target = Number(target);
    const timer = setTimeout(async () => {
      try {
        const result = await api.project(token, body);
        setProjection(result.projection);
        setProjectError('');
      } catch (error) {
        setProjectError(error.message);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [data, target, grades, token]);

  async function saveScenario(event, asNew = false) {
    event?.preventDefault();
    setSaving(true);
    try {
      const body = { name: scenarioName.trim(), grades: Object.fromEntries(Object.entries(grades).filter(([, grade]) => grade)) };
      if (target !== '') body.target = Number(target);
      const result = await api.saveScenario(token, body, asNew ? null : editingId);
      toast.success(result.message);
      setEditingId(result.scenario.id);
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }

  function loadScenario(scenario) {
    setTarget(scenario.target ?? '');
    setGrades(scenario.grades);
    setScenarioName(scenario.name);
    setEditingId(scenario.id);
    // Bring the plan (target and grades) into view, where the opened scenario now shows.
    requestAnimationFrame(() => document.getElementById('gpa-plan-title')?.closest('section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  function newScenario() { setGrades({}); setScenarioName(''); setEditingId(null); }

  async function removeScenario() {
    setDeleteBusy(true);
    try {
      await api.deleteScenario(token, deleting.id);
      toast.success('Scenario deleted.');
      if (editingId === deleting.id) newScenario();
      setDeleting(null);
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setDeleteBusy(false);
    }
  }

  const status = useMemo(() => {
    if (!projection || projection.target == null) return null;
    if (!projection.targetReachable) return { tone: 'danger', title: 'Target out of reach', text: `Even with A+ in every current course, the best cumulative GPA you can reach is ${fmt(projection.bestCumulativeGpa)}.` };
    if (!projection.complete) return { tone: 'warning', title: `You need a ${fmt(projection.requiredSemesterGpa)} semester GPA`, text: projection.alreadySecured ? 'Your target is safe even with the lowest passing grades.' : 'Pick an expected grade for every course to see whether you meet the target.' };
    return projection.meetsTarget
      ? { tone: 'success', title: 'Target met', text: `Projected ${fmt(projection.projectedCumulativeGpa)}, ${fmt(Math.abs(projection.gap))} better than your target.` }
      : { tone: 'danger', title: 'Target not met', text: `Projected ${fmt(projection.projectedCumulativeGpa)}, ${fmt(projection.gap)} short of your target of ${fmt(projection.target)}.` };
  }, [projection]);

  if (loadError) return <div className="kit-page s3-page"><div className="notice error" role="alert">The planner could not be loaded: {loadError} <button type="button" className="kit-link-button" onClick={load}>Retry</button></div></div>;
  if (!data) return <div className="kit-page s3-page"><section className="kit-card"><Skeleton lines={5} label="Loading GPA planner" /></section></div>;

  return (
    <div className="kit-page s3-page">
      <header className="kit-header">
        <div>
          <p className="eyebrow">Academics</p>
          <h1>GPA target planner</h1>
          <p className="kit-hint">Plan this semester's grades against a target cumulative GPA. GUC scale: 0.7 is the best, 5.0 the worst. Nothing here changes your official record.</p>
        </div>
      </header>

      <section className="kit-card" aria-labelledby="gpa-now-title">
        <div className="kit-card-heading"><h2 id="gpa-now-title">Where I am now</h2></div>
        <div className="s3-stats">
          <div className="s3-stat"><small>Cumulative GPA</small><strong>{fmt(data.current.cumulativeGpa)}</strong><span>From graded courses on record</span></div>
          <div className="s3-stat"><small>Counted credit hours</small><strong>{data.current.countedHours}</strong><span>Hours in the GPA so far</span></div>
          <div className="s3-stat"><small>Current courses</small><strong>{data.courses.length}</strong><span>{data.courses.reduce((sum, course) => sum + course.creditHours, 0)} credit hours this semester</span></div>
        </div>
      </section>

      {data.courses.length === 0 ? (
        <section className="kit-card"><EmptyState title="No current courses">The planner needs this semester's courses from your schedule or academic record.</EmptyState></section>
      ) : (
        <section className="kit-card" aria-labelledby="gpa-plan-title">
          <div className="kit-card-heading">
            <h2 id="gpa-plan-title">{editingId ? `Scenario: ${scenarioName}` : 'Plan this semester'}</h2>
            {editingId && <button type="button" className="text-button" onClick={newScenario}>Start a new scenario</button>}
          </div>
          <div className="kit-form-grid">
            <div className="kit-field">
              <label htmlFor="gpa-target">Target cumulative GPA</label>
              <input id="gpa-target" type="number" min="0.7" max="5" step="0.01" value={target} onChange={(event) => setTarget(event.target.value)} placeholder="e.g. 1.70" aria-invalid={Boolean(projectError)} />
              <FieldError message={projectError} />
            </div>
          </div>
          <div className="kit-table-wrap" style={{ marginTop: 14 }}>
            <table className="kit-table">
              <thead><tr><th scope="col">Course</th><th scope="col">Credit hours</th><th scope="col">Expected grade</th><th scope="col">Points</th></tr></thead>
              <tbody>
                {data.courses.map((course) => {
                  const row = projection?.rows.find((item) => String(item.courseId) === String(course.id));
                  return (
                    <tr key={course.id}>
                      <td><strong>{course.code}</strong><small>{course.name}</small></td>
                      <td>{course.creditHours}</td>
                      <td>
                        <label className="visually-hidden" htmlFor={`grade-${course.id}`}>Expected grade for {course.code}</label>
                        <select id={`grade-${course.id}`} className="s3-grade-select" value={grades[course.id] ?? ''} onChange={(event) => setGrades({ ...grades, [course.id]: event.target.value })}>
                          <option value="">Not chosen</option>
                          {data.gradeScale.map((item) => <option key={item.grade} value={item.grade}>{item.grade} ({item.points.toFixed(1)})</option>)}
                        </select>
                      </td>
                      <td>{row?.points != null ? row.points.toFixed(1) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {projection && (
            <div className="s3-stats" style={{ marginTop: 18 }}>
              <div className="s3-stat"><small>Required semester GPA</small><strong>{projection.target == null ? '—' : projection.targetReachable ? fmt(projection.requiredSemesterGpa) : 'Not possible'}</strong><span>{projection.target == null ? 'Enter a target' : `To reach ${fmt(projection.target)}`}</span></div>
              <div className="s3-stat"><small>Projected semester GPA</small><strong>{fmt(projection.projectedSemesterGpa)}</strong><span>{projection.complete ? 'From your expected grades' : `${projection.gradedHours}/${projection.plannedHours} hours graded`}</span></div>
              <div className="s3-stat"><small>Projected cumulative GPA</small><strong>{fmt(projection.projectedCumulativeGpa)}</strong><span>After this semester</span></div>
              <div className="s3-stat"><small>Best possible cumulative</small><strong>{fmt(projection.bestCumulativeGpa)}</strong><span>With A+ in every course</span></div>
            </div>
          )}
          {status && (
            <div className={`s3-stat is-${status.tone}`} style={{ marginTop: 14 }} role="status">
              <small>{status.title}</small>
              <span style={{ fontSize: 14, color: 'inherit' }}>{status.text}</span>
            </div>
          )}

          <form className="s3-inline" style={{ marginTop: 18 }} onSubmit={saveScenario}>
            <div className="kit-field" style={{ margin: 0, minWidth: 260 }}>
              <label htmlFor="gpa-name" className="visually-hidden">Scenario name</label>
              <input id="gpa-name" value={scenarioName} onChange={(event) => setScenarioName(event.target.value)} maxLength={60} placeholder="Scenario name, e.g. Focus on Databases" />
            </div>
            {editingId ? (
              <>
                <BusyButton type="submit" className="secondary-button" busy={saving} busyLabel="Saving" disabled={!scenarioName.trim()}>Update "{data.scenarios.find((item) => item.id === editingId)?.name ?? scenarioName}"</BusyButton>
                <button type="button" className="primary-button" disabled={saving || !scenarioName.trim()} onClick={() => saveScenario(null, true)}>Save as new scenario</button>
              </>
            ) : (
              <BusyButton type="submit" busy={saving} busyLabel="Saving" disabled={!scenarioName.trim()}>Save scenario</BusyButton>
            )}
          </form>
        </section>
      )}

      <section className="kit-card" aria-labelledby="gpa-compare-title">
        <div className="kit-card-heading"><h2 id="gpa-compare-title">Compare scenarios</h2><span className="count-pill">{data.scenarios.length}</span></div>
        {data.scenarios.length === 0 ? <EmptyState title="No saved scenarios">Save a plan above to compare different grade combinations side by side.</EmptyState> : (
          <div className="kit-table-wrap">
            <table className="kit-table">
              <thead>
                <tr>
                  <th scope="col">Scenario</th>
                  {data.courses.map((course) => <th key={course.id} scope="col">{course.code}</th>)}
                  <th scope="col">Semester</th><th scope="col">Cumulative</th><th scope="col">Target</th><th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.scenarios.map((scenario) => (
                  <tr key={scenario.id} className={editingId === scenario.id ? 'is-selected' : undefined}>
                    <td><strong>{scenario.name}</strong></td>
                    {data.courses.map((course) => <td key={course.id}>{scenario.grades[course.id] ?? '—'}</td>)}
                    <td>{fmt(scenario.projection.projectedSemesterGpa)}</td>
                    <td><strong>{fmt(scenario.projection.projectedCumulativeGpa)}</strong></td>
                    <td>
                      {scenario.target == null ? '—' : (
                        <>{fmt(scenario.target)} {scenario.projection.complete && (scenario.projection.meetsTarget ? <Pill tone="success">Met</Pill> : <Pill tone="danger">Gap {fmt(scenario.projection.gap)}</Pill>)}</>
                      )}
                    </td>
                    <td>
                      <div className="kit-row-actions">
                        <button type="button" className="secondary-button" onClick={() => loadScenario(scenario)}>Open</button>
                        <button type="button" className="danger-button" onClick={() => setDeleting(scenario)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {deleting && (
        <ConfirmDialog title={`Delete "${deleting.name}"?`} confirmLabel="Delete scenario" busyLabel="Deleting" busy={deleteBusy} onConfirm={removeScenario} onCancel={() => setDeleting(null)}>
          This saved scenario is removed. Your official record is not affected.
        </ConfirmDialog>
      )}
    </div>
  );
}
