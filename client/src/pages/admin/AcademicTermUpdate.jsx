import React, { useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const seasons = ['', 'winter', 'spring', 'summer'];

const dateFields = [
  ['startDate', 'Term start'],
  ['endDate', 'Term end'],
  ['teachingStartDate', 'Teaching start'],
  ['teachingEndDate', 'Teaching end'],
  ['advisingDeadline', 'Advising deadline'],
  ['wholeScheduleSwapDeadline', 'Whole-schedule-swap deadline']
];

const emptyForm = {
  academicYear: '',
  season: '',
  startDate: '',
  endDate: '',
  teachingStartDate: '',
  teachingEndDate: '',
  advisingDeadline: '',
  wholeScheduleSwapDeadline: ''
};

export default function AcademicTermUpdate({ session }) {
  const [termId, setTermId] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');

    const payload = {};
    Object.entries(form).forEach(([key, value]) => {
      if (value !== '' && value !== null && value !== undefined) {
        payload[key] = value;
      }
    });

    if (Object.keys(payload).length === 0) {
      setError('Provide at least one field to update.');
      setBusy(false);
      return;
    }

    try {
      const response = await fetch(`${API_URL}/academic-terms/${encodeURIComponent(termId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || 'Failed to update academic term.');
      }

      setMessage(`Updated ${data.data.academicYear} / ${data.data.season}.`);
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card">
      <h2>17. Update academic term</h2>
      <p className="note">
        Leave fields blank to keep their current values. All provided dates are validated against
        the term start and end boundaries.
      </p>
      {message && <div className="notice success" role="status">{message}</div>}
      {error && <div className="notice error" role="alert">{error}</div>}
      <form onSubmit={handleSubmit}>
        <div className="form-grid">
          <label className="label">
            Academic term ID
            <input value={termId} onChange={(event) => setTermId(event.target.value)} required />
          </label>
          <label className="label">
            Academic year
            <input
              value={form.academicYear}
              onChange={(event) => updateField('academicYear', event.target.value)}
              placeholder="Optional"
            />
          </label>
          <label className="label">
            Season
            <select
              value={form.season}
              onChange={(event) => updateField('season', event.target.value)}
            >
              {seasons.map((season) => (
                <option key={season || 'unchanged'} value={season}>
                  {season || '— unchanged —'}
                </option>
              ))}
            </select>
          </label>
          {dateFields.map(([field, label]) => (
            <label className="label" key={field}>
              {label}
              <input
                type="date"
                value={form[field]}
                onChange={(event) => updateField(field, event.target.value)}
              />
            </label>
          ))}
        </div>
        <div className="form-actions">
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? 'Updating…' : 'Update term'}
          </button>
        </div>
      </form>
    </article>
  );
}
