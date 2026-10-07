import React, { useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

function formatGroup(group) {
  if (!group) return '';
  const major = group.major ?? '—';
  const semester = group.semester ?? '—';
  return `${major} · Sem ${semester}`;
}

export default function CourseOfferingsView({ session }) {
  const [termId, setTermId] = useState('');
  const [offerings, setOfferings] = useState([]);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function fetchOfferings(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSelected(null);
    setOfferings([]);

    try {
      const response = await fetch(
        `${API_URL}/course-offerings?term=${encodeURIComponent(termId)}`,
        {
          headers: { Authorization: `Bearer ${session.token}` }
        }
      );
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || 'Failed to load course offerings.');
      }

      setOfferings(data.data);
    } catch (fetchError) {
      setError(fetchError.message);
    } finally {
      setBusy(false);
    }
  }

  async function selectOffering(id) {
    setBusy(true);
    setError('');
    setSelected(null);
    try {
      const response = await fetch(`${API_URL}/course-offerings/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${session.token}` }
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || 'Failed to load offering details.');
      }

      setSelected(data.data);
    } catch (fetchError) {
      setError(fetchError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card">
      <h2>23. Course offerings for a term</h2>
      <p className="note">
        Enter an academic term ID to list every course offering for that term. Pick one from the
        list to view its instructors, eligible groups, publication status, and every lecture,
        tutorial, and lab slot with capacity information.
      </p>
      {error && <div className="notice error" role="alert">{error}</div>}
      <form onSubmit={fetchOfferings}>
        <div className="form-grid">
          <label className="label">
            Academic term ID
            <input value={termId} onChange={(event) => setTermId(event.target.value)} required />
          </label>
        </div>
        <div className="form-actions">
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? 'Loading…' : 'Load offerings'}
          </button>
        </div>
      </form>

      {offerings.length > 0 && (
        <ul className="course-list" style={{ marginTop: '1rem' }}>
          {offerings.map((offering) => (
            <li key={offering._id}>
              <strong>{offering.course?.code}</strong> — {offering.course?.name}{' '}
              <span className="mandatory-tag">
                {offering.isPublished ? 'Published' : 'Unpublished'}
              </span>
              <button
                className="text-button"
                type="button"
                onClick={() => selectOffering(offering._id)}
                style={{ marginLeft: '0.5rem' }}
              >
                View details
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <section className="dashboard-section" style={{ marginTop: '1.5rem' }}>
          <h3>
            {selected.course?.code} — {selected.course?.name}
          </h3>
          <dl className="profile-grid">
            <dt>Term</dt>
            <dd>
              {selected.term?.academicYear} / {selected.term?.season}
            </dd>
            <dt>Credit hours</dt>
            <dd>{selected.course?.creditHours ?? '—'}</dd>
            <dt>Instructors</dt>
            <dd>{(selected.instructors || []).join(', ') || '—'}</dd>
            <dt>Eligible groups</dt>
            <dd>{(selected.eligibleGroups || []).map(formatGroup).join('; ') || '—'}</dd>
            <dt>Published</dt>
            <dd>{selected.isPublished ? 'Yes' : 'No'}</dd>
          </dl>

          <h4>Slots</h4>
          {selected.slots?.length ? (
            <table className="profile-grid" style={{ display: 'table', width: '100%' }}>
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Group</th>
                  <th>Day</th>
                  <th>Time</th>
                  <th>Room</th>
                  <th>Capacity</th>
                  <th>Assigned</th>
                  <th>Remaining</th>
                </tr>
              </thead>
              <tbody>
                {selected.slots.map((slot) => (
                  <tr key={slot._id}>
                    <td>{slot.type}</td>
                    <td>{slot.groupNumber}</td>
                    <td>{slot.day}</td>
                    <td>
                      {slot.startTime}–{slot.endTime}
                    </td>
                    <td>{slot.room}</td>
                    <td>{slot.maximumCapacity}</td>
                    <td>{slot.assignedStudentCount}</td>
                    <td>{slot.remainingCapacity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="empty-state">No slots defined for this offering.</p>
          )}
        </section>
      )}
    </article>
  );
}
