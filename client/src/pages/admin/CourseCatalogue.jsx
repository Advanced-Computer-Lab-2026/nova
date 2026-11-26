import { useCallback, useEffect, useMemo, useState } from 'react';
import { createCourse, deleteCourse, getCourse, getCourses, importCourses, updateCourse } from '../../api/courses.js';
import { ConfirmDialog, EmptyState, FieldError, Skeleton } from '../pageKit.jsx';
import { CountUp } from '../../theme/nebulaMotion.jsx';
import './CourseCatalogue.css';

const COURSE_TYPES = ['core', 'elective', 'huma'];
// Sentence-case labels for the stored course types (HUMA stays an abbreviation).
const TYPE_LABELS = { core: 'Core', elective: 'Elective', huma: 'HUMA' };
const FACULTY_MAJOR_VALUES = ['CSEN', 'DMET'];
const SEASONS = ['winter', 'spring', 'summer'];
const SEMESTERS = Array.from({ length: 10 }, (_, index) => index + 1);
const EMPTY_FORM = {
  code: '', name: '', creditHours: '', courseType: 'core', facultyOrMajor: [],
  recommendedSemester: '1', offeringSeasons: [], prerequisites: []
};

// The form's two checks (same messages as before), each shown under its own field.
const FACULTY_ERROR = 'Choose CSEN, DMET, or both as the faculty/major values.';
const SEASON_ERROR = 'Choose at least one offering season.';

const normalizeFacultyMajor = (value) => {
  const normalized = String(value).trim().toUpperCase();
  return normalized === 'CS' || normalized === 'MET' ? 'CSEN' : normalized;
};

function friendlyError(error) {
  if (error.status === 401) return 'Your session has expired. Sign in again to continue.';
  if (error.status === 403) return 'Administrator access is required for course catalogue management.';
  const validation = Array.isArray(error.details) ? error.details.filter(item => typeof item === 'string') : [];
  return [error.message || 'The request could not be completed. Please try again.', ...validation].join(' ');
}

function CourseForm({ initial, courses, courseId, busy, onCancel, onSubmit }) {
  const [form, setForm] = useState(initial);
  const [fieldError, setFieldError] = useState('');

  function toggle(field, value) {
    setForm(current => ({
      ...current,
      [field]: current[field].includes(value)
        ? current[field].filter(item => item !== value)
        : [...current[field], value]
    }));
  }

  async function submit(event) {
    event.preventDefault();
    const facultyOrMajor = [...new Set(form.facultyOrMajor.map(normalizeFacultyMajor))];
    if (!facultyOrMajor.length || facultyOrMajor.some(value => !FACULTY_MAJOR_VALUES.includes(value))) {
      setFieldError(FACULTY_ERROR);
      return;
    }
    if (!form.offeringSeasons.length) {
      setFieldError(SEASON_ERROR);
      return;
    }
    setFieldError('');
    await onSubmit({
      code: form.code.trim(), name: form.name.trim(),
      creditHours: Number(form.creditHours), courseType: form.courseType,
      facultyOrMajor, recommendedSemester: Number(form.recommendedSemester),
      offeringSeasons: form.offeringSeasons, prerequisites: form.prerequisites
    });
  }

  return <form className="catalogue-form" onSubmit={submit}>
    <div className="catalogue-form-grid">
      <label>Course code<input value={form.code} required maxLength={24} onChange={e => setForm({ ...form, code: e.target.value })} placeholder="CSEN401" /></label>
      <label>Course name<input value={form.name} required onChange={e => setForm({ ...form, name: e.target.value })} /></label>
      <label>Credit hours<input type="number" min="0" step="1" value={form.creditHours} required onChange={e => setForm({ ...form, creditHours: e.target.value })} /></label>
      <label>Course type<select value={form.courseType} onChange={e => setForm({ ...form, courseType: e.target.value })}>{COURSE_TYPES.map(type => <option key={type} value={type}>{TYPE_LABELS[type]}</option>)}</select></label>
      <label>Recommended semester<select value={form.recommendedSemester} onChange={e => setForm({ ...form, recommendedSemester: e.target.value })}>{SEMESTERS.map(n => <option key={n} value={n}>Semester {n}</option>)}</select></label>
      <div className="catalogue-multiselect-field"><span className="catalogue-field-label">Faculty / major(s)</span><details className={fieldError === FACULTY_ERROR ? "catalogue-multiselect is-invalid" : "catalogue-multiselect"}>
        <summary aria-label="Choose faculty or major" aria-describedby={fieldError === FACULTY_ERROR ? "catalogue-faculty-error" : undefined}>{form.facultyOrMajor.length ? <span className="catalogue-selected-values">{FACULTY_MAJOR_VALUES.filter(value => form.facultyOrMajor.includes(value)).map(value => <span className="catalogue-selected-chip" key={value}>{value}</span>)}</span> : <span className="catalogue-placeholder">Select faculty / major</span>}<span className="catalogue-chevron" aria-hidden="true">▾</span></summary>
        <div className="catalogue-multiselect-menu">{FACULTY_MAJOR_VALUES.map(value => <label key={value}><input type="checkbox" aria-invalid={fieldError === FACULTY_ERROR ? true : undefined} checked={form.facultyOrMajor.includes(value)} onChange={() => { toggle('facultyOrMajor', value); setFieldError(''); }} /><span>{value}</span></label>)}</div>
      </details><small>Choose CSEN, DMET, or both.</small><FieldError id="catalogue-faculty-error" message={fieldError === FACULTY_ERROR ? fieldError : ""} /></div>
    </div>
    <fieldset className="catalogue-options"><legend>Offering seasons</legend><div className="catalogue-checks">{SEASONS.map(season => <label key={season}><input type="checkbox" aria-invalid={fieldError === SEASON_ERROR ? true : undefined} aria-describedby={fieldError === SEASON_ERROR ? "catalogue-season-error" : undefined} checked={form.offeringSeasons.includes(season)} onChange={() => toggle('offeringSeasons', season)} />{season}</label>)}</div><FieldError id="catalogue-season-error" message={fieldError === SEASON_ERROR ? fieldError : ""} /></fieldset>
    <fieldset className="catalogue-options"><legend>Prerequisites</legend>
      {courses.filter(course => course._id !== courseId).length ? <div className="catalogue-prerequisites">{courses.filter(course => course._id !== courseId).map(course => <label key={course._id}><input type="checkbox" checked={form.prerequisites.includes(course._id)} onChange={() => toggle('prerequisites', course._id)} /><span><strong>{course.code}</strong> {course.name}</span></label>)}</div> : <p className="catalogue-muted">No other courses are available to select.</p>}
    </fieldset>
    <div className="catalogue-actions"><button type="button" className="catalogue-button is-secondary" onClick={onCancel} disabled={busy}>Cancel</button><button className="catalogue-button is-primary" type="submit" disabled={busy}>{busy ? 'Saving course…' : 'Save course'}</button></div>
  </form>;
}

