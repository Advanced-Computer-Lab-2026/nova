import React, { useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';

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
      const data = await apiRequest(`/course-offerings/${encodeURIComponent(offeringId)}/${action}`, { method: 'PATCH', token: session.token });

      setResult(data.data);
    } catch (publishError) {
      const dependentCount = publishError.response?.dependentScheduleCount;
      const detail = dependentCount ? ` (${dependentCount} schedule(s) depend on it)` : '';
      setError(`${publishError.message}${detail}`);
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
