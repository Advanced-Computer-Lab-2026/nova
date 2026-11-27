import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { BusyButton, EmptyState, formatDateTime, Skeleton } from './pages/pageKit.jsx';
import './pages/pageKit.css';
import './pages/schedule/draftWorkflow.css';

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

// A row of buttons that works like a select: one option pressed at a time.
function Segmented({ label, options, value, onChange, locked }) {
  return (
    <fieldset className="pref-segmented" disabled={locked}>
      <legend className="visually-hidden">{label}</legend>
      {options.map(option => (
        <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>
      ))}
    </fieldset>
  );
}

// Req 57: an Advising Student submits or updates ranked scheduling preferences before the advising deadline.
function SchedulingPreferences({ token, request }) {
  const [data, setData] = useState(null);
  const [rows, setRows] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  function applyResult(result) {
    setData(result);
    setRows(result.preferences.map(({ kind, value }) => ({ kind, value })));
    setNote(result.note || '');
  }

  useEffect(() => {
    request('/scheduling-preferences/me', token)
      .then(applyResult)
      .catch(fetchError => setError(fetchError.message));
  }, [token, request, reload]);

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
      toast.success('Preferences saved');
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <div className="kit-page">
        <header className="kit-header"><div><h1>Scheduling preferences</h1></div></header>
        {error ? (
          <div className="notice error ah-error" role="alert">
            <span>{error}</span>
            <button type="button" className="secondary-button" onClick={() => { setError(''); setReload(value => value + 1); }}>Try again</button>
          </div>
        ) : <Skeleton lines={4} label="Loading preferences" />}
      </div>
    );
  }

  const locked = !data.canEdit;

  return (
    <div className="kit-page">
      <header className="kit-header">
        <div>
          <h1>Scheduling preferences</h1>
          <p className="kit-hint">
            {data.term
              ? <>For {data.term.season} {data.term.academicYear} · Advising deadline {formatDateTime(data.term.advisingDeadline)}</>
              : 'No advising term is open yet.'}
          </p>
        </div>
      </header>
      {locked && data.term && <div className="notice sh-warning" role="alert">The advising deadline has passed. Your preferences can no longer be changed.</div>}
      <form className="kit-card" onSubmit={save} aria-labelledby="pref-title">
        <div className="kit-card-heading">
          <div className="sh-heading"><h2 id="pref-title">Your preferences</h2><span className="sh-count" aria-label={`${rows.length} preferences`}>{rows.length}</span></div>
          <p className="pref-rules">Rank your preferences from most to least important. Preferences are not guaranteed and cannot override mandatory courses, prerequisites, offerings, capacity, clashes or credit-hour limits.</p>
        </div>
        {rows.length > 0 && <p className="pref-label">Ranked by priority (1 = most important){!locked && ' · use ↑ ↓ to change the order'}</p>}
        {rows.length ? <ol className="pref-list">
          {rows.map((row, index) => {
            const isTime = TIME_KINDS.includes(row.kind);
            const [start, end] = isTime ? row.value.split('-') : [];
            return (
              <li className="pref-row" key={index}>
                <span className="pref-rank" title="Priority" aria-label={`Priority ${index + 1}`}>{index + 1}</span>
                <div className="pref-fields">
                  <div>
                    <p className="pref-label">Preference type</p>
                    <Segmented label="Preference type" options={PREFERENCE_KINDS} value={row.kind} locked={locked}
                      onChange={kind => updateRow(index, { kind, value: defaultValue(kind) })} />
                  </div>
                  <div>
                    <p className="pref-label">{isTime ? 'Time range' : row.kind === 'preferred_group' ? 'Group' : 'Day'}</p>
                    {isTime ? <span className="pref-time">
                      <input type="time" aria-label="From" value={start} disabled={locked} required onChange={e => updateRow(index, { value: `${e.target.value}-${end}` })} />
                      <span>to</span>
                      <input type="time" aria-label="To" value={end} disabled={locked} required onChange={e => updateRow(index, { value: `${start}-${e.target.value}` })} />
                    </span> : row.kind === 'preferred_group' ? (
                      <span className="pref-group"><input aria-label="Group" value={row.value} placeholder="e.g. T12" maxLength={20} disabled={locked} required onChange={e => updateRow(index, { value: e.target.value })} /></span>
                    ) : (
                      <Segmented label="Day" options={DAYS.map(day => ({ value: day, label: valueLabel(day) }))} value={row.value} locked={locked}
                        onChange={day => updateRow(index, { value: day })} />
                    )}
                  </div>
                </div>
                {!locked && <span className="pref-moves">
                  <button type="button" className="secondary-button" aria-label="Move up" disabled={index === 0} onClick={() => moveRow(index, -1)}>↑</button>
                  <button type="button" className="secondary-button" aria-label="Move down" disabled={index === rows.length - 1} onClick={() => moveRow(index, 1)}>↓</button>
                  <button type="button" className="danger-button" aria-label="Remove" onClick={() => setRows(current => current.filter((_, i) => i !== index))}>✕</button>
                </span>}
              </li>
            );
          })}
        </ol> : <EmptyState title="No preferences added yet">{locked ? 'The advising deadline has passed.' : 'Add your first preference, for example a day off or a preferred time range.'}</EmptyState>}

        {!locked && <button type="button" className="secondary-button pref-add" onClick={() => setRows(current => [...current, { kind: 'preferred_day', value: 'saturday' }])}>+ Add preference</button>}

        <label className="kit-field pref-note">
          <span>Note (optional)</span>
          <textarea value={note} maxLength={1000} rows={3} disabled={locked} onChange={e => setNote(e.target.value)} placeholder="Anything your advisor should know" />
        </label>

        {/* Save errors appear next to the button the student just pressed, not at the top of a long page. */}
        {error && <div className="notice error pref-error" role="alert">{error}</div>}
        <div className="pref-footer">
          <p className={message ? 'kit-save-state is-saved' : 'kit-save-state'} role="status">
            {message || (data.updatedAt ? `Last updated ${formatDateTime(data.updatedAt)}` : 'You have not submitted preferences yet.')}
          </p>
          {!locked && <BusyButton type="submit" busy={busy} busyLabel="Saving…">{data.submitted ? 'Update preferences' : 'Submit preferences'}</BusyButton>}
        </div>
      </form>
    </div>
  );
}

export default SchedulingPreferences;