export default function CourseCatalogue({ session, initialView = 'catalogue', onViewChange }) {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [view, setView] = useState(initialView);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [importErrors, setImportErrors] = useState([]);
  const [importMessage, setImportMessage] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  // CSV drop zone: glows while a file is dragged over it.
  const [dragging, setDragging] = useState(false);

  // Same steps as choosing a file with the picker.
  function chooseFile(nextFile) {
    setFile(nextFile || null); setImportErrors([]); setImportResult(null); setImportMessage('');
  }

  const changeView = (next) => { setNotice(''); setError(''); setView(next); onViewChange?.(next); };
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getCourses(session.token);
      setCourses(result.data || []);
    } catch (fetchError) {
      setError(friendlyError(fetchError));
    } finally {
      setLoading(false);
    }
  }, [session.token]);

  useEffect(() => { refresh(); }, [refresh]);

  const filtered = useMemo(() => courses.filter(course => {
    const text = `${course.code} ${course.name} ${(course.facultyOrMajor || []).map(normalizeFacultyMajor).join(' ')}`.toLowerCase();
    return text.includes(query.trim().toLowerCase()) && (!typeFilter || course.courseType === typeFilter);
  }), [courses, query, typeFilter]);
  const courseNames = useMemo(() => new Map(courses.map(course => [course._id, course.code])), [courses]);

  async function openDetails(course, destination = 'details') {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await getCourse(session.token, course._id);
      setSelected(result.data);
      changeView(destination);
      return true;
    } catch (fetchError) { setError(friendlyError(fetchError)); return false; }
    finally { setBusy(false); }
  }

  async function prepareDelete(course) {
    if (await openDetails(course, 'details')) setConfirmDelete(true);
  }

  async function saveCourse(payload) {
    setBusy(true); setError(''); setNotice('');
    try {
      if (view === 'edit' && selected) {
        const result = await updateCourse(session.token, selected._id, payload);
        await refresh(); setSelected(result.data); changeView('details'); setNotice('Course updated successfully.');
      } else {
        const result = await createCourse(session.token, payload);
        await refresh(); setSelected(result.data); changeView('details'); setNotice('Course created successfully.');
      }
    } catch (submitError) { setError(friendlyError(submitError)); }
    finally { setBusy(false); }
  }

  async function removeCourse() {
    if (!selected) return;
    setBusy(true); setError('');
    try {
      await deleteCourse(session.token, selected._id);
      await refresh(); setSelected(null); setConfirmDelete(false); changeView('catalogue'); setNotice('Course deleted successfully.');
    } catch (deleteError) { setError(friendlyError(deleteError)); }
    finally { setBusy(false); }
  }

  async function submitImport(event) {
    event.preventDefault();
    if (!file) return;
    setBusy(true); setImportErrors([]); setImportResult(null); setImportMessage('');
    try {
      const result = await importCourses(session.token, file);
      setImportResult(result.data); await refresh();
    } catch (uploadError) {
      setImportMessage(friendlyError(uploadError));
      setImportErrors(Array.isArray(uploadError.details) ? uploadError.details : []);
    } finally { setBusy(false); }
  }

  const selectedCourseForm = selected ? {
    code: selected.code, name: selected.name, creditHours: String(selected.creditHours),
    courseType: selected.courseType, facultyOrMajor: [...new Set((selected.facultyOrMajor || []).map(normalizeFacultyMajor))],
    recommendedSemester: String(selected.recommendedSemester), offeringSeasons: selected.offeringSeasons || [],
    prerequisites: (selected.prerequisites || []).map(item => typeof item === 'string' ? item : item._id)
  } : { ...EMPTY_FORM };

  return <section className="catalogue-page">
      <header className="catalogue-header"><div><p className="catalogue-eyebrow">Administrator · Course management</p><h1>{view === 'catalogue' ? 'Course catalogue' : view === 'details' ? 'Course details' : view === 'create' ? 'Create course' : view === 'edit' ? 'Edit course' : 'Import courses from CSV'}</h1><p>Manage the catalogue used to build course offerings and student schedules.</p></div>{view === 'catalogue' && <div className="catalogue-actions"><button className="catalogue-button is-secondary" onClick={() => changeView('import')}>Import CSV</button><button className="catalogue-button is-primary" onClick={() => { setSelected(null); changeView('create'); }}>Create course</button></div>}</header>
    {notice && <div className="catalogue-alert is-success" role="status">{notice}</div>}
    {error && <div className="catalogue-alert is-error" role="alert"><span>{error}</span><button className="catalogue-link" onClick={() => { setError(''); if (view === 'catalogue') refresh(); }}>Retry</button></div>}

    {view === 'catalogue' && <>
      <div className="catalogue-toolbar"><label className="catalogue-search"><span className="sr-only">Search courses</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by course code, name, faculty or major" /></label><label className="catalogue-type-filter"><span>Type</span><select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}><option value="">All types</option>{COURSE_TYPES.map(type => <option key={type} value={type}>{TYPE_LABELS[type]}</option>)}</select></label></div>
      {loading ? <div className="catalogue-state" role="status"><Skeleton rows lines={6} label="Loading courses…" /><p>Loading courses…</p></div> : filtered.length === 0 ? <div className="catalogue-state"><EmptyState title={courses.length ? 'No courses match your search.' : 'No courses found.'}>{courses.length ? 'Try changing the search or filter.' : 'Create a course or import a CSV to begin.'}</EmptyState></div> : <div className="catalogue-table-wrap"><table className="catalogue-table"><thead><tr><th>Course</th><th>Type</th><th className="catalogue-num">Credits</th><th>Faculty / major</th><th className="catalogue-num">Semester</th><th>Offering seasons</th><th>Prerequisites</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{filtered.map(course => <tr key={course._id}><td className="catalogue-course-cell"><strong>{course.code}</strong><span>{course.name}</span></td><td data-label="Type"><span className="catalogue-badge">{TYPE_LABELS[course.courseType] ?? course.courseType}</span></td><td data-label="Credits" className="catalogue-num">{course.creditHours}</td><td data-label="Faculty / major">{(course.facultyOrMajor || []).map(normalizeFacultyMajor).join(', ')}</td><td data-label="Semester" className="catalogue-num">{course.recommendedSemester}</td><td data-label="Offering seasons" className="catalogue-seasons">{(course.offeringSeasons || []).join(', ')}</td><td data-label="Prerequisites">{(course.prerequisites || []).map(id => courseNames.get(typeof id === 'string' ? id : id._id) || 'Unknown course').join(', ') || '—'}</td><td className="catalogue-actions-cell"><div className="catalogue-row-actions"><button className="catalogue-link" onClick={() => openDetails(course)} disabled={busy}>View</button><button className="catalogue-link" onClick={() => openDetails(course, 'edit')} disabled={busy}>Edit</button><button className="catalogue-link is-delete" onClick={() => prepareDelete(course)} disabled={busy}>Delete</button></div></td></tr>)}</tbody></table></div>}
      {courses.length > 0 && <p className="catalogue-count">Showing {filtered.length} of {courses.length} courses</p>}
    </>}

    {(view === 'create' || view === 'edit') && <><button className="catalogue-back" onClick={() => changeView(view === 'edit' ? 'details' : 'catalogue')}>← Back</button><article className="catalogue-panel"><p className="catalogue-muted">Course records use the catalogue values for types, seasons, majors and prerequisites.</p><CourseForm key={`${view}-${selected?._id || 'new'}`} initial={selectedCourseForm} courses={courses} courseId={selected?._id} busy={busy} onCancel={() => changeView(view === 'edit' ? 'details' : 'catalogue')} onSubmit={saveCourse} /></article></>}

    {view === 'details' && selected && <><button className="catalogue-back" onClick={() => changeView('catalogue')}>← Back to catalogue</button><article className="catalogue-panel"><div className="catalogue-detail-heading"><div><span className="catalogue-badge">{TYPE_LABELS[selected.courseType] ?? selected.courseType}</span><h2>{selected.code} · {selected.name}</h2></div><div className="catalogue-actions"><button className="catalogue-button is-secondary" onClick={() => changeView('edit')}>Edit course</button><button className="catalogue-button is-danger" onClick={() => setConfirmDelete(true)}>Delete</button></div></div><dl className="catalogue-details"><dt>Credit hours</dt><dd>{selected.creditHours}</dd><dt>Faculty / major</dt><dd>{(selected.facultyOrMajor || []).map(normalizeFacultyMajor).join(', ')}</dd><dt>Recommended semester</dt><dd>{selected.recommendedSemester}</dd><dt>Offering seasons</dt><dd>{(selected.offeringSeasons || []).join(', ')}</dd><dt>Prerequisites</dt><dd>{(selected.prerequisites || []).map(item => typeof item === 'string' ? courseNames.get(item) || 'Unknown course' : `${item.code} · ${item.name}`).join(', ') || 'None'}</dd></dl>{/* Shared confirm dialog (same texts and handlers). */}{confirmDelete && <ConfirmDialog title="Delete this course?" confirmLabel="Delete course" busyLabel="Deleting…" busy={busy} onConfirm={removeCourse} onCancel={() => setConfirmDelete(false)}>Are you sure you want to delete <strong>{selected.code} · {selected.name}</strong>?</ConfirmDialog>}</article></>}

    {view === 'import' && <><button className="catalogue-back" onClick={() => changeView('catalogue')}>← Back to catalogue</button><div className="catalogue-import-grid"><article className="catalogue-panel"><h2>Choose a CSV file</h2><p className="catalogue-muted">CSV files up to 5 MB. The server validates the complete file before importing anything.</p><form onSubmit={submitImport}><label
        className={`catalogue-file${dragging ? ' is-dragging' : ''}${file ? ' has-file' : ''}`}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
        onDrop={e => { e.preventDefault(); setDragging(false); chooseFile(e.dataTransfer.files?.[0]); }}
      ><svg className="catalogue-file-icon" width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 15V4m0 0-4 4m4-4 4 4" /><path d="M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" /></svg><span>{file ? file.name : 'Choose a CSV file'}</span><small>{file ? 'Ready to import' : 'or drag and drop it here'}</small><input type="file" accept=".csv,text/csv" onChange={e => chooseFile(e.target.files?.[0])} /></label>{file && <button type="button" className="catalogue-link" onClick={() => setFile(null)}>Remove file</button>}<div className="catalogue-actions"><button className="catalogue-button is-secondary" type="button" onClick={() => changeView('catalogue')}>Cancel</button><button className="catalogue-button is-primary" type="submit" disabled={!file || busy}>{busy ? 'Importing courses…' : 'Import courses'}</button></div></form></article><article className="catalogue-panel"><h2>Expected CSV format</h2><p className="catalogue-muted">Use this exact header row. Separate multiple faculty/major, seasons, and prerequisite course codes with a vertical bar (<code>|</code>).</p><pre className="catalogue-code">courseCode,name,creditHours,courseType,facultyOrMajor,recommendedSemester,offeringSeasons,prerequisites</pre><pre className="catalogue-code">CSEN401,Advanced AI,3,core,CSEN,8,winter|spring,CSEN301|CSEN302</pre></article></div>
      {importMessage && <div className="catalogue-alert is-error" role="alert"><strong>CSV import failed</strong><p>{importMessage}</p><p>No courses were imported.</p>{importErrors.map((item, index) => <div className="catalogue-row-error" key={`${item.row}-${index}`}><strong>{item.row === 1 ? 'Header' : `Row ${item.row}`}</strong><ul>{(item.errors || []).map((message, i) => <li key={i}>{message}</li>)}</ul></div>)}</div>}
      {importResult && <div className="catalogue-alert is-success" role="status"><strong>Courses imported successfully.</strong><div className="catalogue-import-counts"><span>Created: <CountUp value={importResult.created} /></span><span>Updated: <CountUp value={importResult.updated} /></span><span>Total: <CountUp value={importResult.total} /></span></div><button className="catalogue-link" onClick={() => changeView('catalogue')}>Return to catalogue</button></div>}
    </>}
  </section>;
}
