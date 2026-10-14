import React, { useCallback, useEffect, useState } from 'react';
import {
  assignStudentToTemplate,
  getTemplateFormOptions,
  listAssignableStudents,
  listScheduleTemplates
} from '../../api/scheduleTemplates.js';
import { slotTimes, TYPE_LABELS } from './scheduleTemplateShared.js';
import './scheduleTemplates.css';

// Req 30: a coordinator assigns or reassigns a normal student to a standard group of their major and semester.
function AssignStudentGroup({ session }) {
  const { token } = session;
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState('');
  const [search, setSearch] = useState('');
  const [students, setStudents] = useState([]);
  const [selected, setSelected] = useState(null);
  const [groups, setGroups] = useState([]);
  const [templateId, setTemplateId] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const loadStudents = useCallback(async () => {
    if (!termId) return;
    setLoading(true);
    try {
      const result = await listAssignableStudents(token, { term: termId, search });
      setStudents(result.students);
    } catch (error) {
      setNotice({ type: 'error', text: error.message });
    } finally {
      setLoading(false);
    }
  }, [token, termId, search]);

  useEffect(() => {
    getTemplateFormOptions(token)
      .then((result) => {
        setTerms(result.terms);
        setTermId(result.terms[0]?.id ?? '');
      })
      .catch((error) => setNotice({ type: 'error', text: error.message }));
  }, [token]);

  // Load the list when the term changes; searching happens when the form is submitted.
  useEffect(() => {
    setSelected(null);
    setStudents([]);
    if (termId) loadStudents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termId]);

  // Only groups of the selected student's major and semester can be assigned.
  useEffect(() => {
    setTemplateId('');
    setGroups([]);
    if (!selected || !termId) return undefined;
    let cancelled = false;
    listScheduleTemplates(token, { term: termId, major: selected.major, semester: selected.currentSemester })
      .then((result) => { if (!cancelled) setGroups(result.templates); })
      .catch((error) => { if (!cancelled) setNotice({ type: 'error', text: error.message }); });
    return () => { cancelled = true; };
  }, [token, termId, selected]);

  function handleSearch(event) {
    event.preventDefault();
    setNotice(null);
    loadStudents();
  }

  function selectStudent(student) {
    setSelected(student);
    setNotice(null);
  }

  const chosenGroup = groups.find((group) => group.id === templateId);

  async function handleAssign(event) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const result = await assignStudentToTemplate(token, selected.studentId, templateId);
      setNotice({ type: 'success', text: result.message });
      const refreshed = await listAssignableStudents(token, { term: termId, search });
      setStudents(refreshed.students);
      setSelected(refreshed.students.find((student) => student.id === selected.id) ?? null);
    } catch (error) {
      setNotice({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-card schedule-card tpl-card">
      <h2>Assign students to groups</h2>
      <p className="section-hint">
        Pick a normal student, then choose one of the standard groups for their major and semester. Assigning a student
        who already has a group moves them to the new one.
      </p>

      {notice && <div className={`notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>{notice.text}</div>}

      <form className="tpl-toolbar" onSubmit={handleSearch}>
        <label className="tpl-inline">
          Term
          <select value={termId} onChange={(event) => setTermId(event.target.value)}>
            {terms.map((term) => <option key={term.id} value={term.id}>{term.label}</option>)}
          </select>
        </label>
        <input
          className="student-search tpl-search"
          aria-label="Search students"
          placeholder="Search by student ID, name or email"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <button className="action-button is-primary" type="submit" disabled={!termId}>Search</button>
      </form>

      {loading ? <p className="empty-state">Loading students…</p> : students.length === 0 ? (
        <p className="empty-state">No normal students found.</p>
      ) : (
        <div className="table-wrap">
          <table className="student-table">
            <thead>
              <tr><th>Student</th><th>Major</th><th>Semester</th><th>Current group</th></tr>
            </thead>
            <tbody>
              {students.map((student) => (
                <tr
                  key={student.id}
                  tabIndex={0}
                  className={selected?.id === student.id ? 'tpl-row-active' : ''}
                  onClick={() => selectStudent(student)}
                  onKeyDown={(event) => { if (event.key === 'Enter') selectStudent(student); }}
                >
                  <td><strong>{student.fullName}</strong><small>{student.studentId} · {student.email}</small></td>
                  <td>{student.major}</td>
                  <td>{student.currentSemester}</td>
                  <td>{student.currentGroupNumber ?? 'Not assigned'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <form className="tpl-form" onSubmit={handleAssign}>
          <h3>{selected.fullName} · {selected.studentId}</h3>
          <p className="section-hint">
            {selected.major}, semester {selected.currentSemester}.{' '}
            {selected.currentGroupNumber ? `Currently in group ${selected.currentGroupNumber}.` : 'Not in a group yet.'}
          </p>

          {groups.length === 0 ? (
            <p className="empty-state">There are no groups for {selected.major} semester {selected.currentSemester} in this term.</p>
          ) : (
            <label className="tpl-field">
              Group
              <select value={templateId} onChange={(event) => setTemplateId(event.target.value)} required>
                <option value="">Select a group</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id} disabled={group.id === selected.currentTemplateId}>
                    Group {group.groupNumber} · {group.assignedStudentCount} students{group.id === selected.currentTemplateId ? ' (current)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          {chosenGroup && (
            <ul className="tpl-preview">
              {chosenGroup.courses.map((course) => (
                <li key={course.offeringId}>
                  <strong>{course.courseCode}</strong> {course.courseName}
                  <small>{course.slots.map((slot) => `${TYPE_LABELS[slot.type]} ${slot.groupNumber}: ${slotTimes(slot)}`).join(' · ')}</small>
                </li>
              ))}
            </ul>
          )}

          <div className="tpl-actions">
            <button className="primary-button" type="submit" disabled={busy || !templateId}>
              {busy ? 'Assigning…' : selected.currentGroupNumber ? 'Reassign student' : 'Assign student'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export default AssignStudentGroup;
