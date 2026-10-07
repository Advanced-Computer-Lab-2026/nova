import React, { useEffect, useState } from 'react';
import { getStudents } from '../../api/students.js';
import './students.css';

const EMPTY = '—';
// Search runs this long after the user stops typing, instead of on every key press.
const SEARCH_DELAY_MS = 300;
const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : EMPTY;
}

// e.g. "Ready for Student Review" -> "is-ready-for-student-review", used to colour the pill.
function statusClass(status) {
  return `directory-status is-${status.toLowerCase().replace(/\s+/g, '-')}`;
}

// Req 6: Coordinators and Administrators view every GUC student and their current
// scheduling workflow status.
// Req 7: they search by student ID, full name or GUC email.
function StudentDirectory({ session }) {
  const { token } = session;
  const [students, setStudents] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(search.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    // "cancelled" stops an older, slower response from replacing a newer one.
    let cancelled = false;
    setLoading(true);
    setError('');
    getStudents(token, { search: appliedSearch })
      .then((result) => { if (!cancelled) setStudents(result.students); })
      .catch((fetchError) => {
        if (!cancelled) {
          setStudents([]);
          setError(fetchError.message);
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, appliedSearch]);

  function clearSearch() {
    setSearch('');
    setAppliedSearch('');
  }

  const isSearching = appliedSearch !== '';

  return (
    <section className="auth-card directory-card">
      <div className="directory-heading">
        <h2>GUC students</h2>
        {!loading && !error && <span className="count-pill">{students.length} {isSearching ? 'found' : 'students'}</span>}
      </div>
      <p className="section-hint">
        Normal and advising students with their current scheduling workflow status.
        The status is calculated from completed workflow actions.
      </p>

      <div className="directory-toolbar">
        <input
          type="search"
          className="directory-search"
          aria-label="Search students by student ID, full name or GUC email"
          placeholder="Search by student ID, full name or GUC email"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {loading && students.length === 0 && <p className="empty-state">Loading students…</p>}
      {error && <div className="notice error directory-notice" role="alert">{error}</div>}
      {!loading && !error && students.length === 0 && (
        isSearching ? (
          <div className="directory-empty">
            <p className="empty-state">No students match your search or filters.</p>
            <button type="button" className="text-button" onClick={clearSearch}>Clear search</button>
          </div>
        ) : <p className="empty-state">No students found.</p>
      )}

      {students.length > 0 && (
        <div className="directory-table-wrap">
          <table className="directory-table">
            <thead>
              <tr>
                <th scope="col">Full name</th>
                <th scope="col">GUC email</th>
                <th scope="col">Student ID</th>
                <th scope="col">Student type</th>
                <th scope="col">Major</th>
                <th scope="col">Semester</th>
                <th scope="col">Assigned Advisor</th>
                <th scope="col">Workflow status</th>
                <th scope="col">Blocking step</th>
                <th scope="col">Last update</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student) => (
                <tr key={student.id} className={student.isActive ? undefined : 'is-inactive'}>
                  <td className="directory-name">
                    {student.fullName}
                    {!student.isActive && <span className="inactive-tag">Inactive</span>}
                  </td>
                  <td>{student.email}</td>
                  <td className="directory-nowrap">{student.studentId ?? EMPTY}</td>
                  <td className="directory-nowrap">{student.studentType}</td>
                  <td>{student.major ?? EMPTY}</td>
                  <td>{student.currentSemester ?? EMPTY}</td>
                  <td>
                    {student.assignedAdvisor ? (
                      <>
                        {student.assignedAdvisor.fullName}
                        <small>{student.assignedAdvisor.email}</small>
                      </>
                    ) : EMPTY}
                  </td>
                  <td>
                    {student.workflowStatus
                      ? <span className={statusClass(student.workflowStatus)}>{student.workflowStatus}</span>
                      : EMPTY}
                  </td>
                  <td className="directory-blocking">{student.blockingStep ?? EMPTY}</td>
                  <td className="directory-nowrap">{formatDate(student.lastUpdatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default StudentDirectory;
