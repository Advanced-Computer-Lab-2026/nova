import React from 'react';
import { createAcademicTerm } from '../../api/academicTerms.js';
import TermForm from './terms/TermForm.jsx';
import { EMPTY_TERM } from './terms/termRules.js';

// Req 16: the Administrator creates an academic term and defines its registration and
// advising-season dates (term start/end, teaching start/end, advising deadline and the
// normal-student whole-schedule-swap deadline).
export default function AcademicTermForm({ session, onCreated, onCancel }) {
  async function create(form) {
    const result = await createAcademicTerm(session.token, form);
    onCreated(result.data);
  }

  return (
    <section className="kit-card" aria-labelledby="create-term-title">
      <div className="kit-card-heading">
        <div>
          <p className="eyebrow">New term</p>
          <h2 id="create-term-title">Create academic term</h2>
        </div>
        <p>All dates are required. Teaching dates and both deadlines must fall inside the term.</p>
      </div>
      <TermForm idPrefix="create-term" initial={EMPTY_TERM} submitLabel="Create term" busyLabel="Creating…" onSubmit={create} onCancel={onCancel} />
    </section>
  );
}
