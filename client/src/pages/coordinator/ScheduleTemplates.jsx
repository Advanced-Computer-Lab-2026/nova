import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  createScheduleTemplate,
  getTemplateFormOptions,
  getTemplateOfferings,
  listScheduleTemplates,
  updateScheduleTemplate
} from '../../api/scheduleTemplates.js';
import {
  defaultTermId,
  MAJORS,
  overlaps,
  scrollToElement,
  groupLabel,
  groupSessions,
  slotGroups,
  slotTimes,
  SLOT_TYPES,
  TYPE_LABELS
} from './scheduleTemplateShared.js';
import { AlertTriangle, ArrowLeft, Lock, Plus, Users } from 'lucide-react';
import MiniWeek from './MiniWeek.jsx';
import './scheduleTemplates.css';

const emptyForm = (termId = '') => ({ termId, major: '', semester: '1', groupNumber: '' });

// For every chosen course, the group picked for each type: { [offeringId]: { lecture: '1', tutorial: '2', ... } }.
// A group can meet more than once a week; picking it takes all of its sessions (see groupSessions).
const picksFromTemplate = (template) =>
  Object.fromEntries(
    template.courses.map((course) => [course.offeringId, Object.fromEntries(course.slots.map((s) => [s.type, s.groupNumber]))])
  );

// Problems of each chosen course, shown under that course: { [offeringId]: ['…', …] }.
function courseProblems(chosenCourses) {
  const problems = {};
  const add = (id, text) => { (problems[id] ??= []).push(text); };

  chosenCourses.forEach(({ offering, slots }) => {
    if (!slots.length) add(offering.id, `Pick at least one group for ${offering.courseCode}.`);
  });

  const chosen = chosenCourses.flatMap(({ offering, slots }) => slots.map((slot) => ({ offering, slot })));
  chosen.forEach((a, index) => {
    chosen.slice(index + 1).forEach((b) => {
      if (!overlaps(a.slot, b.slot)) return;
      const aName = `${TYPE_LABELS[a.slot.type]} (${slotTimes(a.slot)})`;
      const bName = `${TYPE_LABELS[b.slot.type]} (${slotTimes(b.slot)})`;
      if (a.offering.id === b.offering.id) {
        add(a.offering.id, `${aName} and ${b.slot.type} overlap. Pick another ${b.slot.type} group.`);
      } else {
        add(a.offering.id, `${aName} clashes with ${b.offering.courseCode} ${b.slot.type}.`);
        add(b.offering.id, `${bName} clashes with ${a.offering.courseCode} ${a.slot.type}.`);
      }
    });
  });
  return problems;
}

// Why the Create / Save button is disabled, or '' when it can be used.
function disabledReason({ isLocked, form, chosenCourses, problems }) {
  if (!form.groupNumber.trim()) return 'Enter a group number.';
  if (isLocked) return '';
  if (!form.termId) return 'Choose a term.';
  if (!form.major) return 'Choose a major.';
  const semester = Number(form.semester);
  if (!Number.isInteger(semester) || semester < 1) return 'Enter a semester of 1 or more.';
  if (!chosenCourses.length) return 'Select at least one course.';
  const missing = chosenCourses.filter(({ slots }) => !slots.length).map(({ offering }) => offering.courseCode);
  if (missing.length) return `Pick a group for every selected course (${missing.join(', ')}).`;
  if (Object.keys(problems).length) return 'Fix the time clashes marked in the course list.';
  return '';
}

function TableSkeleton({ columns }) {
  return [1, 2, 3].map((row) => (
    <tr key={row} className="tpl-skeleton-row" aria-hidden="true">
      {Array.from({ length: columns }, (_, index) => <td key={index}><span className="tpl-skeleton" /></td>)}
    </tr>
  ));
}

