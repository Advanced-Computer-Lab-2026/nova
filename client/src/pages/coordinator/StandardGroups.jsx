import { useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';

const DEFAULT_COURSES = `[
  {
    "offering": "COURSE_OFFERING_ID",
    "selectedSlots": ["SLOT_ID"]
  }
]`;

function parseCourses(value) {
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error('At least one course is required.');
    }
    return parsed;
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'Enter valid courses JSON.');
  }
}

function Response({ response }) {
  if (!response) return null;

  return (
    <section className="standard-groups-response" aria-live="polite">
      <h3>{response.type === 'success' ? 'Result' : 'Error'}</h3>
      <pre>{JSON.stringify(response.data, null, 2)}</pre>
    </section>
  );
}

function StandardGroups({ token }) {
  const [activePanel, setActivePanel] = useState('create');
  const [createData, setCreateData] = useState({
    term: '', major: '', semester: '1', groupNumber: '', courses: DEFAULT_COURSES
  });
  const [updateData, setUpdateData] = useState({
    templateId: '', major: '', semester: '', groupNumber: '', courses: ''
  });
  const [assignment, setAssignment] = useState({ templateId: '', studentId: '' });
  const [response, setResponse] = useState(null);
  const [busy, setBusy] = useState(false);

  function setCreateField(field, value) {
    setCreateData((current) => ({ ...current, [field]: value }));
  }

  function setUpdateField(field, value) {
    setUpdateData((current) => ({ ...current, [field]: value }));
  }

  function setAssignmentField(field, value) {
    setAssignment((current) => ({ ...current, [field]: value }));
  }

  async function submitCreate(event) {
    event.preventDefault();
    setResponse(null);
    setBusy(true);

    try {
      const result = await apiRequest('/coordinator/schedule-templates', {
        method: 'POST',
        body: {
          ...createData,
          semester: Number(createData.semester),
          courses: parseCourses(createData.courses)
        },
        token
      });
      setResponse({ type: 'success', data: result });
      setCreateData((current) => ({ ...current, groupNumber: '', courses: DEFAULT_COURSES }));
    } catch (error) {
      setResponse({ type: 'error', data: { message: error.message } });
    } finally {
      setBusy(false);
    }
  }

  async function submitUpdate(event) {
    event.preventDefault();
    setResponse(null);
    setBusy(true);

    try {
      const payload = {};
      if (updateData.major.trim()) payload.major = updateData.major.trim();
      if (updateData.semester) payload.semester = Number(updateData.semester);
      if (updateData.groupNumber.trim()) payload.groupNumber = updateData.groupNumber.trim();
      if (updateData.courses.trim()) payload.courses = parseCourses(updateData.courses);
      if (!Object.keys(payload).length) {
        throw new Error('Enter at least one field to update.');
      }

      const result = await apiRequest(`/coordinator/schedule-templates/${encodeURIComponent(updateData.templateId.trim())}`, {
        method: 'PUT',
        body: payload,
        token
      });
      setResponse({ type: 'success', data: result });
    } catch (error) {
      setResponse({ type: 'error', data: { message: error.message } });
    } finally {
      setBusy(false);
    }
  }

  async function submitAssignment(event) {
    event.preventDefault();
    setResponse(null);
    setBusy(true);

    try {
      const result = await apiRequest(`/coordinator/students/${encodeURIComponent(assignment.studentId.trim())}/schedule`, {
        method: 'PUT',
        body: { templateId: assignment.templateId.trim() },
        token
      });
      setResponse({ type: 'success', data: result });
    } catch (error) {
      setResponse({ type: 'error', data: { message: error.message } });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="standard-groups card">
      <div className="section-heading">
        <div>
          <p className="requirement-label">Requirements 28, 29, 30</p>
          <h2>Standard groups</h2>
        </div>
        <span className="section-badge">Coordinator</span>
      </div>

      <div className="tab-list" role="tablist" aria-label="Standard group actions">
        <button type="button" role="tab" aria-selected={activePanel === 'create'} className={activePanel === 'create' ? 'is-active' : ''} onClick={() => setActivePanel('create')}>Create template</button>
        <button type="button" role="tab" aria-selected={activePanel === 'update'} className={activePanel === 'update' ? 'is-active' : ''} onClick={() => setActivePanel('update')}>Update template</button>
        <button type="button" role="tab" aria-selected={activePanel === 'assign'} className={activePanel === 'assign' ? 'is-active' : ''} onClick={() => setActivePanel('assign')}>Assign student</button>
      </div>

      {activePanel === 'create' && (
        <form className="standard-groups-form" onSubmit={submitCreate}>
          <div className="form-grid">
            <label className="label">Academic term ID<input value={createData.term} onChange={(event) => setCreateField('term', event.target.value)} required /></label>
            <label className="label">Major<input value={createData.major} onChange={(event) => setCreateField('major', event.target.value)} required /></label>
            <label className="label">Semester<input type="number" min="1" value={createData.semester} onChange={(event) => setCreateField('semester', event.target.value)} required /></label>
            <label className="label">Group number<input value={createData.groupNumber} onChange={(event) => setCreateField('groupNumber', event.target.value)} required /></label>
          </div>
          <label className="label">Courses JSON<textarea value={createData.courses} onChange={(event) => setCreateField('courses', event.target.value)} required /></label>
          <p className="field-hint">Each course must include a published offering ID and at least one valid slot ID.</p>
          <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create template'}</button>
        </form>
      )}

      {activePanel === 'update' && (
        <form className="standard-groups-form" onSubmit={submitUpdate}>
          <div className="form-grid">
            <label className="label">Template ID<input value={updateData.templateId} onChange={(event) => setUpdateField('templateId', event.target.value)} required /></label>
            <label className="label">New major<input value={updateData.major} onChange={(event) => setUpdateField('major', event.target.value)} placeholder="Optional" /></label>
            <label className="label">New semester<input type="number" min="1" value={updateData.semester} onChange={(event) => setUpdateField('semester', event.target.value)} placeholder="Optional" /></label>
            <label className="label">New group number<input value={updateData.groupNumber} onChange={(event) => setUpdateField('groupNumber', event.target.value)} placeholder="Optional" /></label>
          </div>
          <label className="label">Updated courses JSON<textarea value={updateData.courses} onChange={(event) => setUpdateField('courses', event.target.value)} placeholder="Optional" /></label>
          <p className="field-hint">Changes are rejected when students are already assigned to the template.</p>
          <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Updating…' : 'Update template'}</button>
        </form>
      )}

      {activePanel === 'assign' && (
        <form className="standard-groups-form" onSubmit={submitAssignment}>
          <div className="form-grid">
            <label className="label">Template ID<input value={assignment.templateId} onChange={(event) => setAssignmentField('templateId', event.target.value)} required /></label>
            <label className="label">Student ID<input value={assignment.studentId} onChange={(event) => setAssignmentField('studentId', event.target.value)} required /></label>
          </div>
          <p className="field-hint">Assigns or reassigns an active normal student to the selected standard group.</p>
          <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Assigning…' : 'Assign student'}</button>
        </form>
      )}

      <Response response={response} />
    </section>
  );
}

export default StandardGroups;
