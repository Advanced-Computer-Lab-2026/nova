import React from 'react';
import { updateAcademicTerm } from '../../api/academicTerms.js';
import TermForm from './terms/TermForm.jsx';
import { termLabel, termToForm } from './terms/termRules.js';

// Req 17: the Administrator updates an academic term and its registration and advising-season
// dates. The form opens with the term's current values; only the fields that changed are sent.
export default function AcademicTermUpdate({ session, term, onUpdated, onCancel }) {
  const initial = termToForm(term);

  async function save(form) {
    const changes = Object.fromEntries(Object.entries(form).filter(([name, value]) => value !== initial[name]));
    if (Object.keys(changes).length === 0) {
      throw new Error('Nothing changed yet.');
    }
    const result = await updateAcademicTerm(session.token, term._id, changes);
    onUpdated(result.data);
  }

  return (
    <section className="kit-card" aria-labelledby="update-term-title">
      <div className="kit-card-heading">
        <div>
          <p className="eyebrow">Edit term</p>
          <h2 id="update-term-title">Update {termLabel(term)}</h2>
        </div>
        <p>Change any field and save. The dates are checked again against the term start and end.</p>
      </div>
      <TermForm key={term._id} idPrefix="update-term" initial={initial} submitLabel="Save changes" busyLabel="Saving…" onSubmit={save} onCancel={onCancel} />
    </section>
  );
}
