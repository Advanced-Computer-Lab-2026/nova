import React, { useEffect, useState } from 'react';
import { kindLabel, valueLabel } from './SchedulingPreferences.jsx';

// Req 58: an Advisor or Coordinator views a student's latest submitted preferences while preparing the draft schedule.
function StudentPreferencesView({ studentId, token, request, showStudent = false }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    setError('');
    request(`/scheduling-preferences/students/${encodeURIComponent(studentId)}`, token)
      .then(setData)
      .catch(fetchError => setError(fetchError.message));
  }, [studentId, token, request]);

  if (error) return <div className="notice error" role="alert">{error}</div>;
  if (!data) return <p className="empty-state">Loading preferences…</p>;

  return (
    <div className="preferences-view">
      {showStudent && <p><strong>{data.student.fullName}</strong> · {data.student.studentId} · {data.student.email}</p>}
      {data.submitted ? <>
        <p className="section-hint">
          {data.term && <>For {data.term.season} {data.term.academicYear} · </>}
          Last updated {new Date(data.updatedAt).toLocaleString()}
        </p>
        {data.preferences.length > 0 && <p className="priority-label">Ranked by priority (1 = most important)</p>}
        {data.preferences.length ? <ol className="preference-list">
          {data.preferences.map(item => (
            <li className="preference-row read-only" key={`${item.kind}-${item.value}`}>
              <span className="priority-badge" title="Priority">{item.priority}</span>
              <strong>{kindLabel(item.kind)}</strong>
              <span>{valueLabel(item.value)}</span>
            </li>
          ))}
        </ol> : <p className="empty-state">The student submitted a note but no ranked preferences.</p>}
        {data.note && <p className="preference-note"><strong>Note:</strong> {data.note}</p>}
      </> : <p className="empty-state">This student has not submitted scheduling preferences. A schedule can still be created.</p>}
      <p className="section-hint">Satisfy preferences only when feasible. All academic and scheduling rules still apply.</p>
    </div>
  );
}

// Coordinators have no student list, so they look a student up by GUC student ID.
export function CoordinatorPreferenceLookup({ token, request }) {
  const [input, setInput] = useState('');
  const [studentId, setStudentId] = useState('');

  return (
    <section className="dashboard-section">
      <h2>Student scheduling preferences</h2>
      <p className="section-hint">Enter an advising student’s ID (XX-XXXX) to view their latest submitted preferences.</p>
      <form className="lookup-form" onSubmit={e => { e.preventDefault(); setStudentId(input.trim()); }}>
        <input aria-label="Student ID" value={input} onChange={e => setInput(e.target.value)} placeholder="e.g. 61-1001" required />
        <button className="primary-button" type="submit">View preferences</button>
      </form>
      {studentId && <div className="candidate-results"><StudentPreferencesView studentId={studentId} token={token} request={request} showStudent /></div>}
    </section>
  );
}

export default StudentPreferencesView;
