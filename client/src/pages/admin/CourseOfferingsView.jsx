import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getCourseOffering, getCourseOfferingFormOptions, listCourseOfferings } from '../../api/courseOfferings.js';
import { EmptyState, Pill, Skeleton, capitalize } from '../pageKit.jsx';

const SLOT_TYPE_ORDER = { lecture: 0, tutorial: 1, lab: 2 };

export const termName = (term) => (term ? `${capitalize(term.season)} ${term.academicYear}` : '');

// The current term (today between its start and end), otherwise the newest one.
function defaultTermId(terms) {
  const today = new Date();
  const current = terms.find((term) => new Date(term.startDate) <= today && today <= new Date(term.endDate));
  return (current ?? terms[0])?._id ?? '';
}

const groupsText = (groups = []) =>
  groups.map((group) => `${group.major} · Semester ${group.semester}`).join(', ') || '—';

function slotCounts(slots = []) {
  const counts = { lecture: 0, tutorial: 0, lab: 0 };
  slots.forEach((slot) => { counts[slot.type] = (counts[slot.type] ?? 0) + 1; });
  return ['lecture', 'tutorial', 'lab']
    .filter((type) => counts[type] > 0)
    .map((type) => `${counts[type]} ${type}${counts[type] === 1 ? '' : 's'}`)
    .join(' · ') || 'No groups';
}

export function PublicationPill({ isPublished }) {
  return isPublished ? <Pill tone="success">Published</Pill> : <Pill tone="muted">Unpublished draft</Pill>;
}

