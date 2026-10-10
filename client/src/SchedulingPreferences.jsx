import React, { useEffect, useState } from 'react';

export const PREFERENCE_KINDS = [
  { value: 'preferred_day', label: 'Preferred day' },
  { value: 'avoided_day', label: 'Avoided day' },
  { value: 'day_off', label: 'Desired day off' },
  { value: 'preferred_time', label: 'Preferred time range' },
  { value: 'avoided_time', label: 'Avoided time range' },
  { value: 'preferred_group', label: 'Preferred group' }
];
const DAYS = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday'];
const TIME_KINDS = ['preferred_time', 'avoided_time'];

export const kindLabel = kind => PREFERENCE_KINDS.find(item => item.value === kind)?.label || kind;
export const valueLabel = value => (DAYS.includes(value) ? value[0].toUpperCase() + value.slice(1) : value.replace('-', ' – '));

function defaultValue(kind) {
  if (TIME_KINDS.includes(kind)) return '08:30-10:00';
  if (kind === 'preferred_group') return '';
  return 'saturday';
}

// Req 57: an Advising Student submits or updates ranked scheduling preferences before the advising deadline.
function SchedulingPreferences({ token, request }) {
  const [data, setData] = useState(null);
  const [rows, setRows] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function applyResult(result) {
    setData(result);
    setRows(result.preferences.map(({ kind, value }) => ({ kind, value })));
    setNote(result.note || '');
  }

  useEffect(() => {
    request('/scheduling-preferences/me', token)
      .then(applyResult)
      .catch(fetchError => setError(fetchError.message));
  }, [token, request]);

  function updateRow(index, changes) {
    setRows(current => current.map((row, i) => (i === index ? { ...row, ...changes } : row)));
  }

  function moveRow(index, step) {
    setRows(current => {
      const next = [...current];
      const [row] = next.splice(index, 1);
      next.splice(index + step, 0, row);
      return next;
    });
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const result = await request('/scheduling-preferences/me', token, {
        method: 'PUT',
        body: { preferences: rows.map((row, index) => ({ ...row, priority: index + 1 })), note }
      });
      applyResult(result);
      setMessage(result.message);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <section className="dashboard-section">
        <h2>Scheduling preferences</h2>
        {error ? <div className="notice error" role="alert">{error}</div> : <p className="empty-state">Loading preferences…</p>}
      </section>
    );
  }

  const locked = !data.canEdit;

  return (
    <section className="dashboard-section">
      <h2>Scheduling preferences</h2>
      <p className="section-hint">
        {data.term
          ? <>For {data.term.season} {data.term.academicYear} · Advising deadline {new Date(data.term.advisingDeadline).toLocaleString()}</>
          : 'No advising term is open yet.'}
        <br />
        Rank your preferences from most to least important. Preferences are not guaranteed and cannot override mandatory courses, prerequisites, offerings, capacity, clashes or credit-hour limits.
      </p>
      {locked && data.term && <div className="notice error" role="alert">The advising deadline has passed. Your preferences can no longer be changed.</div>}
      {message && <div className="notice success" role="status">{message}</div>}
      {error && <div className="notice error" role="alert">{error}</div>}

      <form onSubmit={save}>
        {rows.length > 0 && <p className="priority-label">Ranked by priority (1 = most important){!locked && ' · use ↑ ↓ to change the order'}</p>}
        {rows.length ? <ol className="preference-list">
          {rows.map((row, index) => {
            const isTime = TIME_KINDS.includes(row.kind);
            const [start, end] = isTime ? row.value.split('-') : [];
            return (
              <li className="preference-row" key={index}>
                <span className="priority-badge" title="Priority">{index + 1}</span>
                <select aria-label="Preference type" value={row.kind} disabled={locked}
                  onChange={e => updateRow(index, { kind: e.target.value, value: defaultValue(e.target.value) })}>
                  {PREFERENCE_KINDS.map(kind => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
                </select>
                {isTime ? <span className="time-range">
                  <input type="time" aria-label="From" value={start} disabled={locked} required onChange={e => updateRow(index, { value: `${e.target.value}-${end}` })} />
                  <span>to</span>
                  <input type="time" aria-label="To" value={end} disabled={locked} required onChange={e => updateRow(index, { value: `${start}-${e.target.value}` })} />
                </span> : row.kind === 'preferred_group' ? (
                  <input aria-label="Group" value={row.value} placeholder="e.g. T12" maxLength={20} disabled={locked} required onChange={e => updateRow(index, { value: e.target.value })} />
                ) : (
                  <select aria-label="Day" value={row.value} disabled={locked} onChange={e => updateRow(index, { value: e.target.value })}>
                    {DAYS.map(day => <option key={day} value={day}>{valueLabel(day)}</option>)}
                  </select>
                )}
                {!locked && <span className="row-actions">
                  <button type="button" className="icon-button" aria-label="Move up" disabled={index === 0} onClick={() => moveRow(index, -1)}>↑</button>
                  <button type="button" className="icon-button" aria-label="Move down" disabled={index === rows.length - 1} onClick={() => moveRow(index, 1)}>↓</button>
                  <button type="button" className="icon-button" aria-label="Remove" onClick={() => setRows(current => current.filter((_, i) => i !== index))}>✕</button>
                </span>}
              </li>
            );
          })}
        </ol> : <p className="empty-state">No preferences added yet.</p>}

        {!locked && <button type="button" className="text-button" onClick={() => setRows(current => [...current, { kind: 'preferred_day', value: 'saturday' }])}>+ Add preference</button>}

        <label className="field note-field">
          <span>Note (optional)</span>
          <textarea value={note} maxLength={1000} rows={3} disabled={locked} onChange={e => setNote(e.target.value)} placeholder="Anything your advisor should know" />
        </label>

        <p className="section-hint">{data.updatedAt ? `Last updated ${new Date(data.updatedAt).toLocaleString()}` : 'You have not submitted preferences yet.'}</p>
        {!locked && <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Saving…' : data.submitted ? 'Update preferences' : 'Submit preferences'}</button>}
      </form>
    </section>
  );
}

export default SchedulingPreferences;
