import React, { useCallback, useEffect, useState } from 'react';
import { listAcademicTerms } from '../../api/academicTerms.js';
import { EmptyState, Pill, Skeleton, formatDay } from '../pageKit.jsx';
import AcademicTermForm from './AcademicTermForm.jsx';
import { deadlineOpen, termLabel, termTiming } from './terms/termRules.js';

function Deadline({ date }) {
  const open = deadlineOpen(date);
  return (
    <>
      {formatDay(date)}
      <small>{open ? 'Open' : 'Closed — actions blocked'}</small>
    </>
  );
}

// Administrator page for academic terms.
// Req 16: create a term and its dates.
export default function AcademicTerms({ session }) {
  const [terms, setTerms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const result = await listAcademicTerms(session.token);
      setTerms(result.data);
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, [session.token]);

  useEffect(() => { load(); }, [load]);

  function handleCreated(term) {
    setCreating(false);
    setNotice(`Saved. ${termLabel(term)} was created.`);
    setTerms((current) => [term, ...current].sort((a, b) => new Date(b.startDate) - new Date(a.startDate)));
  }

  return (
    <div className="kit-page">
      <header className="kit-header">
        <div>
          <p className="eyebrow">Administration</p>
          <h1>Academic terms</h1>
          <p className="kit-hint">Each term defines its teaching window and the deadlines after which advising actions and whole-schedule swaps are blocked.</p>
        </div>
        {!creating && (
          <div className="kit-header-actions">
            <button type="button" className="primary-button" onClick={() => { setCreating(true); setNotice(''); }}>New academic term</button>
          </div>
        )}
      </header>

      {notice && <div className="notice success" role="status">{notice}</div>}

      {creating && <AcademicTermForm session={session} onCreated={handleCreated} onCancel={() => setCreating(false)} />}

      <section className="kit-card" aria-labelledby="terms-title">
        <div className="kit-card-heading">
          <h2 id="terms-title">All terms</h2>
          {!loading && !loadError && <span className="count-pill">{terms.length} {terms.length === 1 ? 'term' : 'terms'}</span>}
        </div>

        {loading && terms.length === 0 && <Skeleton rows lines={4} label="Loading academic terms" />}
        {loadError && (
          <div className="notice error" role="alert">
            The terms could not be loaded: {loadError}{' '}
            <button type="button" className="kit-link-button" onClick={load}>Retry</button>
          </div>
        )}
        {!loading && !loadError && terms.length === 0 && (
          <EmptyState title="No academic terms yet">Create the first term to start adding course offerings to it.</EmptyState>
        )}

        {terms.length > 0 && (
          <div className="kit-table-wrap">
            <table className="kit-table">
              <thead>
                <tr>
                  <th scope="col">Term</th>
                  <th scope="col">Status</th>
                  <th scope="col">Term dates</th>
                  <th scope="col">Teaching</th>
                  <th scope="col">Advising deadline</th>
                  <th scope="col">Whole-schedule-swap deadline</th>
                </tr>
              </thead>
              <tbody>
                {terms.map((term) => {
                  const timing = termTiming(term);
                  return (
                    <tr key={term._id}>
                      <td><strong>{termLabel(term)}</strong></td>
                      <td><Pill tone={timing.tone}>{timing.label}</Pill></td>
                      <td className="is-nowrap">{formatDay(term.startDate)} – {formatDay(term.endDate)}</td>
                      <td className="is-nowrap">{formatDay(term.teachingStartDate)} – {formatDay(term.teachingEndDate)}</td>
                      <td className="is-nowrap"><Deadline date={term.advisingDeadline} /></td>
                      <td className="is-nowrap"><Deadline date={term.wholeScheduleSwapDeadline} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
