import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { apiRequest } from './api.js';
import './styles.css';

const roleOptions = [
  { value: 'coordinator', label: 'Coordinator' },
  { value: 'normalStudent', label: 'Normal Student' }
];

function App() {
  const [role, setRole] = useState('coordinator');
  const [userId, setUserId] = useState('');
  const [status, setStatus] = useState({ ok: false, message: 'Checking backend...' });
  const [templateId, setTemplateId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [term, setTerm] = useState('');
  const [major, setMajor] = useState('');
  const [semester, setSemester] = useState('1');
  const [groupNumber, setGroupNumber] = useState('');
  const [courses, setCourses] = useState(`[
  {
    "offering": "COURSE_OFFERING_ID",
    "selectedSlots": ["SLOT_ID"]
  }
]`);
  const [response, setResponse] = useState(null);
  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState([]);

  useEffect(() => {
    axios.get('http://localhost:5001/api/health')
      .then((response) => setStatus({
        ok: true,
        message: `${response.data.status}: ${response.data.message}`
      }))
      .catch(() => setStatus({ ok: false, message: 'Backend unavailable on port 5001.' }));
  }, []);

  const roleLabel = useMemo(
    () => roleOptions.find((option) => option.value === role)?.label || 'Role',
    [role]
  );

  function getUserIdError() {
    return !userId.trim() ? 'Enter a valid user ID for local development authentication.' : '';
  }

  function clearResponse() {
    setResponse(null);
  }

  function parseCourses(value) {
    try {
      const parsed = JSON.parse(value);
      if (!Array.isArray(parsed)) throw new Error('Courses must be a JSON array.');
      return parsed;
    } catch (error) {
      throw new Error('Enter valid courses JSON.');
    }
  }

  async function createTemplate(event) {
    event.preventDefault();
    clearResponse();
    setLoading(true);

    try {
      const error = getUserIdError();
      if (error) throw new Error(error);

      const payload = {
        term,
        major,
        semester: Number(semester),
        groupNumber,
        courses: parseCourses(courses)
      };

      const result = await apiRequest('/coordinator/schedule-templates', {
        method: 'POST',
        body: JSON.stringify(payload)
      }, userId, roleLabel);

      setResponse({ type: 'success', message: JSON.stringify(result, null, 2) });
      setTemplateId(result.template?._id || '');
    } catch (error) {
      setResponse({ type: 'error', message: error.message });
    } finally {
      setLoading(false);
    }
  }

  async function updateTemplate(event) {
    event.preventDefault();
    clearResponse();
    setLoading(true);

    try {
      const error = getUserIdError();
      if (error) throw new Error(error);
      if (!templateId.trim()) throw new Error('Enter a template ID.');

      const payload = {};
      if (term) payload.term = term;
      if (major) payload.major = major;
      if (semester) payload.semester = Number(semester);
      if (groupNumber) payload.groupNumber = groupNumber;
      if (courses) payload.courses = parseCourses(courses);

      const result = await apiRequest(`/coordinator/schedule-templates/${templateId}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      }, userId, roleLabel);

      setResponse({ type: 'success', message: JSON.stringify(result, null, 2) });
    } catch (error) {
      setResponse({ type: 'error', message: error.message });
    } finally {
      setLoading(false);
    }
  }

  async function assignStudent(event) {
    event.preventDefault();
    clearResponse();
    setLoading(true);

    try {
      const error = getUserIdError();
      if (error) throw new Error(error);
      if (!templateId.trim()) throw new Error('Enter a template ID.');
      if (!studentId.trim()) throw new Error('Enter a student ID.');

      const result = await apiRequest(`/coordinator/students/${studentId}/schedule`, {
        method: 'PUT',
        body: JSON.stringify({ templateId })
      }, userId, roleLabel);

      setResponse({ type: 'success', message: JSON.stringify(result, null, 2) });
    } catch (error) {
      setResponse({ type: 'error', message: error.message });
    } finally {
      setLoading(false);
    }
  }

  async function loadEligibleGroups() {
    clearResponse();
    setLoading(true);

    try {
      const error = getUserIdError();
      if (error) throw new Error(error);

      const result = await apiRequest('/student/schedule/eligible-groups', {
        method: 'GET'
      }, userId, roleLabel);

      setGroups(result.groups || []);
      setResponse({
        type: 'success',
        message: JSON.stringify({ swapDeadline: result.swapDeadline, groups: result.groups }, null, 2)
      });
    } catch (error) {
      setGroups([]);
      setResponse({ type: 'error', message: error.message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <h1>Nova Scheduling – Requirements 28, 29, 30 & 34</h1>
        <select className="role-switcher" value={role} onChange={(event) => setRole(event.target.value)}>
          {roleOptions.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </header>

      <main className="container">
        <section className="hero">
          <div className="card">
            <h2>Local development login</h2>
            <p>Use a coordinator or normal student MongoDB user ID. The backend loads the full user from x-dev-user-id.</p>
            <div className="identity-grid">
              <label className="label">
                Selected role
                <select value={role} onChange={(event) => setRole(event.target.value)}>
                  {roleOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
              <label className="label">
                User ID
                <input
                  value={userId}
                  onChange={(event) => setUserId(event.target.value)}
                  placeholder="Enter MongoDB user ID"
                />
              </label>
            </div>
            <p className={`status ${status.ok ? 'good' : 'bad'}`}>{status.message}</p>
          </div>

          <div className="card">
            <h2>Requirement scope</h2>
            <p><strong>28:</strong> Create a standard schedule template.</p>
            <p><strong>29:</strong> Update a template after all assignments are removed.</p>
            <p><strong>30:</strong> Assign or reassign a normal student to a template.</p>
            <p><strong>34:</strong> Show groups whose courses exactly match the student&apos;s schedule.</p>
          </div>
        </section>

        <section className="panel-grid">
          <article className="card">
            <h2>28. Create standard template</h2>
            <form onSubmit={createTemplate}>
              <div className="form-grid">
                <label className="label">
                  Academic term ID
                  <input value={term} onChange={(event) => setTerm(event.target.value)} required />
                </label>
                <label className="label">
                  Major
                  <input value={major} onChange={(event) => setMajor(event.target.value)} required />
                </label>
                <label className="label">
                  Semester
                  <input type="number" min="1" value={semester} onChange={(event) => setSemester(event.target.value)} required />
                </label>
                <label className="label">
                  Group number
                  <input value={groupNumber} onChange={(event) => setGroupNumber(event.target.value)} required />
                </label>
              </div>
              <label className="label" style={{ marginTop: '1rem' }}>
                Courses JSON
                <textarea value={courses} onChange={(event) => setCourses(event.target.value)} required />
              </label>
              <div className="form-actions">
                <button className="primary-button" disabled={loading} type="submit">Create template</button>
              </div>
            </form>
          </article>

          <article className="card">
            <h2>29. Update template</h2>
            <form onSubmit={updateTemplate}>
              <div className="form-grid">
                <label className="label">
                  Template ID
                  <input value={templateId} onChange={(event) => setTemplateId(event.target.value)} required />
                </label>
                <label className="label">
                  New major
                  <input value={major} onChange={(event) => setMajor(event.target.value)} placeholder="Optional" />
                </label>
                <label className="label">
                  New semester
                  <input type="number" min="1" value={semester} onChange={(event) => setSemester(event.target.value)} placeholder="Optional" />
                </label>
                <label className="label">
                  New group number
                  <input value={groupNumber} onChange={(event) => setGroupNumber(event.target.value)} placeholder="Optional" />
                </label>
              </div>
              <label className="label" style={{ marginTop: '1rem' }}>
                Updated courses JSON
                <textarea value={courses} onChange={(event) => setCourses(event.target.value)} placeholder="Optional" />
              </label>
              <div className="form-actions">
                <button className="primary-button" disabled={loading} type="submit">Update template</button>
              </div>
            </form>
          </article>

          <article className="card">
            <h2>30. Assign student to template</h2>
            <form onSubmit={assignStudent}>
              <div className="form-grid">
                <label className="label">
                  Template ID
                  <input value={templateId} onChange={(event) => setTemplateId(event.target.value)} required />
                </label>
                <label className="label">
                  Student ID
                  <input value={studentId} onChange={(event) => setStudentId(event.target.value)} required />
                </label>
              </div>
              <p className="note">The backend expects the student&apos;s student ID, not the MongoDB user ID.</p>
              <div className="form-actions">
                <button className="primary-button" disabled={loading} type="submit">Assign student</button>
              </div>
            </form>
          </article>

          <article className="card">
            <h2>34. Eligible groups</h2>
            <p className="note">The authenticated normal student must already have a assigned schedule.</p>
            <div className="form-actions">
              <button className="primary-button" disabled={loading} type="button" onClick={loadEligibleGroups}>Load eligible groups</button>
            </div>
            <div className="group-list">
              {groups.length === 0 ? (
                <p className="empty-state">No groups loaded yet.</p>
              ) : (
                groups.map((group) => (
                  <article className="group-card" key={group.templateId}>
                    <header>
                      <h4>Group {group.groupNumber}</h4>
                      <span>{group.major} · Semester {group.semester}</span>
                    </header>
                    <ul className="course-list">
                      {group.courses.map((course, index) => (
                        <li key={`${group.templateId}-${course.courseCode}-${index}`}>
                          <strong>{course.courseCode}</strong> – {course.courseName}
                          <div>{course.slots.length} slot(s): {course.slots.map((slot) => `${slot.type} (${slot.remainingCapacity} seats)`).join(', ')}</div>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))
              )}
            </div>
          </article>
        </section>

        {response && (
          <section className="card" style={{ marginTop: '1.5rem' }}>
            <h2>Response</h2>
            <pre className={`response ${response.type}`}>{response.message}</pre>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;