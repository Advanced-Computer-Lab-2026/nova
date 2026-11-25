import React, { useEffect, useRef, useState } from 'react';
import { getStudentFilterOptions, getStudents } from '../../api/students.js';
import StudentDetails from './StudentDetails.jsx';
import StudentFilters, { EMPTY_FILTERS } from './StudentFilters.jsx';
import { EMPTY, formatDate, initials, standingTone, statusClass } from './studentFormat.js';
import { EmptyState, Skeleton } from '../pageKit.jsx';
import './students.css';

function SearchIcon() {
  return (
    <svg className="directory-search-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.6-3.6" />
    </svg>
  );
}

// Search runs this long after the user stops typing, instead of on every key press.
const SEARCH_DELAY_MS = 300;

// Req 6: Coordinators and Administrators view every GUC student and their current
// scheduling workflow status.
// Req 7: they search by student ID, full name or GUC email.
// Req 8: they filter the list; search and filters work together.
// Req 9: they select a student from the results to open the student's details.
function StudentDirectory({ session, accountStatusVersion = 0 }) {
  const { token } = session;
  const cardRef = useRef(null);
  // The id of the student whose details are open, or null while the list is shown.
  // This component stays on screen either way, so the search and filters are kept.
  const [selectedStudentId, setSelectedStudentId] = useState(null);
  const [students, setStudents] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [filterOptions, setFilterOptions] = useState(null);
  const [filterOptionsError, setFilterOptionsError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getStudentFilterOptions(token)
      .then((result) => { if (!cancelled) setFilterOptions(result); })
      .catch((fetchError) => { if (!cancelled) setFilterOptionsError(fetchError.message); });
    return () => { cancelled = true; };
  }, [token]);

  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(search.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    // "cancelled" stops an older, slower response from replacing a newer one.
    let cancelled = false;
    setLoading(true);
    setError('');
    getStudents(token, { search: appliedSearch, ...filters })
      .then((result) => { if (!cancelled) setStudents(result.students); })
      .catch((fetchError) => {
        if (!cancelled) {
          setStudents([]);
          setError(fetchError.message);
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, appliedSearch, filters, accountStatusVersion]);

  function changeFilter(name, value) {
    setFilters((current) => ({ ...current, [name]: value }));
  }

  // "Clear filters" also clears the search, so one click brings back the full list.
  function clearAll() {
    setSearch('');
    setAppliedSearch('');
    setFilters(EMPTY_FILTERS);
  }

  // Switching between the list and the details keeps the top of the card in view.
  function showStudent(id) {
    setSelectedStudentId(id);
    cardRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  const isFiltering = search.trim() !== '' || Object.values(filters).some((value) => value !== '');

  if (selectedStudentId) {
    return (
      <section className="auth-card directory-card" ref={cardRef}>
        <div className="directory-heading">
          <h2>Student details</h2>
        </div>
        <StudentDetails
          token={token}
          studentId={selectedStudentId}
          onBack={() => showStudent(null)}
          // Req 54: Coordinators (not Administrators) may view an advising student's academic history.
          canViewAcademicHistory={session.user.role === 'coordinator'}
        />
      </section>
    );
  }

  return (
    <section className="auth-card directory-card" ref={cardRef}>
      <div className="directory-heading">
        <h2>GUC students</h2>
        {!loading && !error && <span className="count-pill">{students.length} {isFiltering ? 'found' : 'students'}</span>}
      </div>
      <p className="section-hint">
        Normal and advising students with their current scheduling workflow status.
        The status is calculated from completed workflow actions. Select a student to open their details.
      </p>

      <div className="directory-toolbar">
        <SearchIcon />
        <input
          type="search"
          className="directory-search"
          aria-label="Search students by student ID, full name or GUC email"
          placeholder="Search by student ID, full name or GUC email"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {filterOptions && (
        <StudentFilters
          options={filterOptions}
          values={filters}
          onChange={changeFilter}
          onClear={clearAll}
          canClear={isFiltering}
        />
      )}
      {filterOptionsError && (
        <div className="notice error directory-notice" role="alert">
          The filters could not be loaded: {filterOptionsError}
        </div>
      )}

      {loading && students.length === 0 && (
        <div className="directory-loading">
          <Skeleton rows lines={6} label="Loading students…" />
          <p className="empty-state">Loading students…</p>
        </div>
      )}
      {error && <div className="notice error directory-notice" role="alert">{error}</div>}
      {!loading && !error && students.length === 0 && (
        isFiltering ? (
          <EmptyState
            title="No students match your search or filters."
            action={<button type="button" className="secondary-button" onClick={clearAll}>Clear filters</button>}
          />
        ) : <EmptyState title="No students found." />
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
                <th scope="col" className="directory-number">Semester</th>
                <th scope="col">Assigned Advisor</th>
                <th scope="col">Workflow status</th>
                <th scope="col">Blocking step</th>
                <th scope="col">Last update</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student) => (
                <tr
                  key={student.id}
                  className={student.isActive ? 'is-selectable' : 'is-selectable is-inactive'}
                  onClick={() => showStudent(student.id)}
                >
                  <td className="directory-name">
                    <div className="directory-name-cell">
                      {/* The ring colour shows the academic standing; the label says it in words. */}
                      <span
                        className={`student-avatar is-${standingTone(student.academicStanding)}`}
                        role="img"
                        aria-label={`Academic standing: ${student.academicStanding ?? 'not recorded'}`}
                        title={student.academicStanding ?? 'Academic standing not recorded'}
                      >
                        {initials(student.fullName)}
                      </span>
                      <span className="directory-name-text">
                        {/* A real button, so the row can also be opened with the keyboard. */}
                        <button
                          type="button"
                          className="directory-name-button"
                          onClick={(event) => { event.stopPropagation(); showStudent(student.id); }}
                        >
                          {student.fullName}
                        </button>
                        {!student.isActive && <span className="inactive-tag">Inactive</span>}
                      </span>
                    </div>
                  </td>
                  <td>{student.email}</td>
                  <td className="directory-nowrap">{student.studentId ?? EMPTY}</td>
                  <td className="directory-nowrap">{student.studentType}</td>
                  <td>{student.major ?? EMPTY}</td>
                  <td className="directory-number">{student.currentSemester ?? EMPTY}</td>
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
