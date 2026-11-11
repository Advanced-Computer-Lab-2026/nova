import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createScheduleTemplate,
  getTemplateFormOptions,
  getTemplateOfferings,
  listScheduleTemplates,
  updateScheduleTemplate
} from '../../api/scheduleTemplates.js';
import { findClashes, slotLabel, SLOT_TYPES, TYPE_LABELS } from './scheduleTemplateShared.js';
import './scheduleTemplates.css';

const emptyForm = (termId = '') => ({ termId, major: '', semester: '1', groupNumber: '' });

// The majors a template can be for, stored exactly as the students' major ("CS" / "DMET").
const MAJORS = ['CS', 'DMET'];

// For every chosen course, the slot picked for each type: { [offeringId]: { lecture: slotId, ... } }.
const picksFromTemplate = (template) =>
  Object.fromEntries(
    template.courses.map((course) => [course.offeringId, Object.fromEntries(course.slots.map((s) => [s.type, s.id]))])
  );

// Req 28 (create) and req 29 (update): a coordinator builds and edits standard schedule templates.
function ScheduleTemplates({ session }) {
  const { token } = session;
  const [options, setOptions] = useState({ terms: [], majors: [] });
  const [filterTerm, setFilterTerm] = useState('');
  const [templates, setTemplates] = useState([]);
  const [editing, setEditing] = useState(null); // the template being edited, or null when creating
  const [form, setForm] = useState(emptyForm());
  const [offerings, setOfferings] = useState([]);
  const [picks, setPicks] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null); // { type: 'success' | 'error', text }

  const isLocked = Boolean(editing?.isLocked);

  const loadTemplates = useCallback(async () => {
    try {
      const result = await listScheduleTemplates(token, { term: filterTerm });
      setTemplates(result.templates);
    } catch (error) {
      setNotice({ type: 'error', text: error.message });
    }
  }, [token, filterTerm]);

  useEffect(() => {
    getTemplateFormOptions(token)
      .then((result) => {
        setOptions(result);
        const latest = result.terms[0]?.id ?? '';
        setFilterTerm(latest);
        setForm(emptyForm(latest));
      })
      .catch((error) => setNotice({ type: 'error', text: error.message }))
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  // The offerings a course can be picked from depend on the term, major and semester.
  useEffect(() => {
    const semester = Number(form.semester);
    if (!form.termId || !form.major.trim() || !Number.isInteger(semester) || semester < 1) {
      setOfferings([]);
      return undefined;
    }
    let cancelled = false;
    getTemplateOfferings(token, { term: form.termId, major: form.major, semester })
      .then((result) => { if (!cancelled) setOfferings(result.offerings); })
      .catch((error) => { if (!cancelled) setNotice({ type: 'error', text: error.message }); });
    return () => { cancelled = true; };
  }, [token, form.termId, form.major, form.semester]);

  const setField = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  function startCreate() {
    setEditing(null);
    setForm(emptyForm(filterTerm));
    setPicks({});
    setNotice(null);
  }

  function startEdit(template) {
    setEditing(template);
    setForm({
      termId: template.term?.id ?? '',
      major: template.major,
      semester: String(template.semester),
      groupNumber: template.groupNumber
    });
    setPicks(picksFromTemplate(template));
    setNotice(null);
  }

  function toggleCourse(offering, checked) {
    setPicks((current) => {
      const next = { ...current };
      if (!checked) {
        delete next[offering.id];
        return next;
      }
      // Start with the first slot of every type; the coordinator can change or clear them.
      next[offering.id] = Object.fromEntries(
        SLOT_TYPES.map((type) => [type, offering.slots.find((s) => s.type === type)?.id]).filter(([, id]) => id)
      );
      return next;
    });
  }

  function pickSlot(offeringId, type, slotId) {
    setPicks((current) => {
      const course = { ...current[offeringId] };
      if (slotId) course[type] = slotId; else delete course[type];
      return { ...current, [offeringId]: course };
    });
  }

  const chosenCourses = useMemo(
    () =>
      offerings
        .filter((offering) => picks[offering.id])
        .map((offering) => ({
          offering,
          slots: Object.values(picks[offering.id]).map((id) => offering.slots.find((s) => s.id === id)).filter(Boolean)
        })),
    [offerings, picks]
  );

  const clashes = useMemo(
    () => findClashes(chosenCourses.flatMap(({ offering, slots }) => slots.map((slot) => ({ code: offering.courseCode, slot })))),
    [chosenCourses]
  );

  const missingSlots = chosenCourses.filter(({ slots }) => slots.length === 0).map(({ offering }) => offering.courseCode);
  const canSubmit = isLocked
    ? form.groupNumber.trim() !== ''
    : form.termId && form.major.trim() && form.groupNumber.trim() && chosenCourses.length > 0 &&
      missingSlots.length === 0 && clashes.length === 0;

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      if (editing) {
        const changes = { groupNumber: form.groupNumber.trim() };
        if (!isLocked) {
          changes.major = form.major.trim();
          changes.semester = Number(form.semester);
          changes.courses = chosenCourses.map(({ offering, slots }) => ({
            offering: offering.id,
            selectedSlots: slots.map((s) => s.id)
          }));
        }
        const result = await updateScheduleTemplate(token, editing.id, changes);
        setEditing(result.template);
        setPicks(picksFromTemplate(result.template));
        setNotice({ type: 'success', text: result.message });
      } else {
        const result = await createScheduleTemplate(token, {
          term: form.termId,
          major: form.major.trim(),
          semester: Number(form.semester),
          groupNumber: form.groupNumber.trim(),
          courses: chosenCourses.map(({ offering, slots }) => ({
            offering: offering.id,
            selectedSlots: slots.map((s) => s.id)
          }))
        });
        startCreate();
        setNotice({ type: 'success', text: `${result.message} Group ${result.template.groupNumber} is ready to assign.` });
      }
      await loadTemplates();
    } catch (error) {
      setNotice({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-card schedule-card tpl-card">
      <div className="tpl-heading">
        <h2>Standard schedule templates</h2>
        <button type="button" className="action-button is-primary" onClick={startCreate}>New template</button>
      </div>
      <p className="section-hint">
        A template is the standard weekly schedule of one study group in a major and semester. Students assigned to the
        group get these courses and slots.
      </p>

      {notice && <div className={`notice ${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>{notice.text}</div>}

      <div className="tpl-toolbar">
        <label className="tpl-inline">
          Term
          <select value={filterTerm} onChange={(event) => setFilterTerm(event.target.value)}>
            <option value="">All terms</option>
            {options.terms.map((term) => <option key={term.id} value={term.id}>{term.label}</option>)}
          </select>
        </label>
      </div>

      {loading ? <p className="empty-state">Loading…</p> : templates.length === 0 ? (
        <p className="empty-state">No templates for this term yet. Create the first one below.</p>
      ) : (
        <div className="table-wrap">
          <table className="student-table">
            <thead>
              <tr><th>Group</th><th>Major</th><th>Semester</th><th>Courses</th><th>Students</th><th /></tr>
            </thead>
            <tbody>
              {templates.map((template) => (
                <tr key={template.id} className={editing?.id === template.id ? 'tpl-row-active' : ''}>
                  <td><strong>{template.groupNumber}</strong>{!filterTerm && <small>{template.term?.label}</small>}</td>
                  <td>{template.major}</td>
                  <td>{template.semester}</td>
                  <td>{template.courses.map((course) => course.courseCode).join(', ')}</td>
                  <td>{template.assignedStudentCount}</td>
                  <td><button type="button" className="text-button" onClick={() => startEdit(template)}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form className="tpl-form" onSubmit={handleSubmit}>
        <h3>{editing ? `Edit group ${editing.groupNumber} · ${editing.major} semester ${editing.semester}` : 'New template'}</h3>

        {isLocked && (
          <div className="tpl-lock" role="note">
            {editing.assignedStudentCount} student(s) are assigned to this group, so its term, major, semester and courses
            are locked. Reassign the students to another group first, or change only the group number.
          </div>
        )}

        <div className="tpl-fields">
          <label className="tpl-field">
            Term
            <select value={form.termId} onChange={(event) => setField('termId', event.target.value)} disabled={Boolean(editing)} required>
              <option value="">Select a term</option>
              {options.terms.map((term) => <option key={term.id} value={term.id}>{term.label}</option>)}
            </select>
          </label>
          <label className="tpl-field">
            Major
            <select value={form.major} onChange={(event) => setField('major', event.target.value)} disabled={isLocked} required>
              <option value="">Select a major</option>
              {MAJORS.map((major) => <option key={major} value={major}>{major}</option>)}
              {/* An older template saved with another value (e.g. "CSEN") keeps it until changed. */}
              {form.major && !MAJORS.includes(form.major) && <option value={form.major}>{form.major} (current)</option>}
            </select>
          </label>
          <label className="tpl-field">
            Semester
            <input type="number" min="1" step="1" value={form.semester} onChange={(event) => setField('semester', event.target.value)} disabled={isLocked} required />
          </label>
          <label className="tpl-field">
            Group number
            <input value={form.groupNumber} onChange={(event) => setField('groupNumber', event.target.value)} placeholder="e.g. 1" required />
          </label>
        </div>

        <fieldset className="tpl-courses" disabled={isLocked}>
          <legend>Courses and slots</legend>
          {offerings.length === 0 ? (
            <p className="empty-state">
              {form.termId && form.major.trim() ? 'No published course offerings are open to this major and semester.' : 'Choose a term, major and semester to see the courses you can add.'}
            </p>
          ) : offerings.map((offering) => {
            const picked = picks[offering.id];
            return (
              <div key={offering.id} className={picked ? 'tpl-course is-picked' : 'tpl-course'}>
                <label className="tpl-course-title">
                  <input type="checkbox" checked={Boolean(picked)} onChange={(event) => toggleCourse(offering, event.target.checked)} />
                  <strong>{offering.courseCode}</strong> {offering.courseName}
                </label>
                {picked && (
                  <div className="tpl-slot-pickers">
                    {SLOT_TYPES.filter((type) => offering.slots.some((s) => s.type === type)).map((type) => (
                      <label key={type} className="tpl-field">
                        {TYPE_LABELS[type]}
                        <select value={picked[type] ?? ''} onChange={(event) => pickSlot(offering.id, type, event.target.value)}>
                          <option value="">None</option>
                          {offering.slots.filter((s) => s.type === type).map((slot) => <option key={slot.id} value={slot.id}>{slotLabel(slot)}</option>)}
                        </select>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>

        {!isLocked && clashes.length > 0 && <div className="notice error" role="alert">{clashes.map((clash) => <div key={clash}>{clash}</div>)}</div>}
        {!isLocked && missingSlots.length > 0 && <div className="notice error" role="alert">Select at least one slot for {missingSlots.join(', ')}.</div>}

        <div className="tpl-actions">
          <button className="primary-button" type="submit" disabled={busy || !canSubmit}>
            {busy ? 'Saving…' : editing ? 'Save changes' : 'Create template'}
          </button>
          {editing && <button type="button" className="text-button" onClick={startCreate}>Cancel editing</button>}
        </div>
      </form>
    </section>
  );
}

export default ScheduleTemplates;
