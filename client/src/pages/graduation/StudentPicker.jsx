import React, { useEffect, useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';
import { EmptyState, Skeleton } from '../pageKit.jsx';

const SEARCH_DELAY_MS = 300;

// Lets an Advisor choose an advising student to plan for (uses the req 50-52 student list).
export default function StudentPicker({ session, onPick }) {
  const [search, setSearch] = useState('');
  const [mine, setMine] = useState(true);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (mine) params.set('advisor', 'me');
      try {
        const result = await apiRequest(`/advisor/students?${params}`, { token: session.token });
        if (!cancelled) setStudents(result.students);
      } catch (loadError) {
        if (!cancelled) setError(loadError.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, search ? SEARCH_DELAY_MS : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [session.token, search, mine, reload]);

  return (
    <section className="kit-card" aria-labelledby="pick-student-title">
      <div className="kit-card-heading">
        <div>
          <p className="eyebrow">New graduation plan</p>
          <h2 id="pick-student-title">Choose an advising student</h2>
        </div>
        <p>Pick the student whose remaining courses you want to plan.</p>
      </div>
      <div className="kit-toolbar">
        <label className="kit-field" htmlFor="plan-student-search">
          Search
          <input id="plan-student-search" type="search" placeholder="Student ID, full name or GUC email" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label className="kit-field" htmlFor="plan-student-scope">
          Students
          <select id="plan-student-scope" value={mine ? 'me' : 'all'} onChange={(event) => setMine(event.target.value === 'me')}>
            <option value="me">My assigned students</option>
            <option value="all">All advising students</option>
          </select>
        </label>
      </div>
      {error && <div className="notice error" role="alert">{error} <button type="button" className="kit-link-button" onClick={() => setReload((value) => value + 1)}>Retry</button></div>}
      {loading && students.length === 0 && <Skeleton rows lines={4} label="Loading students" />}
      {!loading && !error && students.length === 0 && (
        <EmptyState title="No students found" action={mine ? <button type="button" className="secondary-button" onClick={() => setMine(false)}>Show all advising students</button> : null}>
          {search ? 'No advising student matches your search.' : 'You have no assigned advising students.'}
        </EmptyState>
      )}
      {students.length > 0 && (
        <div className="kit-table-wrap">
          <table className="kit-table">
            <thead><tr><th scope="col">Student</th><th scope="col">Student ID</th><th scope="col">Major</th><th scope="col">Assigned Advisor</th><th scope="col"><span className="visually-hidden">Action</span></th></tr></thead>
            <tbody>
              {students.map((student) => (
                <tr key={student.id} className="is-selectable" onClick={() => onPick(student)}>
                  <td><strong>{student.fullName}</strong><small>{student.email}</small></td>
                  <td className="is-nowrap">{student.studentId}</td>
                  <td>{student.major ?? '—'}</td>
                  <td>{student.assignedAdvisor?.fullName ?? 'Not assigned'}</td>
                  <td><div className="kit-row-actions"><button type="button" className="secondary-button" onClick={(event) => { event.stopPropagation(); onPick(student); }}>Plan</button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
