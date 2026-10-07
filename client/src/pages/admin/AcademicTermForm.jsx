import React, { useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const seasons = ['winter', 'spring', 'summer'];

const initialState = {
  academicYear: '',
  season: 'winter',
  startDate: '',
  endDate: '',
  teachingStartDate: '',
  teachingEndDate: '',
  advisingDeadline: '',
  wholeScheduleSwapDeadline: ''
};

export default function AcademicTermForm({ session }) {
  const [form, setForm] = useState(initialState);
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

    try {
      const response = await fetch(`${API_URL}/academic-terms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`
        },
        body: JSON.stringify(form)
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || 'Failed to create academic term.');
      }

      setMessage(`Created ${data.data.academicYear} / ${data.data.season}.`);
      setForm(initialState);
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card">
      <h2>16. Create academic term</h2>
      <p className="note">
        Only administrators can create terms. Dates define the term boundaries, teaching window,
        advising deadline, and the normal-student whole-schedule-swap deadline.
      </p>
      {message && <div className="notice success" role="status">{message}</div>}
      {error && <div className="notice error" role="alert">{error}</div>}
      <form onSubmit={handleSubmit}>
        <div className="form-grid">
          <label className="label">
            Academic year
            <input
              value={form.academicYear}
              onChange={(event) => updateField('academicYear', event.target.value)}
              placeholder="2025-2026"
              required
            />
          </label>
          <label className="label">
            Season
            <select
              value={form.season}
              onChange={(event) => updateField('season', event.target.value)}
            >
              {seasons.map((season) => (
                <option key={season} value={season}>
                  {season}
                </option>
              ))}
            </select>
          </label>
          <label className="label">
            Term start
            <input
              type="date"
              value={form.startDate}
              onChange={(event) => updateField('startDate', event.target.value)}
              required
            />
          </label>
          <label className="label">
            Term end
            <input
              type="date"
              value={form.endDate}
              onChange={(event) => updateField('endDate', event.target.value)}
              required
            />
          </label>
          <label className="label">
            Teaching start
            <input
              type="date"
              value={form.teachingStartDate}
              onChange={(event) => updateField('teachingStartDate', event.target.value)}
              required
            />
          </label>
          <label className="label">
            Teaching end
            <input
              type="date"
              value={form.teachingEndDate}
              onChange={(event) => updateField('teachingEndDate', event.target.value)}
              required
            />
          </label>
          <label className="label">
            Advising deadline
            <input
              type="date"
              value={form.advisingDeadline}
              onChange={(event) => updateField('advisingDeadline', event.target.value)}
              required
            />
          </label>
          <label className="label">
            Whole-schedule-swap deadline
            <input
              type="date"
              value={form.wholeScheduleSwapDeadline}
              onChange={(event) => updateField('wholeScheduleSwapDeadline', event.target.value)}
              required
            />
          </label>
        </div>
        <div className="form-actions">
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? 'Creating…' : 'Create term'}
          </button>
        </div>
      </form>
    </article>
  );
}
