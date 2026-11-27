import React, { useEffect, useState } from 'react';
import { getEligibleCourses, getEligibleOfferingSlots, getEligibilityTerms } from '../../api/eligibleCourses.js';
import { SeatBar } from './ScheduleSlotAssignment.jsx';
import { Expand } from '../../theme/nebulaMotion.jsx';
import './eligibleCourses.css';

const TYPE_LABELS = { core: 'Core', elective: 'Elective', huma: 'HUMA' };

const termName = (term) => `${term.season.charAt(0).toUpperCase()}${term.season.slice(1)} ${term.academicYear}`;
const slotTypes = ['lecture', 'tutorial', 'lab'];

export default function EligibleCoursesPanel({ token, refreshKey = 0 }) {
 const [terms, setTerms] = useState([]), [termId, setTermId] = useState(''), [studentId, setStudentId] = useState('');
 const [result, setResult] = useState(null), [selectedOfferingId, setSelectedOfferingId] = useState('');
 const [slotResult, setSlotResult] = useState(null), [loadingTerms, setLoadingTerms] = useState(true), [busy, setBusy] = useState(false);
 const [loadingSlots, setLoadingSlots] = useState(false), [error, setError] = useState(''), [slotError, setSlotError] = useState('');
 const [open, setOpen] = useState(true);

 useEffect(() => {
  let cancelled = false;
  getEligibilityTerms(token)
   .then(({ terms: all }) => { if (!cancelled) { setTerms(all); if (all.length) setTermId(String(all[0]._id)); } })
   .catch((e) => { if (!cancelled) setError(e.message); })
   .finally(() => { if (!cancelled) setLoadingTerms(false); });
  return () => { cancelled = true; };
 }, [token]);

 useEffect(() => {
  if (!result || !selectedOfferingId || !studentId.trim() || !termId) {
   setSlotResult(null);
   setSlotError('');
   setLoadingSlots(false);
   return undefined;
  }

  let cancelled = false;
  setLoadingSlots(true);
  setSlotResult(null);
  setSlotError('');
  getEligibleOfferingSlots(token, studentId.trim(), termId, selectedOfferingId)
   .then((details) => { if (!cancelled) setSlotResult(details); })
   .catch((e) => { if (!cancelled) setSlotError(e.message || 'Course slots could not be loaded. Please try again.'); })
   .finally(() => { if (!cancelled) setLoadingSlots(false); });
  return () => { cancelled = true; };
 }, [token, result, selectedOfferingId, studentId, termId, refreshKey]);

 async function submit(event) {
  event.preventDefault();
  setBusy(true);
  setError('');
  setResult(null);
  setSelectedOfferingId('');
  setSlotResult(null);
  setSlotError('');
  try { setResult(await getEligibleCourses(token, studentId.trim(), termId)); }
  catch (e) { setError(e.message || 'Eligible courses could not be loaded. Please try again.'); }
  finally { setBusy(false); }
 }

 function changeStudent(value) {
  setStudentId(value);
  setResult(null);
  setSelectedOfferingId('');
 }

 function changeTerm(value) {
  setTermId(value);
  setResult(null);
  setSelectedOfferingId('');
 }

 const selectedCourse = result?.courses.find((course) => course.offeringId === selectedOfferingId);

 return <section className="eligible-courses-panel ec-panel" aria-labelledby="eligible-courses-title">
  <header className="ec-add-head">
   <div>
    <h2 id="eligible-courses-title">Other eligible courses</h2>
    <p className="section-hint">View an advising student’s eligible courses and the lecture, tutorial and lab groups available in the selected term. This is read-only.</p>
   </div>
   <button type="button" className="secondary-button ec-add-toggle" aria-expanded={open} aria-controls="other-eligible-courses-body" onClick={() => setOpen((value) => !value)}>{open ? 'Hide courses' : 'Show courses'}</button>
  </header>
  <Expand open={open}>
  <div id="other-eligible-courses-body">
  <form className="eligible-courses-form" onSubmit={submit}>
   <label>Student ID<input value={studentId} onChange={(e) => changeStudent(e.target.value)} placeholder="e.g. 61-1001" required /></label>
   <label>Academic term<select value={termId} onChange={(e) => changeTerm(e.target.value)} disabled={loadingTerms || !terms.length} required>{terms.map((term) => <option key={term._id} value={term._id}>{termName(term)}</option>)}</select></label>
   <button className="primary-button" type="submit" disabled={busy || loadingTerms || !termId}>{busy ? <><span className="inline-spinner" aria-hidden="true" /> Checking…</> : 'View eligible courses'}</button>
  </form>
  {loadingTerms && <p className="empty-state" role="status">Loading academic terms…</p>}
  {!loadingTerms && !terms.length && <p className="empty-state">No academic terms are available.</p>}
  {error && <div className="notice error schedule-notice" role="alert">{error}</div>}
  {busy && <p className="empty-state" role="status">Checking academic history and published offerings…</p>}
  {result && <div className="eligible-courses-results" aria-live="polite">
   <p className="eligible-courses-summary">{result.student.fullName} · {result.student.studentId} · {termName(result.term)}</p>
   {!result.courses.length ? <p className="empty-state">No other eligible courses were found for this student and term.</p> : <>
    {/* Course cards with credit pills; picking one does what the old dropdown did. */}
    <fieldset className="eligible-course-select ec-cards">
     <legend>Choose a course</legend>
     {result.courses.map((course) => {
      const checked = selectedOfferingId === course.offeringId;
      return <label key={course.offeringId} className={checked ? 'ec-card is-selected' : 'ec-card'}>
       <input type="radio" name="eligible-course" value={course.offeringId} checked={checked} onChange={(e) => setSelectedOfferingId(e.target.value)} />
       <span className="ec-card-code">{course.code}</span>
       <span className="ec-card-name">{course.name}</span>
       <span className="ec-card-pills">
        <span className="ec-pill is-credit">{course.creditHours} credit hours</span>
        {course.courseType && <span className="ec-pill">{TYPE_LABELS[course.courseType] ?? course.courseType}</span>}
       </span>
      </label>;
     })}
    </fieldset>
    {selectedCourse && <p className="eligible-courses-summary">{selectedCourse.code} · {selectedCourse.name}</p>}
    {loadingSlots && <p className="empty-state" role="status"><span className="inline-spinner" aria-hidden="true" /> Loading lecture, tutorial and lab slots…</p>}
    {slotError && <div className="notice error schedule-notice" role="alert">{slotError}</div>}
    {slotResult && <div className="eligible-slot-results" aria-live="polite">
     {slotTypes.map((type) => {
      const slots = slotResult.offering.slots.filter((slot) => slot.type === type);
      return <section className={`eligible-slot-type is-${type}`} key={type} aria-labelledby={`eligible-slots-${type}`}>
       <h3 id={`eligible-slots-${type}`}>{type.charAt(0).toUpperCase()}{type.slice(1)}</h3>
       {slots.length ? <ul className="eligible-slot-list">{slots.map((slot) => <li key={slot.slotId}>
        <strong>Group {slot.groupNumber}</strong>
        <span>{slot.day} · {slot.startTime}–{slot.endTime}</span>
        <span>Room {slot.room}</span>
        <SeatBar remaining={slot.remainingCapacity} maximum={slot.maximumCapacity} />
        <span className={slot.remainingCapacity === 0 ? 'eligible-slot-capacity is-full' : 'eligible-slot-capacity'}>{slot.remainingCapacity} seats remaining{slot.remainingCapacity <= 0 && <span className="sp-full-tag">Full</span>}</span>
       </li>)}</ul> : <p className="eligible-slot-empty">No {type} groups are listed for this offering.</p>}
      </section>;
     })}
    </div>}
   </>}
  </div>}
  </div>
  </Expand>
 </section>;
}
