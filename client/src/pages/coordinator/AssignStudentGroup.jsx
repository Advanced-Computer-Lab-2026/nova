import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  assignStudentToTemplate,
  getTemplateFormOptions,
  listAssignableStudents,
  listScheduleTemplates
} from '../../api/scheduleTemplates.js';
import { defaultTermId, MAJORS, SEMESTERS, slotTimes, TYPE_LABELS } from './scheduleTemplateShared.js';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import MiniWeek from './MiniWeek.jsx';
import { FilterBar, FilterField } from '../../AdvisorStudents.jsx';
import '../schedule/draftWorkflow.css';
import './scheduleTemplates.css';

const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

const NO_FILTERS = { search: '', major: '', semester: '' };

function TableSkeleton() {
  return [1, 2, 3, 4].map((row) => (
    <tr key={row} className="tpl-skeleton-row" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((cell) => <td key={cell}><span className="tpl-skeleton" /></td>)}
    </tr>
  ));
}

// Short confirmation before a student is moved to another group (native <dialog>:
// focus stays inside, Esc cancels, focus returns to the button that asked).
function ConfirmMove({ move, onCancel, onConfirm, returnFocusTo }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const ids = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (move && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    }
    if (!move && dialog.open) dialog.close();
  }, [move]);

  return (
    <dialog
      ref={dialogRef}
      className="tpl-dialog"
      aria-labelledby={`${ids}-title`}
      aria-describedby={`${ids}-text`}
      onClose={() => { onCancel(); returnFocusTo.current?.focus(); }}
    >
      {move && (
        <>
          <h3 className="tpl-dialog-title" id={`${ids}-title`}>
            Move {move.student.fullName} from group {move.student.currentGroupNumber} to group {move.group.groupNumber}?
          </h3>
          <p className="tpl-move-path" aria-hidden="true">
            <span>Group {move.student.currentGroupNumber}</span><ArrowRight size={16} /><span className="is-target">Group {move.group.groupNumber}</span>
          </p>
          <p className="tpl-dialog-text" id={`${ids}-text`}>
            {move.student.fullName}&apos;s schedule will be replaced by group {move.group.groupNumber}&apos;s schedule.
          </p>
          <div className="tpl-dialog-actions">
            <button type="button" className="secondary-button" ref={cancelRef} onClick={() => dialogRef.current?.close()}>Cancel</button>
            <button type="button" className="primary-button" onClick={() => onConfirm(move)}>Reassign</button>
          </div>
        </>
      )}
    </dialog>
  );
}

