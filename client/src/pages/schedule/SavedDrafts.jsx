import React, { useCallback, useEffect, useState } from 'react';
import { getSavedDrafts } from '../../api/advisingDrafts.js';
import { EmptyState, formatDateTime, Pill, Skeleton } from '../pageKit.jsx';
import '../pageKit.css';
import './draftWorkflow.css';

const SEASONS = { winter: 'Winter', spring: 'Spring', summer: 'Summer' };

// "5 minutes ago", "yesterday"; the exact date and time stays in the tooltip.
const RELATIVE = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function relativeTime(value) {
  if (!value) return '';
  const seconds = (new Date(value).getTime() - Date.now()) / 1000;
  const steps = [[60, 'second'], [60, 'minute'], [24, 'hour'], [7, 'day'], [4.35, 'week'], [12, 'month'], [Infinity, 'year']];
  let amount = seconds;
  for (const [size, unit] of steps) {
    if (Math.abs(amount) < size) return RELATIVE.format(Math.round(amount), unit);
    amount /= size;
  }
  return formatDateTime(value);
}

// Req 74: the drafts that can still be edited, so work can be picked up again later.
export default function SavedDrafts({ token, refreshKey = 0, onContinue }) {
  const [state, setState] = useState({ loading: true, error: '', drafts: [] });

  const load = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: '' }));
    try {
      setState({ loading: false, error: '', drafts: (await getSavedDrafts(token)).drafts });
    } catch (error) {
      setState({ loading: false, error: error.message, drafts: [] });
    }
  }, [token]);

  useEffect(() => { load(); }, [load, refreshKey]);

  return (
    <section className="saved-drafts" aria-label="Saved drafts">
      <h2>Draft schedules</h2>
      <p className="section-hint">Drafts you can continue editing. Students cannot see them until they are marked Ready for Student Review.</p>
      {state.loading && state.drafts.length === 0 && <Skeleton lines={3} rows label="Loading draft schedules" />}
      {state.error && (
        <div className="notice error" role="alert">{state.error} <button type="button" className="text-button" onClick={load}>Retry</button></div>
      )}
      {!state.loading && !state.error && state.drafts.length === 0 && (
        <EmptyState title="No draft schedules">Create a draft for an advising student and it will appear here.</EmptyState>
      )}
      {state.drafts.length > 0 && (
        <div className="draft-scroll">
          <table>
            <thead>
              <tr><th>Student</th><th>Draft type</th><th>Term</th><th>Courses</th><th>Slots</th><th>Hours</th><th>Last saved</th><th /></tr>
            </thead>
            <tbody>
              {state.drafts.map((draft) => (
                <tr key={draft.scheduleId}>
                  <td>{draft.student.fullName}<br /><small className="draft-muted">{draft.student.studentId}</small></td>
                  {/* Req 82: a reopened schedule is told apart from a first draft; its reason shows under Draft checks. */}
                  <td>{draft.reopened ? <Pill tone="warning">Reopened</Pill> : <Pill>First draft</Pill>}</td>
                  <td>{draft.term ? `${SEASONS[draft.term.season] ?? draft.term.season} ${draft.term.academicYear}` : '—'}</td>
                  <td>{draft.courseCount}</td>
                  <td>{draft.assignedSlotCount}</td>
                  <td>{draft.creditHours}</td>
                  <td><time dateTime={draft.lastSavedAt ?? draft.updatedAt} title={formatDateTime(draft.lastSavedAt ?? draft.updatedAt)}>{relativeTime(draft.lastSavedAt ?? draft.updatedAt)}</time></td>
                  <td><button type="button" className="secondary-button" aria-label={`Continue editing the draft of ${draft.student.fullName}`} onClick={() => onContinue(draft.student.studentId)}>Continue editing</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