// Req 28 (create) and req 29 (update): a coordinator builds and edits standard schedule templates.
function ScheduleTemplates({ session }) {
  const { token } = session;
  const ids = useId();
  const [options, setOptions] = useState({ terms: [], majors: [] });
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pageError, setPageError] = useState('');
  const [filterTerm, setFilterTerm] = useState('');
  const [templates, setTemplates] = useState([]);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [editing, setEditing] = useState(null); // the template being edited, or null when creating
  // The form is shown only after "New template" or "Edit" (no empty form under the list).
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [offerings, setOfferings] = useState([]);
  const [offeringsLoading, setOfferingsLoading] = useState(false);
  const [picks, setPicks] = useState({});
  const [busy, setBusy] = useState(false);
  const [formNotice, setFormNotice] = useState(null); // { type: 'success' | 'error', text }, shown by the buttons
  const [focusRequest, setFocusRequest] = useState(0);
  const formRef = useRef(null);
  const termFieldRef = useRef(null);
  const majorFieldRef = useRef(null);
  const groupFieldRef = useRef(null);
  const listHeadingRef = useRef(null);

  const isLocked = Boolean(editing?.isLocked);

  // Terms, and the term to open on (the most recent one with templates).
  useEffect(() => {
    let cancelled = false;
    setPageError('');
    Promise.all([getTemplateFormOptions(token), listScheduleTemplates(token)])
      .then(([result, all]) => {
        if (cancelled) return;
        const term = defaultTermId(result.terms, all.templates ?? []);
        setOptions(result);
        setFilterTerm(term);
        setForm(emptyForm(term));
        setReady(true);
      })
      .catch((error) => { if (!cancelled) { setPageError(error.message); setTemplatesLoading(false); } });
    return () => { cancelled = true; };
  }, [token, attempt]);

  const loadTemplates = useCallback(async () => {
    setTemplatesLoading(true);
    try {
      const result = await listScheduleTemplates(token, { term: filterTerm });
      setTemplates(result.templates);
      setPageError('');
    } catch (error) {
      setPageError(error.message);
    } finally {
      setTemplatesLoading(false);
    }
  }, [token, filterTerm]);

  useEffect(() => { if (ready) loadTemplates(); }, [ready, loadTemplates]);

  // The offerings a course can be picked from depend on the term, major and semester.
  useEffect(() => {
    const semester = Number(form.semester);
    if (!form.termId || !form.major || !Number.isInteger(semester) || semester < 1) {
      setOfferings([]);
      return undefined;
    }
    let cancelled = false;
    setOfferingsLoading(true);
    getTemplateOfferings(token, { term: form.termId, major: form.major, semester })
      .then((result) => { if (!cancelled) setOfferings(result.offerings); })
      .catch((error) => { if (!cancelled) setFormNotice({ type: 'error', text: `The courses could not be loaded: ${error.message}` }); })
      .finally(() => { if (!cancelled) setOfferingsLoading(false); });
    return () => { cancelled = true; };
  }, [token, form.termId, form.major, form.semester]);

  // After "Edit" or "New template": bring the form into view and focus its first usable field.
  useEffect(() => {
    if (!focusRequest) return;
    scrollToElement(formRef.current);
    const field = editing ? (editing.isLocked ? groupFieldRef.current : majorFieldRef.current) : termFieldRef.current;
    field?.focus({ preventScroll: true });
  }, [focusRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  const setField = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  function startCreate({ focus = true, open = true } = {}) {
    setEditing(null);
    setFormOpen(open);
    setForm(emptyForm(filterTerm || options.terms[0]?.id || ''));
    setPicks({});
    setFormNotice(null);
    if (focus) setFocusRequest((value) => value + 1);
  }

  function startEdit(template) {
    setEditing(template);
    setFormOpen(true);
    setForm({
      termId: template.term?.id ?? '',
      major: template.major,
      semester: String(template.semester),
      groupNumber: template.groupNumber
    });
    setPicks(picksFromTemplate(template));
    setFormNotice(null);
    setFocusRequest((value) => value + 1);
  }

  // "← Back to templates": leave the editor and return to the list.
  function backToList() {
    startCreate({ focus: false, open: false });
    scrollToElement(listHeadingRef.current);
    listHeadingRef.current?.focus({ preventScroll: true });
  }

  function toggleCourse(offering, checked) {
    setPicks((current) => {
      const next = { ...current };
      if (!checked) {
        delete next[offering.id];
        return next;
      }
      // Start with the first group of every type; the coordinator can change or clear them.
      next[offering.id] = Object.fromEntries(
        SLOT_TYPES.map((type) => [type, slotGroups(offering.slots, type)[0]?.groupNumber]).filter(([, group]) => group)
      );
      return next;
    });
  }

  function pickGroup(offeringId, type, groupNumber) {
    setPicks((current) => {
      const course = { ...current[offeringId] };
      if (groupNumber) course[type] = groupNumber; else delete course[type];
      return { ...current, [offeringId]: course };
    });
  }

  const chosenCourses = useMemo(
    () =>
      offerings
        .filter((offering) => picks[offering.id])
        .map((offering) => ({
          offering,
          slots: Object.entries(picks[offering.id]).flatMap(([type, group]) => groupSessions(offering.slots, type, group))
        })),
    [offerings, picks]
  );

  const problems = useMemo(() => courseProblems(chosenCourses), [chosenCourses]);

  // The picked sessions placed on a small week; a session that overlaps another is marked as a clash.
  const previewSessions = useMemo(() => {
    const all = chosenCourses.flatMap(({ offering, slots }) => slots.map((slot) => ({ offering, slot })));
    return all.map(({ offering, slot }, index) => ({
      key: `${offering.id}-${slot.id ?? `${slot.type}-${slot.day}-${slot.startTime}`}`,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      type: slot.type,
      code: offering.courseCode,
      clash: all.some((other, otherIndex) => otherIndex !== index && overlaps(slot, other.slot))
    }));
  }, [chosenCourses]);
  const reason = disabledReason({ isLocked, form, chosenCourses, problems });
  const canSubmit = !reason;

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setFormNotice(null);
    try {
      if (editing) {
        const changes = { groupNumber: form.groupNumber.trim() };
        if (!isLocked) {
          changes.major = form.major;
          changes.semester = Number(form.semester);
          changes.courses = chosenCourses.map(({ offering, slots }) => ({
            offering: offering.id,
            selectedSlots: slots.map((s) => s.id)
          }));
        }
        const result = await updateScheduleTemplate(token, editing.id, changes);
        setEditing(result.template);
        setPicks(picksFromTemplate(result.template));
        setFormNotice({ type: 'success', text: `Saved. Group ${result.template.groupNumber} is up to date.` });
      } else {
        const result = await createScheduleTemplate(token, {
          term: form.termId,
          major: form.major,
          semester: Number(form.semester),
          groupNumber: form.groupNumber.trim(),
          courses: chosenCourses.map(({ offering, slots }) => ({
            offering: offering.id,
            selectedSlots: slots.map((s) => s.id)
          }))
        });
        startCreate({ focus: false });
        setFormNotice({
          type: 'success',
          text: `Template created. Group ${result.template.groupNumber} (${result.template.major} semester ${result.template.semester}) is ready to assign.`
        });
      }
      await loadTemplates();
    } catch (error) {
      // Keep everything the coordinator entered.
      setFormNotice({ type: 'error', text: `Not saved: ${error.message}` });
    } finally {
      setBusy(false);
    }
  }

  const termName = options.terms.find((term) => term.id === filterTerm)?.label;

  return (
    <section className="auth-card tpl-card" aria-labelledby={`${ids}-heading`}>
      <div className="tpl-heading">
        <h2 id={`${ids}-heading`}>Standard schedule templates</h2>
        <button type="button" className="primary-button tpl-icon-button" onClick={() => startCreate()}><Plus size={16} aria-hidden="true" /> New template</button>
      </div>
      <p className="section-hint tpl-hint">
        A template is the standard weekly schedule of one study group in a major and semester. Students assigned to the
        group get these courses and slots.
      </p>

      {pageError && (
        <div className="notice error tpl-page-error" role="alert">
          <span>The templates could not be loaded: {pageError}</span>
          <button type="button" className="secondary-button" onClick={() => (ready ? loadTemplates() : setAttempt((value) => value + 1))}>
            Try again
          </button>
        </div>
      )}

      <div className="tpl-toolbar">
        <label className="tpl-field">
          Term
          <select value={filterTerm} onChange={(event) => setFilterTerm(event.target.value)} disabled={!ready}>
            <option value="">All terms</option>
            {options.terms.map((term) => <option key={term.id} value={term.id}>{term.label}</option>)}
          </select>
        </label>
      </div>

      <h3 className="tpl-list-heading" ref={listHeadingRef} tabIndex={-1}>
        Groups{termName ? ` in ${termName}` : ''}{!templatesLoading && ` (${templates.length})`}
      </h3>

      {!templatesLoading && !pageError && templates.length === 0 ? (
        <div className="tpl-empty">
          <p><strong>No templates {termName ? `for ${termName}` : ''} yet.</strong></p>
          <p>Create the first one with the form below.</p>
        </div>
      ) : (
        <div className="tpl-table-wrap" aria-busy={templatesLoading}>
          <table className="tpl-table">
            <thead>
              <tr>
                <th scope="col">Group</th>
                <th scope="col">Major</th>
                <th scope="col">Semester</th>
                <th scope="col">Courses</th>
                <th scope="col">Students</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {templatesLoading ? <TableSkeleton columns={6} /> : templates.map((template) => (
                <tr key={template.id} className={editing?.id === template.id ? 'is-active' : undefined}>
                  <td data-label="Group">
                    <span className="tpl-group-cell">
                      <strong>Group {template.groupNumber}</strong>
                      {template.isLocked && <span className="tpl-lock-pill" title="Students are assigned, so only the group number can change"><Lock size={11} aria-hidden="true" /> Locked</span>}
                    </span>
                    {!filterTerm && <small>{template.term?.label}</small>}
                  </td>
                  <td data-label="Major">{template.major}</td>
                  <td data-label="Semester">{template.semester}</td>
                  <td data-label="Courses">
                    <span className="tpl-chip-list">{[...template.courses].sort((a, b) => a.courseCode.localeCompare(b.courseCode)).map((course) => <span key={course.offeringId ?? course.courseCode} className="tpl-chip">{course.courseCode}</span>)}</span>
                  </td>
                  <td data-label="Students"><span className="tpl-count"><Users size={14} aria-hidden="true" /> {template.assignedStudentCount}</span></td>
                  <td data-label="Actions" className="tpl-cell-action">
                    <button
                      type="button"
                      className="secondary-button tpl-row-button"
                      aria-label={`Edit group ${template.groupNumber}, ${template.major} semester ${template.semester}`}
                      onClick={() => startEdit(template)}
                    >
                      {editing?.id === template.id ? 'Editing' : 'Edit'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {formOpen && <form className="tpl-form" onSubmit={handleSubmit} ref={formRef} aria-labelledby={`${ids}-form-title`} noValidate>
        {(
          <button type="button" className="text-button tpl-back" onClick={backToList}>
            <ArrowLeft size={15} aria-hidden="true" /> Back to templates
          </button>
        )}
        <h3 id={`${ids}-form-title`}>
          {editing ? `Edit group ${editing.groupNumber} · ${editing.major} semester ${editing.semester}` : 'New template'}
        </h3>

        {isLocked && (
          <div className="tpl-lock" role="note">
            <Lock size={16} aria-hidden="true" />
            <span>
            {editing.assignedStudentCount} student{editing.assignedStudentCount === 1 ? ' is' : 's are'} assigned to this
            group, so its term, major, semester and courses are locked. Reassign the students to another group first, or
            change only the group number.
            </span>
          </div>
        )}

        <h4 className="tpl-subheading">Group details</h4>
        <div className="tpl-fields">
          <label className="tpl-field">
            Term
            <select ref={termFieldRef} value={form.termId} onChange={(event) => setField('termId', event.target.value)} disabled={Boolean(editing)} required>
              <option value="">Select a term</option>
              {options.terms.map((term) => <option key={term.id} value={term.id}>{term.label}</option>)}
            </select>
          </label>
          <label className="tpl-field">
            Major
            <select ref={majorFieldRef} value={form.major} onChange={(event) => setField('major', event.target.value)} disabled={isLocked} required>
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
            <input ref={groupFieldRef} value={form.groupNumber} onChange={(event) => setField('groupNumber', event.target.value)} placeholder="e.g. 1" required />
          </label>
        </div>

        <div className="tpl-builder">
        <fieldset className="tpl-courses" disabled={isLocked}>
          <legend>Courses and slots</legend>
          {offeringsLoading ? (
            <div className="tpl-course-skeletons" aria-hidden="true">
              {[1, 2, 3].map((item) => <span key={item} className="tpl-skeleton is-block" />)}
            </div>
          ) : offerings.length === 0 ? (
            <p className="tpl-empty-inline">
              {form.termId && form.major
                ? `No published course offerings are open to ${form.major} semester ${form.semester} in this term.`
                : 'Choose a term, major and semester to see the courses you can add.'}
            </p>
          ) : offerings.map((offering) => {
            const picked = picks[offering.id];
            const courseIssues = picked ? problems[offering.id] : null;
            const issuesId = `${ids}-issues-${offering.id}`;
            return (
              <div key={offering.id} className={['tpl-course', picked && 'is-picked', courseIssues && 'has-problem'].filter(Boolean).join(' ')}>
                <label className="tpl-course-title">
                  <input type="checkbox" checked={Boolean(picked)} onChange={(event) => toggleCourse(offering, event.target.checked)} />
                  <strong>{offering.courseCode}</strong> {offering.courseName}
                </label>
                {picked && (
                  <div className="tpl-slot-pickers">
                    {SLOT_TYPES.filter((type) => offering.slots.some((s) => s.type === type)).map((type) => (
                      <label key={type} className="tpl-field">
                        {TYPE_LABELS[type]}
                        <select
                          value={picked[type] ?? ''}
                          onChange={(event) => pickGroup(offering.id, type, event.target.value)}
                          aria-invalid={Boolean(courseIssues)}
                          aria-describedby={courseIssues ? issuesId : undefined}
                        >
                          <option value="">None</option>
                          {slotGroups(offering.slots, type).map((group) => <option key={group.groupNumber} value={group.groupNumber}>{groupLabel(group)}</option>)}
                        </select>
                      </label>
                    ))}
                  </div>
                )}
                {courseIssues && (
                  <ul className="tpl-course-issues" id={issuesId}>
                    {courseIssues.map((issue) => <li key={issue}><AlertTriangle size={14} aria-hidden="true" /> {issue}</li>)}
                  </ul>
                )}
              </div>
            );
          })}
        </fieldset>
        <aside className="tpl-preview-panel">
          <h4 className="tpl-subheading">This group's week</h4>
          <MiniWeek sessions={previewSessions} label="Week preview of the picked sessions" emptyText="Pick courses to see the week take shape." />
        </aside>
        </div>

        {formNotice && (
          <div className={`notice ${formNotice.type} tpl-form-notice`} role={formNotice.type === 'error' ? 'alert' : 'status'}>
            {formNotice.text}
          </div>
        )}

        <div className="tpl-actions">
          <button className="primary-button" type="submit" disabled={busy || !canSubmit} aria-describedby={reason ? `${ids}-reason` : undefined}>
            {busy ? 'Saving…' : editing ? 'Save changes' : 'Create template'}
          </button>
          <button type="button" className="secondary-button" onClick={backToList} disabled={busy}>Cancel</button>
          {reason && !busy && <p className="tpl-reason" id={`${ids}-reason`}>{reason}</p>}
        </div>
      </form>}
    </section>
  );
}

export default ScheduleTemplates;