// Req 30: a coordinator assigns or reassigns a normal student to a standard group of their major and semester.
function AssignStudentGroup({ session }) {
  const { token } = session;
  const ids = useId();
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [pageError, setPageError] = useState('');
  const [termGroups, setTermGroups] = useState(null); // all groups of the term; null = loading
  const [searchDraft, setSearchDraft] = useState('');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [students, setStudents] = useState(null); // null = loading
  const [total, setTotal] = useState(0);
  const [openId, setOpenId] = useState(null); // the student whose group picker is open
  const [templateId, setTemplateId] = useState('');
  const [busy, setBusy] = useState(false);
  const [panelError, setPanelError] = useState('');
  const [rowNotice, setRowNotice] = useState(null); // { studentId, text } after a confirmed assignment
  const [move, setMove] = useState(null);
  const rowButtons = useRef(new Map());
  const pickerRef = useRef(null);
  const confirmReturnRef = useRef(null);

  // Terms, and the term to open on (the most recent one with templates).
  useEffect(() => {
    let cancelled = false;
    setPageError('');
    Promise.all([getTemplateFormOptions(token), listScheduleTemplates(token)])
      .then(([result, all]) => {
        if (cancelled) return;
        setTerms(result.terms);
        setTermId(defaultTermId(result.terms, all.templates ?? []));
      })
      .catch((error) => { if (!cancelled) setPageError(error.message); });
    return () => { cancelled = true; };
  }, [token, attempt]);

  // The term's groups: whether there is anything to assign to, and the choices per student.
  useEffect(() => {
    if (!termId) return undefined;
    let cancelled = false;
    setTermGroups(null);
    setOpenId(null);
    setRowNotice(null);
    listScheduleTemplates(token, { term: termId })
      .then((result) => { if (!cancelled) setTermGroups(result.templates); })
      .catch((error) => { if (!cancelled) { setPageError(error.message); setTermGroups([]); } });
    return () => { cancelled = true; };
  }, [token, termId, attempt]);

  const loadStudents = useCallback(async () => {
    if (!termId) return;
    setStudents(null);
    try {
      const result = await listAssignableStudents(token, { term: termId, ...filters });
      setStudents(result.students);
      setTotal(result.total ?? result.students.length);
    } catch (error) {
      setPageError(error.message);
      setStudents([]);
    }
  }, [token, termId, filters]);

  useEffect(() => { loadStudents(); }, [loadStudents, attempt]);

  // Focus the group picker when it opens.
  useEffect(() => {
    if (openId) pickerRef.current?.focus();
  }, [openId]);

  const filtersActive = Boolean(filters.search || filters.major || filters.semester);
  const setFilter = (name, value) => setFilters((current) => ({ ...current, [name]: value }));
  const clearFilters = () => { setSearchDraft(''); setFilters(NO_FILTERS); };

  // Only groups of the student's own major and semester can be chosen.
  const groupsFor = (student) =>
    (termGroups ?? []).filter((group) => group.major === student.major && group.semester === student.currentSemester);

  function togglePicker(student) {
    setPanelError('');
    setRowNotice(null);
    setTemplateId('');
    setOpenId((current) => (current === student.id ? null : student.id));
  }

  function closePicker(student) {
    setOpenId(null);
    setPanelError('');
    rowButtons.current.get(student.id)?.focus();
  }

  async function assign(student, group) {
    setBusy(true);
    setPanelError('');
    try {
      const result = await assignStudentToTemplate(token, student.studentId, group.id);
      setOpenId(null);
      setRowNotice({ studentId: student.id, text: result.message });
      // Reload so the row and the groups' student counts show what the server saved.
      const [refreshed, groups] = await Promise.all([
        listAssignableStudents(token, { term: termId, ...filters }),
        listScheduleTemplates(token, { term: termId })
      ]);
      setStudents(refreshed.students);
      setTotal(refreshed.total ?? refreshed.students.length);
      setTermGroups(groups.templates);
      requestAnimationFrame(() => rowButtons.current.get(student.id)?.focus());
    } catch (error) {
      setPanelError(`Not saved: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event, student) {
    event.preventDefault();
    const group = groupsFor(student).find((item) => item.id === templateId);
    if (!group) return;
    if (student.currentTemplateId) {
      confirmReturnRef.current = event.currentTarget.querySelector('button[type="submit"]');
      setMove({ student, group });
    } else {
      assign(student, group);
    }
  }

  const termName = terms.find((term) => term.id === termId)?.label ?? 'This term';
  const termHasGroups = termGroups === null || termGroups.length > 0;
  const loadingStudents = students === null;

  return (
    <section className="auth-card tpl-card" aria-labelledby={`${ids}-heading`}>
      <h2 id={`${ids}-heading`}>Assign students to groups</h2>
      <p className="section-hint tpl-hint">
        Choose a student and one of the standard groups of their major and semester. Assigning a student who already has
        a group moves them to the new one.
      </p>

      {pageError && (
        <div className="notice error tpl-page-error" role="alert">
          <span>The students could not be loaded: {pageError}</span>
          <button type="button" className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </div>
      )}

      {/* UI rule 7: search stays visible; term, major and semester sit behind one "Filters" button
          (same pattern as the other pages); active filters show as removable chips with "Clear all".
          Same state and the same request parameters as before. */}
      <FilterBar
        id={`${ids}-filters`} label="Search and filters" panelTitle="Filter students"
        searchLabel="Search students" searchValue={searchDraft} onSearchChange={setSearchDraft}
        searchPlaceholder="Student ID, name or email" onSearchSubmit={() => setFilter('search', searchDraft.trim())}
        activeCount={[filters.major, filters.semester].filter(Boolean).length}
        chips={[
          ...(filters.search ? [{ name: 'search', text: `Search: ${filters.search}` }] : []),
          ...(filters.major ? [{ name: 'major', text: `Major: ${filters.major}` }] : []),
          ...(filters.semester ? [{ name: 'semester', text: `Semester ${filters.semester}` }] : [])
        ]}
        onRemoveChip={(name) => { if (name === 'search') setSearchDraft(''); setFilter(name, ''); }}
        onClearAll={clearFilters} canClear={filtersActive || Boolean(searchDraft)}
      >
        <FilterField id={`${ids}-term`} label="Term" active={false}>
          <select id={`${ids}-term`} value={termId} onChange={(event) => setTermId(event.target.value)} disabled={!terms.length}>
            {terms.map((term) => <option key={term.id} value={term.id}>{term.label}</option>)}
          </select>
        </FilterField>
        <FilterField id={`${ids}-major`} label="Major" active={Boolean(filters.major)}>
          <select id={`${ids}-major`} value={filters.major} onChange={(event) => setFilter('major', event.target.value)}>
            <option value="">All majors</option>
            {MAJORS.map((major) => <option key={major} value={major}>{major}</option>)}
          </select>
        </FilterField>
        <FilterField id={`${ids}-semester`} label="Semester" active={Boolean(filters.semester)}>
          <select id={`${ids}-semester`} value={filters.semester} onChange={(event) => setFilter('semester', event.target.value)}>
            <option value="">All semesters</option>
            {SEMESTERS.map((semester) => <option key={semester} value={semester}>{semester}</option>)}
          </select>
        </FilterField>
      </FilterBar>

      {termHasGroups && !loadingStudents && (
        <p className="tpl-summary">
          {total > students.length
            ? `Showing ${students.length} of ${total} students. Use the filters or search to narrow the list.`
            : `${total} student${total === 1 ? '' : 's'}`}
          {filtersActive && <button type="button" className="text-button tpl-clear" onClick={clearFilters}>Clear filters</button>}
        </p>
      )}

      {!termHasGroups ? (
        <div className="tpl-empty">
          <p><strong>{termName} has no standard groups yet.</strong></p>
          <p>Students can only be assigned to a group of the same term. Create groups on the Schedule Templates page, or choose another term.</p>
        </div>
      ) : !loadingStudents && students.length === 0 ? (
        <div className="tpl-empty">
          <p><strong>{filtersActive ? 'No students match these filters.' : 'No active normal students found.'}</strong></p>
          {filtersActive && <button type="button" className="secondary-button" onClick={clearFilters}>Clear filters</button>}
        </div>
      ) : (
        <div className="tpl-table-wrap" aria-busy={loadingStudents}>
          <table className="tpl-table">
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Major</th>
                <th scope="col">Semester</th>
                <th scope="col">Current group</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loadingStudents ? <TableSkeleton /> : students.map((student) => {
                const open = openId === student.id;
                const groups = open ? groupsFor(student) : [];
                const chosen = groups.find((group) => group.id === templateId);
                const hasGroup = Boolean(student.currentTemplateId);
                const panelId = `${ids}-panel-${student.id}`;
                return (
                  <React.Fragment key={student.id}>
                    <tr className={open ? 'is-active' : undefined}>
                      <td data-label="Student">
                        <span className="tpl-person">
                          <span className={`tpl-avatar${hasGroup ? ' is-assigned' : ''}`} aria-hidden="true">{initials(student.fullName)}</span>
                          <span><strong>{student.fullName}</strong><small>{student.studentId} · {student.email}</small></span>
                        </span>
                      </td>
                      <td data-label="Major">{student.major ?? '—'}</td>
                      <td data-label="Semester">{student.currentSemester ?? '—'}</td>
                      <td data-label="Current group">
                        {student.currentGroupNumber
                          ? <span className="tpl-status is-assigned">Group {student.currentGroupNumber}</span>
                          : <span className="tpl-status is-unassigned">Not assigned</span>}
                      </td>
                      <td data-label="Actions" className="tpl-cell-action">
                        <button
                          type="button"
                          className="secondary-button tpl-row-button"
                          ref={(node) => { if (node) rowButtons.current.set(student.id, node); }}
                          aria-expanded={open}
                          aria-controls={open ? panelId : undefined}
                          aria-label={`${hasGroup ? 'Reassign' : 'Assign'} ${student.fullName}`}
                          onClick={() => togglePicker(student)}
                        >
                          {hasGroup ? 'Reassign' : 'Assign'}
                        </button>
                      </td>
                    </tr>

                    {rowNotice?.studentId === student.id && !open && (
                      <tr className="tpl-message-row">
                        <td colSpan={5}>
                          <p className="tpl-row-message" role="status"><CheckCircle2 size={15} aria-hidden="true" /> {rowNotice.text}</p>
                        </td>
                      </tr>
                    )}

                    {open && (
                      <tr className="tpl-panel-row">
                        <td colSpan={5}>
                          <form className="tpl-panel" id={panelId} onSubmit={(event) => handleSubmit(event, student)} aria-label={`Choose a group for ${student.fullName}`}>
                            {groups.length === 0 ? (
                              <>
                                <p className="tpl-empty-inline" ref={pickerRef} tabIndex={-1}>
                                  There are no groups for {student.major} semester {student.currentSemester} in {termName}. Create one on the
                                  Schedule Templates page first.
                                </p>
                                <div className="tpl-actions">
                                  <button type="button" className="secondary-button" onClick={() => closePicker(student)}>Close</button>
                                </div>
                              </>
                            ) : (
                              <>
                                <label className="tpl-field tpl-panel-field">
                                  Group for {student.major} semester {student.currentSemester}
                                  <select ref={pickerRef} value={templateId} onChange={(event) => setTemplateId(event.target.value)} required disabled={busy}>
                                    <option value="">Select a group</option>
                                    {groups.map((group) => (
                                      <option key={group.id} value={group.id} disabled={group.id === student.currentTemplateId}>
                                        Group {group.groupNumber} · {group.assignedStudentCount} student{group.assignedStudentCount === 1 ? '' : 's'}
                                        {group.id === student.currentTemplateId ? ' (current)' : ''}
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                {chosen && (
                                  <div className="tpl-preview-pair">
                                  <ul className="tpl-preview" aria-label={`Schedule of group ${chosen.groupNumber}`}>
                                    {chosen.courses.map((course) => (
                                      <li key={course.offeringId}>
                                        <strong>{course.courseCode}</strong> {course.courseName}
                                        <small>{course.slots.map((slot) => `${TYPE_LABELS[slot.type]} ${slot.groupNumber}: ${slotTimes(slot)}`).join(' · ')}</small>
                                      </li>
                                    ))}
                                  </ul>
                                  <MiniWeek
                                    label={`Week of group ${chosen.groupNumber}`}
                                    sessions={chosen.courses.flatMap((course) => course.slots.map((slot, index) => ({
                                      key: `${course.offeringId}-${slot.type}-${slot.day}-${slot.startTime}-${index}`,
                                      day: slot.day, startTime: slot.startTime, endTime: slot.endTime, type: slot.type, code: course.courseCode
                                    })))}
                                  />
                                  </div>
                                )}

                                {panelError && <div className="notice error tpl-form-notice" role="alert">{panelError}</div>}

                                <div className="tpl-actions">
                                  <button className="primary-button" type="submit" disabled={busy || !templateId}>
                                    {busy ? (hasGroup ? 'Reassigning…' : 'Assigning…') : hasGroup ? 'Reassign student' : 'Assign student'}
                                  </button>
                                  <button type="button" className="secondary-button" onClick={() => closePicker(student)} disabled={busy}>Cancel</button>
                                  {!templateId && !busy && <p className="tpl-reason">Select a group first.</p>}
                                </div>
                              </>
                            )}
                          </form>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmMove
        move={move}
        returnFocusTo={confirmReturnRef}
        onCancel={() => setMove(null)}
        onConfirm={(confirmed) => { setMove(null); assign(confirmed.student, confirmed.group); }}
      />
    </section>
  );
}

export default AssignStudentGroup;
