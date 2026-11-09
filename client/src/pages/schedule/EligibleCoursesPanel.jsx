import React, { useEffect, useState } from 'react';
import { getEligibleCourses, getEligibilityTerms } from '../../api/eligibleCourses.js';
import './eligibleCourses.css';
const termName = (t) => `${t.season.charAt(0).toUpperCase()}${t.season.slice(1)} ${t.academicYear}`;
export default function EligibleCoursesPanel({ token }) {
 const [terms, setTerms] = useState([]), [termId, setTermId] = useState(''), [studentId, setStudentId] = useState('');
 const [result, setResult] = useState(null), [loadingTerms, setLoadingTerms] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
 useEffect(() => { let cancelled = false; getEligibilityTerms(token).then(({ terms: all }) => { if (!cancelled) { setTerms(all); if (all.length) setTermId(String(all[0]._id)); } }).catch((e) => { if (!cancelled) setError(e.message); }).finally(() => { if (!cancelled) setLoadingTerms(false); }); return () => { cancelled = true; }; }, [token]);
 async function submit(event) { event.preventDefault(); setBusy(true); setError(''); setResult(null); try { setResult(await getEligibleCourses(token, studentId.trim(), termId)); } catch (e) { setError(e.message || 'Eligible courses could not be loaded. Check your connection and try again.'); } finally { setBusy(false); } }
 return <section className="eligible-courses-panel" aria-labelledby="eligible-courses-title">
  <h2 id="eligible-courses-title">Other eligible courses</h2>
  <p className="section-hint">View courses an advising student may take in a selected term. This read-only check does not create a schedule or assign courses.</p>
  <form className="eligible-courses-form" onSubmit={submit}>
   <label>Student ID<input value={studentId} onChange={(e) => { setStudentId(e.target.value); setResult(null); }} placeholder="e.g. 61-1001" required /></label>
   <label>Academic term<select value={termId} onChange={(e) => { setTermId(e.target.value); setResult(null); }} disabled={loadingTerms || !terms.length} required>{terms.map((t) => <option key={t._id} value={t._id}>{termName(t)}</option>)}</select></label>
   <button className="primary-button" type="submit" disabled={busy || loadingTerms || !termId}>{busy ? <><span className="inline-spinner" aria-hidden="true" /> Checking…</> : 'View eligible courses'}</button>
  </form>
  {loadingTerms && <p className="empty-state" role="status">Loading academic terms…</p>}
  {!loadingTerms && !terms.length && <p className="empty-state">No academic terms are available.</p>}
  {error && <div className="notice error schedule-notice" role="alert">{error}</div>}
  {busy && <p className="empty-state" role="status">Checking academic history and published offerings…</p>}
  {result && <div className="eligible-courses-results" aria-live="polite"><p className="eligible-courses-summary">{result.student.fullName} · {result.student.studentId} · {termName(result.term)}</p>
   {!result.courses.length ? <p className="empty-state">No other eligible courses were found for this student and term.</p> : <ul className="eligible-courses-list">{result.courses.map((c) => <li key={c.offeringId}><div><strong>{c.code}</strong><span>{c.name}</span></div><p>{c.creditHours} credit hours · {c.courseType} · Recommended semester {c.recommendedSemester}</p><p>Prerequisites: {c.prerequisites.length ? c.prerequisites.map((p) => p.code || p.name).join(', ') : 'None'}</p></li>)}</ul>}
  </div>}
 </section>;
}
