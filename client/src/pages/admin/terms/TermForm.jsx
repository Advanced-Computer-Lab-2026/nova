import React, { useState } from 'react';
import { BusyButton, FieldError } from '../../pageKit.jsx';
import { DATE_FIELDS, SEASONS, validateTermForm } from './termRules.js';

// The academic-term form used by create (req 16) and update (req 17).
// Values stay in the form when saving fails, and errors are shown next to their field.
export default function TermForm({ initial, submitLabel, busyLabel, onSubmit, onCancel, idPrefix }) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);

  function change(name, value) {
    const next = { ...form, [name]: value };
    setForm(next);
    // After the first save attempt, re-check as the user corrects the fields.
    if (attempted) setErrors(validateTermForm(next));
  }

  async function submit(event) {
    event.preventDefault();
    setAttempted(true);
    setServerError('');
    const found = validateTermForm(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      await onSubmit({ ...form, academicYear: form.academicYear.trim() });
    } catch (error) {
      setServerError(error.message);
    } finally {
      setBusy(false);
    }
  }

  const fieldProps = (name) => ({
    id: `${idPrefix}-${name}`,
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${idPrefix}-${name}-error` : undefined
  });

  return (
    <form onSubmit={submit} noValidate>
      {serverError && (
        <div className="notice error" role="alert">
          <strong>Not saved.</strong> {serverError} Your entries are kept — correct them and try again.
        </div>
      )}
      <fieldset className="kit-fieldset">
        <legend>Term</legend>
        <div className="kit-form-grid">
          <label className={`kit-field ${errors.academicYear ? 'has-error' : ''}`} htmlFor={`${idPrefix}-academicYear`}>
            Academic year
            <input {...fieldProps('academicYear')} value={form.academicYear} placeholder="2026/2027" autoComplete="off" onChange={(e) => change('academicYear', e.target.value)} />
            <FieldError id={`${idPrefix}-academicYear-error`} message={errors.academicYear} />
          </label>
          <label className={`kit-field ${errors.season ? 'has-error' : ''}`} htmlFor={`${idPrefix}-season`}>
            Season
            <select {...fieldProps('season')} value={form.season} onChange={(e) => change('season', e.target.value)}>
              {SEASONS.map((season) => <option key={season} value={season}>{season.charAt(0).toUpperCase() + season.slice(1)}</option>)}
            </select>
            <FieldError id={`${idPrefix}-season-error`} message={errors.season} />
          </label>
        </div>
      </fieldset>

      <fieldset className="kit-fieldset" style={{ marginTop: 20 }}>
        <legend>Registration and advising-season dates</legend>
        <div className="kit-form-grid">
          {DATE_FIELDS.map(({ name, label, hint }) => (
            <label key={name} className={`kit-field ${errors[name] ? 'has-error' : ''}`} htmlFor={`${idPrefix}-${name}`}>
              {label}
              <input type="date" {...fieldProps(name)} value={form[name]} onChange={(e) => change(name, e.target.value)} />
              {errors[name] ? <FieldError id={`${idPrefix}-${name}-error`} message={errors[name]} /> : hint && <small>{hint}</small>}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="kit-actions">
        <BusyButton type="submit" busy={busy} busyLabel={busyLabel}>{submitLabel}</BusyButton>
        {onCancel && <button type="button" className="secondary-button" onClick={onCancel} disabled={busy}>Cancel</button>}
      </div>
    </form>
  );
}
