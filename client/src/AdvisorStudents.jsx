import React, { useEffect, useState } from 'react';
import StudentPreferencesView, { CreateAdvisingDraft } from './StudentPreferencesView.jsx';
import AcademicRecordPanel from './pages/academic/AcademicRecordPanel.jsx';
import AdvisingOverview from './pages/advisingOverview/AdvisingOverview.jsx';

const EMPTY_FILTERS = { advisor: '', major: '', advisingReason: '', workflowStatus: '', pendingRequestType: '' };

const formatLabel = value => (value ? String(value).replaceAll('_', ' ') : '—');
const formatDate = value => (value ? new Date(value).toLocaleString() : '—');

function AdvisorStudents({ token, request }) {
  const [options, setOptions] = useState(null);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    request('/advisor/students/filters', token)
      .then(setOptions)
      .catch(fetchError => setError(fetchError.message));
  }, [token, request]);

  // Reload the list whenever the search text or a filter changes (Req 50, 51, 52).
  useEffect(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });

    const timer = setTimeout(() => {
      setLoading(true);
      setError('');
      request(`/advisor/students?${params}`, token)
        .then(result => setStudents(result.students))
        .catch(fetchError => setError(fetchError.message))
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [search, filters, token, request]);

  async function openStudent(id) {
    setError('');
    try {
      const result = await request(`/advisor/students/${id}`, token);
      setSelected(result.student);
    } catch (fetchError) {
      setError(fetchError.message);
    }
  }

  function updateFilter(key, value) {
    setFilters(current => ({ ...current, [key]: value }));
  }

  function clearFilters() {
    setSearch('');
    setFilters(EMPTY_FILTERS);
  }

  // The logged-in advisor, so their own students can be marked in the list.
  const myId = options?.advisors.find(advisor => advisor.isMe)?.id;

  const hasFilters = search || Object.values(filters).some(Boolean);

  // Req 53: advising details of the selected student.
  if (selected) {
    return (
      <section className="dashboard-section">
        <button className="text-button back-button" onClick={() => setSelected(null)}>← Back to advising students</button>
        <h2>{selected.fullName}</h2>
        {error && <div className="notice error" role="alert">{error}</div>}
        <dl className="profile-grid">
          <dt>Student ID</dt><dd>{selected.studentId}</dd>
          <dt>GUC email</dt><dd>{selected.email}</dd>
          <dt>Major</dt><dd>{selected.major || '—'}</dd>
          <dt>Current semester</dt><dd>{selected.currentSemester ?? '—'}</dd>
          <dt>GPA</dt><dd>{selected.gpa ?? '—'}</dd>
          <dt>Completed hours</dt><dd>{selected.completedHours ?? '—'}</dd>
          <dt>Academic standing</dt><dd>{selected.academicStanding || '—'}</dd>
          <dt>Advising reason</dt><dd>{formatLabel(selected.advisingReason)}</dd>
          <dt>Assigned advisor</dt><dd>{selected.assignedAdvisor ? `${selected.assignedAdvisor.fullName} · ${selected.assignedAdvisor.email}` : 'Unassigned'}</dd>
          <dt>Workflow status</dt><dd>{formatLabel(selected.workflowStatus)}</dd>
          <dt>Blocking step</dt><dd>{formatLabel(selected.blockingStep)}</dd>
          <dt>Pending request</dt><dd>{formatLabel(selected.pendingRequestType)}</dd>
          <dt>Last update</dt><dd>{formatDate(selected.lastUpdatedAt)}</dd>
          <dt>Account status</dt><dd>{selected.isActive ? 'Active' : 'Inactive'}</dd>
        </dl>
        <h2 className="subsection-title">Advising overview</h2>
        <AdvisingOverview token={token} studentId={selected.id} />
        <h2 className="subsection-title">Scheduling preferences</h2>
        <StudentPreferencesView studentId={selected.id} token={token} request={request} />
        <CreateAdvisingDraft studentId={selected.id} token={token} request={request} />
        <h2 className="subsection-title">Academic history</h2>
        <AcademicRecordPanel token={token} studentId={selected.id} />
      </section>
    );
  }

  return (
    <section className="dashboard-section">
      <h2>Advising students <span className="count-pill">{students.length}</span></h2>
      <p className="section-hint">Search by student ID, full name or GUC email, and combine filters to narrow the list.</p>
      {error && <div className="notice error" role="alert">{error}</div>}

      <div className="student-toolbar">
        <input
          className="student-search"
          aria-label="Search advising students"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search e.g. 64-12345, name or email"
        />
        <div className="student-filters">
          <select aria-label="Advisor" value={filters.advisor} onChange={e => updateFilter('advisor', e.target.value)}>
            <option value="">All advisors</option>
            <option value="me">My assigned students</option>
            <option value="unassigned">Unassigned</option>
            {options?.advisors.filter(advisor => !advisor.isMe).map(advisor => (
              <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>
            ))}
          </select>
          <select aria-label="Major" value={filters.major} onChange={e => updateFilter('major', e.target.value)}>
            <option value="">All majors</option>
            {options?.majors.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
          <select aria-label="Advising reason" value={filters.advisingReason} onChange={e => updateFilter('advisingReason', e.target.value)}>
            <option value="">All advising reasons</option>
            {options?.advisingReasons.map(value => <option key={value} value={value}>{formatLabel(value)}</option>)}
          </select>
          <select aria-label="Schedule status" value={filters.workflowStatus} onChange={e => updateFilter('workflowStatus', e.target.value)}>
            <option value="">All schedule statuses</option>
            {options?.workflowStatuses.map(value => <option key={value} value={value}>{formatLabel(value)}</option>)}
          </select>
          <select aria-label="Pending request type" value={filters.pendingRequestType} onChange={e => updateFilter('pendingRequestType', e.target.value)}>
            <option value="">All pending requests</option>
            {options?.pendingRequestTypes.map(value => <option key={value} value={value}>{formatLabel(value)}</option>)}
          </select>
          <button className="text-button" onClick={clearFilters} disabled={!hasFilters}>Clear filters</button>
        </div>
      </div>

      {loading ? <p className="empty-state">Loading students…</p> : students.length ? (
        <div className="table-wrap">
          <table className="student-table">
            <thead>
              <tr>
                <th>Student ID</th><th>Name</th><th>Advisor</th><th>Workflow status</th><th>Blocking step</th><th>Last update</th>
              </tr>
            </thead>
            <tbody>
              {students.map(student => (
                <tr key={student.id} onClick={() => openStudent(student.id)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && openStudent(student.id)}>
                  <td>{student.studentId}</td>
                  <td><strong>{student.fullName}</strong><small>{student.email}</small></td>
                  <td>
                    {student.assignedAdvisor?.fullName || 'Unassigned'}
                    {student.assignedAdvisor && student.assignedAdvisor.id === myId && <span className="count-pill">You</span>}
                  </td>
                  <td>{formatLabel(student.workflowStatus)}</td>
                  <td>{formatLabel(student.blockingStep)}</td>
                  <td>{formatDate(student.lastUpdatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="empty-state">No advising students match your search.</p>}
    </section>
  );
}

export default AdvisorStudents;
