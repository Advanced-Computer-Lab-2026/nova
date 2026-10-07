import React, { useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function CourseOfferingPublication({ session }) {
  const [offeringId, setOfferingId] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  async function toggle(action) {
    setBusy(true);
    setError('');
    setResult(null);

    try {
      const response = await fetch(
        `${API_URL}/course-offerings/${encodeURIComponent(offeringId)}/${action}`,
        {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${session.token}` }
        }
      );
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const detail = data.dependentScheduleCount
          ? ` (${data.dependentScheduleCount} schedule(s) depend on it)`
          : '';
        throw new Error(`${data.message || 'Request failed.'}${detail}`);
      }

      setResult(data.data);
    } catch (publishError) {
      setError(publishError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card">
      <h2>27. Publish or unpublish an offering</h2>
      <p className="note">
        Only published offerings appear during schedule creation, graduation planning, or
        slot-change requests. Unpublishing is blocked when it would invalidate an active or
        processed schedule.
      </p>
      {error && <div className="notice error" role="alert">{error}</div>}
      {result && (
        <div className="notice success" role="status">
          Offering is now {result.isPublished ? 'published' : 'unpublished'}.
        </div>
      )}
      <div className="form-grid">
        <label className="label">
          Course offering ID
          <input value={offeringId} onChange={(event) => setOfferingId(event.target.value)} required />
        </label>
      </div>
      <div className="form-actions">
        <button
          className="primary-button"
          type="button"
          onClick={() => toggle('publish')}
          disabled={busy || !offeringId.trim()}
        >
          Publish
        </button>
        <button
          className="primary-button"
          type="button"
          onClick={() => toggle('unpublish')}
          disabled={busy || !offeringId.trim()}
          style={{ marginLeft: '0.5rem' }}
        >
          Unpublish
        </button>
      </div>
    </article>
  );
}
