import React, { useEffect, useMemo, useState } from 'react';
import { duplicateCourseOfferings } from '../../api/courseOfferings.js';
import { BusyButton, EmptyState, FieldError, Pill, capitalize } from '../pageKit.jsx';
import { termName } from './CourseOfferingsView.jsx';
import { CountUp } from '../../theme/nebulaMotion.jsx';
import './courseOfferingsView.css';

const SEASONS = ['winter', 'spring', 'summer'];

function DuplicationReport({ report }) {
  const withConflicts = report.created.filter((item) => item.conflicts.length > 0);
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className={`notice ${report.dryRun ? '' : 'success'}`} role="status">
        <strong>{report.dryRun ? 'Preview only, nothing is saved yet.' : 'Saved.'}</strong> {report.message}
      </div>

      <div className="dup-counters">
        <div className="dup-counter is-copied"><strong><CountUp value={report.created.length} /></strong><span>{report.dryRun ? 'Will be copied' : 'Copied'}</span></div>
        <div className="dup-counter is-conflicts"><strong><CountUp value={report.conflictCount ?? 0} /></strong><span>Conflicts to review</span></div>
        <div className="dup-counter is-skipped"><strong><CountUp value={report.skipped.length} /></strong><span>Skipped</span></div>
      </div>

      {withConflicts.length > 0 && (
        <div>
          <h3 className="kit-section-title" style={{ marginTop: 0 }}>Conflicts to review ({report.conflictCount})</h3>
          <ul className="kit-issues">
            {withConflicts.flatMap((item) => item.conflicts.map((conflict) => <li key={`${item.code}-${conflict}`}>{conflict}</li>))}
          </ul>
        </div>
      )}

      {report.created.length > 0 && (
        <div>
          <h3 className="kit-section-title" style={{ marginTop: 0 }}>{report.dryRun ? 'Will be copied' : 'Copied'} as unpublished drafts ({report.created.length})</h3>
          <div className="kit-table-wrap">
            <table className="kit-table">
              <thead><tr><th scope="col">Course</th><th scope="col" className="is-num">Groups</th><th scope="col">Review</th></tr></thead>
              <tbody>
                {report.created.map((item) => (
                  <tr key={item.code}>
                    <td><strong>{item.code}</strong><small>{item.name}</small></td>
                    <td className="is-num">{item.slotCount}</td>
                    <td>{item.conflicts.length ? <Pill tone="warning">{item.conflicts.length} conflict{item.conflicts.length === 1 ? '' : 's'}</Pill> : <Pill tone="success">No conflicts</Pill>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {report.skipped.length > 0 && (
        <div>
          <h3 className="kit-section-title" style={{ marginTop: 0 }}>Skipped ({report.skipped.length})</h3>
          <div className="kit-table-wrap">
            <table className="kit-table">
              <thead><tr><th scope="col">Course</th><th scope="col">Reason</th></tr></thead>
              <tbody>
                {report.skipped.map((item, index) => (
                  <tr key={`${item.code}-${index}`}><td><strong>{item.code}</strong><small>{item.name}</small></td><td>{item.reason}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// Req 24: the Administrator selects the source academic year and season (a previous term) and an
// existing target term, previews the copy, then copies the offerings as unpublished drafts.
// Enrolled students, assigned counts, schedule assignments, requests, publication status and
// history are not copied; existing offerings in the target term are skipped, never overwritten.
export default function DuplicateCourseOfferings({ session, terms, initialTargetId, onDone, onClose }) {
  const [targetTermId, setTargetTermId] = useState(initialTargetId ?? '');
  const [sourceYear, setSourceYear] = useState('');
  const [sourceSeason, setSourceSeason] = useState('');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState('');

  const target = terms.find((term) => term._id === targetTermId);
  // Only terms that start before the target can be the source ("a previous term").
  const sourceTerms = useMemo(
    () => terms.filter((term) => target && term._id !== target._id && new Date(term.startDate) < new Date(target.startDate)),
    [terms, target]
  );
  const sourceYears = [...new Set(sourceTerms.map((term) => term.academicYear))].sort().reverse();
  const seasonsForYear = SEASONS.filter((season) => sourceTerms.some((term) => term.academicYear === sourceYear && term.season === season));

  // A changed selection invalidates an earlier preview.
  useEffect(() => { setReport(null); setError(''); }, [targetTermId, sourceYear, sourceSeason]);
  useEffect(() => { if (sourceYear && !seasonsForYear.includes(sourceSeason)) setSourceSeason(''); }, [sourceYear]); // eslint-disable-line react-hooks/exhaustive-deps

  function validate() {
    const errors = {};
    if (!targetTermId) errors.target = 'Choose the term to copy into.';
    if (!sourceYear) errors.year = 'Choose the source academic year.';
    if (!sourceSeason) errors.season = 'Choose the source season.';
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function run(dryRun) {
    if (!validate()) return;
    setBusy(dryRun ? 'preview' : 'copy');
    setError('');
    try {
      const result = await duplicateCourseOfferings(session.token, { sourceAcademicYear: sourceYear, sourceSeason, targetTermId, dryRun });
      setReport(result);
      if (!dryRun) onDone(result);
    } catch (runError) {
      setError(runError.message);
    } finally {
      setBusy('');
    }
  }

  const copied = report && !report.dryRun;

  return (
    <section className="kit-card" aria-labelledby="duplicate-title">
      <div className="kit-card-heading">
        <div>
          <h2 id="duplicate-title">Copy offerings from a previous term</h2>
        </div>
        <p>Copies courses, instructors, eligible groups and lecture, tutorial and lab groups (days, times, rooms, maximum capacities). Students, assigned counts, schedules, requests and history are not copied.</p>
      </div>

      {terms.length < 2 ? (
        <EmptyState title="At least two terms are needed" action={<button type="button" className="secondary-button" onClick={onClose}>Close</button>}>
          Copying needs a previous term to copy from and a target term. Create the missing term on the Academic Terms page first.
        </EmptyState>
      ) : (
        <>
          <div className="kit-form-grid">
            <label className={`kit-field ${fieldErrors.target ? 'has-error' : ''}`} htmlFor="duplicate-target">
              Target term
              <select id="duplicate-target" value={targetTermId} disabled={copied} onChange={(event) => { setTargetTermId(event.target.value); setSourceYear(''); setSourceSeason(''); }}>
                <option value="">Choose a term</option>
                {terms.map((term) => <option key={term._id} value={term._id}>{termName(term)}</option>)}
              </select>
              <FieldError message={fieldErrors.target} />
            </label>
            <label className={`kit-field ${fieldErrors.year ? 'has-error' : ''}`} htmlFor="duplicate-year">
              Source academic year
              <select id="duplicate-year" value={sourceYear} disabled={!target || copied} onChange={(event) => setSourceYear(event.target.value)}>
                <option value="">{target ? (sourceYears.length ? 'Choose a year' : 'No earlier terms') : 'Choose the target first'}</option>
                {sourceYears.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
              <FieldError message={fieldErrors.year} />
            </label>
            <label className={`kit-field ${fieldErrors.season ? 'has-error' : ''}`} htmlFor="duplicate-season">
              Source season
              <select id="duplicate-season" value={sourceSeason} disabled={!sourceYear || copied} onChange={(event) => setSourceSeason(event.target.value)}>
                <option value="">Choose a season</option>
                {seasonsForYear.map((season) => <option key={season} value={season}>{capitalize(season)}</option>)}
              </select>
              <FieldError message={fieldErrors.season} />
            </label>
          </div>

          {error && <div className="notice error" role="alert" style={{ marginTop: 16 }}><strong>Not copied.</strong> {error}</div>}

          <div className="kit-actions">
            {!copied && (
              <>
                <BusyButton type="button" className="secondary-button" busy={busy === 'preview'} busyLabel="Checking…" disabled={busy === 'copy'} onClick={() => run(true)}>
                  Preview
                </BusyButton>
                {report?.dryRun && report.created.length > 0 && (
                  <BusyButton type="button" busy={busy === 'copy'} busyLabel="Copying…" onClick={() => run(false)}>
                    Copy {report.created.length} offering{report.created.length === 1 ? '' : 's'} as drafts
                  </BusyButton>
                )}
              </>
            )}
            <span className="kit-actions-spacer" />
            <button type="button" className="secondary-button" onClick={onClose} disabled={Boolean(busy)}>{copied ? 'Done' : 'Cancel'}</button>
          </div>

          {report && <div style={{ marginTop: 20 }}><DuplicationReport report={report} /></div>}
        </>
      )}
    </section>
  );
}