// Req 23: one offering with all of its details and every lecture, tutorial and lab group.
function OfferingDetails({ offering, onBack, actions }) {
  const slots = [...(offering.slots ?? [])].sort((a, b) =>
    (SLOT_TYPE_ORDER[a.type] ?? 9) - (SLOT_TYPE_ORDER[b.type] ?? 9)
    || String(a.groupNumber).localeCompare(String(b.groupNumber), undefined, { numeric: true }));

  return (
    <section className="kit-card" aria-labelledby="offering-details-title">
      <button type="button" className="kit-back" onClick={onBack}>← Back to offerings</button>
      <div className="kit-card-heading" style={{ marginTop: 16 }}>
        <div>
          <p className="eyebrow">{termName(offering.term)}</p>
          <h2 id="offering-details-title">{offering.course?.code} — {offering.course?.name}</h2>
        </div>
        <PublicationPill isPublished={offering.isPublished} />
      </div>
      {actions}
      <dl className="kit-details">
        <div><dt>Academic year</dt><dd>{offering.term?.academicYear ?? '—'}</dd></div>
        <div><dt>Term</dt><dd>{capitalize(offering.term?.season) || '—'}</dd></div>
        <div><dt>Credit hours</dt><dd>{offering.course?.creditHours ?? '—'}</dd></div>
        <div><dt>Instructors</dt><dd>{(offering.instructors ?? []).join(', ') || '—'}</dd></div>
        <div><dt>Eligible major / semester groups</dt><dd>{groupsText(offering.eligibleGroups)}</dd></div>
        <div><dt>Publication status</dt><dd>{offering.isPublished ? 'Published' : 'Unpublished — cannot be scheduled'}</dd></div>
      </dl>

      <h3 className="kit-section-title">Lecture, tutorial and lab groups</h3>
      {slots.length === 0 ? (
        <EmptyState title="No groups yet">This offering has no lecture, tutorial or lab groups.</EmptyState>
      ) : (
        <div className="kit-table-wrap">
          <table className="kit-table">
            <thead>
              <tr>
                <th scope="col">Type</th>
                <th scope="col">Group</th>
                <th scope="col">Day</th>
                <th scope="col">Time</th>
                <th scope="col">Room</th>
                <th scope="col" className="is-num">Max capacity</th>
                <th scope="col" className="is-num">Assigned</th>
                <th scope="col" className="is-num">Remaining</th>
              </tr>
            </thead>
            <tbody>
              {slots.map((slot) => {
                const remaining = slot.remainingCapacity ?? slot.maximumCapacity - slot.assignedStudentCount;
                return (
                  <tr key={slot._id ?? slot.id}>
                    <td>{capitalize(slot.type)}</td>
                    <td>{slot.groupNumber}</td>
                    <td>{slot.day}</td>
                    <td className="is-nowrap">{slot.startTime}–{slot.endTime}</td>
                    <td>{slot.room}</td>
                    <td className="is-num">{slot.maximumCapacity}</td>
                    <td className="is-num">{slot.assignedStudentCount}</td>
                    <td className="is-num">{remaining}{remaining <= 0 && <small>Full</small>}</td>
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

// Req 23: the Administrator views the course offerings of an academic term and selects one
// to view all of its details and slots. The term is picked from a list (no IDs to type).
// `renderRowActions` / `renderDetailActions` let later requirements add actions to the same view.
export default function CourseOfferingsView({ session, refreshKey = 0, renderRowActions, renderDetailActions, onTermsLoaded, onTermChange, headerAction }) {
  const { token } = session;
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState('');
  const [offerings, setOfferings] = useState([]);
  const [loadingTerms, setLoadingTerms] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState(null);
  const [detailsError, setDetailsError] = useState('');

  const loadTerms = useCallback(async () => {
    setLoadingTerms(true);
    setError('');
    try {
      const result = await getCourseOfferingFormOptions(token);
      setTerms(result.terms);
      onTermsLoaded?.(result.terms);
      setTermId((current) => current || defaultTermId(result.terms));
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoadingTerms(false);
    }
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { loadTerms(); }, [loadTerms, refreshKey]);

  const loadOfferings = useCallback(async () => {
    if (!termId) return;
    setLoading(true);
    setError('');
    try {
      const result = await listCourseOfferings(token, termId);
      setOfferings(result.offerings);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, [token, termId]);

  useEffect(() => { loadOfferings(); }, [loadOfferings, refreshKey]);
  useEffect(() => { onTermChange?.(terms.find((term) => term._id === termId) ?? null); }, [termId, terms]); // eslint-disable-line react-hooks/exhaustive-deps

  async function openOffering(id) {
    setDetailsError('');
    setSelected({ loading: true });
    try {
      const result = await getCourseOffering(token, id);
      setSelected(result.data);
    } catch (loadError) {
      setSelected(null);
      setDetailsError(loadError.message);
    }
  }

  // Lets actions (such as publishing) update the list and the open details in place.
  function replaceOffering(updated) {
    setOfferings((current) => current.map((item) => (item._id === updated._id ? { ...item, ...updated } : item)));
    setSelected((current) => (current && current._id === updated._id ? { ...current, ...updated } : current));
  }

  const visible = useMemo(() => {
    const text = search.trim().toLowerCase();
    return offerings.filter((offering) => {
      if (status === 'published' && !offering.isPublished) return false;
      if (status === 'unpublished' && offering.isPublished) return false;
      if (!text) return true;
      return `${offering.course?.code} ${offering.course?.name}`.toLowerCase().includes(text);
    });
  }, [offerings, search, status]);

  if (selected) {
    if (selected.loading) return <section className="kit-card"><Skeleton lines={6} label="Loading offering details" /></section>;
    return (
      <OfferingDetails
        offering={selected}
        onBack={() => setSelected(null)}
        actions={renderDetailActions?.(selected, replaceOffering)}
      />
    );
  }

  const publishedCount = offerings.filter((offering) => offering.isPublished).length;

  return (
    <section className="kit-card" aria-labelledby="offerings-title">
      <div className="kit-card-heading">
        <div>
          <p className="eyebrow">Course offerings</p>
          <h2 id="offerings-title">Offerings by term</h2>
        </div>
        {headerAction}
        <p>Select a term, then open an offering to see its instructors, eligible groups, publication status and every group with its capacity.</p>
      </div>

      {loadingTerms && terms.length === 0 ? <Skeleton lines={2} label="Loading terms" /> : (
        <div className="kit-toolbar">
          <label className="kit-field" htmlFor="offerings-term">
            Academic term
            <select id="offerings-term" value={termId} onChange={(event) => { setTermId(event.target.value); setSearch(''); setStatus(''); }}>
              {terms.length === 0 && <option value="">No terms yet</option>}
              {terms.map((term) => <option key={term._id} value={term._id}>{termName(term)}</option>)}
            </select>
          </label>
          <label className="kit-field" htmlFor="offerings-search">
            Search
            <input id="offerings-search" type="search" placeholder="Course code or name" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <label className="kit-field" htmlFor="offerings-status">
            Publication status
            <select id="offerings-status" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">All</option>
              <option value="published">Published</option>
              <option value="unpublished">Unpublished</option>
            </select>
          </label>
        </div>
      )}

      {error && (
        <div className="notice error" role="alert">
          {error}{' '}<button type="button" className="kit-link-button" onClick={terms.length ? loadOfferings : loadTerms}>Retry</button>
        </div>
      )}
      {detailsError && <div className="notice error" role="alert">The offering could not be opened: {detailsError}</div>}

      {!loadingTerms && terms.length === 0 && !error && (
        <EmptyState title="No academic terms yet">Create an academic term first, then add course offerings to it.</EmptyState>
      )}

      {termId && loading && offerings.length === 0 && <Skeleton rows lines={5} label="Loading offerings" />}
      {termId && loading && offerings.length > 0 && <p className="kit-inline-progress"><span className="kit-spinner" aria-hidden="true" />Refreshing…</p>}

      {termId && !loading && !error && offerings.length === 0 && (
        <EmptyState title="No offerings in this term">Create an offering for this term, or duplicate offerings from a previous term.</EmptyState>
      )}

      {offerings.length > 0 && (
        <>
          <p className="kit-inline-progress" style={{ margin: '0 0 10px' }}>
            {visible.length} of {offerings.length} offerings · {publishedCount} published
          </p>
          {visible.length === 0 ? (
            <EmptyState title="No offerings match" action={<button type="button" className="secondary-button" onClick={() => { setSearch(''); setStatus(''); }}>Clear search and filter</button>} />
          ) : (
            <div className="kit-table-wrap">
              <table className="kit-table">
                <thead>
                  <tr>
                    <th scope="col">Course</th>
                    <th scope="col" className="is-num">Credit hours</th>
                    <th scope="col">Instructors</th>
                    <th scope="col">Eligible groups</th>
                    <th scope="col">Groups</th>
                    <th scope="col">Status</th>
                    <th scope="col"><span className="visually-hidden">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((offering) => (
                    <tr key={offering._id} className="is-selectable" onClick={() => openOffering(offering._id)}>
                      <td>
                        <button type="button" className="kit-link-button" onClick={(event) => { event.stopPropagation(); openOffering(offering._id); }}>
                          {offering.course?.code}
                        </button>
                        <small>{offering.course?.name}</small>
                      </td>
                      <td className="is-num">{offering.course?.creditHours ?? '—'}</td>
                      <td>{(offering.instructors ?? []).join(', ') || '—'}</td>
                      <td>{groupsText(offering.eligibleGroups)}</td>
                      <td className="is-nowrap">{slotCounts(offering.slots)}</td>
                      <td><PublicationPill isPublished={offering.isPublished} /></td>
                      <td onClick={(event) => event.stopPropagation()}>
                        <div className="kit-row-actions">
                          {renderRowActions?.(offering, replaceOffering)}
                          <button type="button" className="secondary-button" onClick={() => openOffering(offering._id)}>View</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
