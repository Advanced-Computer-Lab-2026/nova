import React, { useEffect, useId, useRef, useState } from 'react';
import { extraHoursRequest, listExtraHours } from '../../api/extraHours.js';
import { ConfirmDialog, EmptyState, FieldError, Skeleton } from '../pageKit.jsx';
import { FilterBar, FilterField } from '../../AdvisorStudents.jsx';
import '../advisingOverview/advisingOverview.css';
import '../pageKit.css';
import './extraHours.css';
import SettlementPanel from '../extraHoursFinance/SettlementPanel.jsx';
import { dateTime } from '../extraHoursFinance/financeFormat.jsx';

const labels = {
  pending: 'Pending approval', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn',
  none: 'Not chosen', pay_now: 'Pay now', next_installment: 'Next university installment',
  not_available: 'Not available', awaiting_payment_choice: 'Awaiting payment choice', paid: 'Paid',
  deferred_to_next_installment: 'Deferred to next installment', failed: 'Failed', cancelled: 'Cancelled', refunded: 'Refunded', submitted: 'Submitted',
  // Settlement events added by Reqs 90-93.
  deferred: 'Added to next installment', payment_failed: 'Card payment failed', payment_cancelled: 'Card payment cancelled'
};
// The list filters: [filter key, label, values]. Same keys and values as before.
const FILTER_FIELDS = [
  ['decision', 'Coordinator decision', ['pending', 'approved', 'rejected', 'withdrawn']],
  ['settlementOption', 'Settlement option', ['none', 'pay_now', 'next_installment']],
  ['settlementStatus', 'Settlement status', ['not_available', 'awaiting_payment_choice', 'paid', 'deferred_to_next_installment', 'failed', 'cancelled', 'refunded']]
];
const money = value => new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 }).format(value);
// Same date format as My payments and the receipts (e.g. "Nov 27, 2026, 11:44 AM").
const date = dateTime;
function ItemTable({ request }) {
  return <div className="kit-table-wrap"><table className="kit-table"><caption className="eh-caption">Requested courses and itemized cost</caption>
    <thead><tr><th>Course</th><th>Type</th><th>Credit hours</th><th>Price / hour</th><th>Subtotal</th></tr></thead>
    <tbody>{request.items.map(item => <tr key={item.course}><td>{item.code}<small>{item.name}</small></td><td>{item.repeated ? 'Repeated' : 'New'}</td><td>{item.creditHours}</td><td>{money(item.pricePerHour)}</td><td>{money(item.subtotal)}</td></tr>)}</tbody>
    <tfoot><tr><th colSpan="2">Total</th><td>{request.requestedHours}</td><td /><th>{money(request.totalCost)}</th></tr></tfoot>
  </table></div>;
}
function Eligibility({ value }) {
  return <dl className="eh-facts">
    <div><dt>Probation</dt><dd>{value.onProbation ? 'Yes' : 'No'}</dd></div>
    <div><dt>Graduating within one year</dt><dd>{value.graduatingWithinOneYear ? 'Yes' : 'No'}</dd></div>
    <div><dt>Standard allowance</dt><dd>{value.standardHours} hours</dd></div>
    <div><dt>Current scheduled load</dt><dd>{value.scheduledHours} hours</dd></div>
    <div><dt>Load including requested courses</dt><dd>{value.totalHours} / {value.maximumHours} hours maximum</dd></div>
    <div><dt>Graduation evidence</dt><dd>{value.graduationEvidence}</dd></div>
    <div><dt>Eligibility last checked</dt><dd>{date(value.checkedAt)}</dd></div>
  </dl>;
}

// Texts of the short confirmations (shared pageKit ConfirmDialog). Confirm only runs the action that
// the button ran before; Cancel or Esc does nothing.
const CONFIRM_COPY = {
  approved: { title: 'Approve this request?', text: 'Your response note is saved with the decision.', confirmLabel: 'Approve', tone: 'primary' },
  rejected: { title: 'Reject this request?', text: 'Your response note is saved with the decision.', confirmLabel: 'Reject', tone: 'danger' },
  withdraw: { title: 'Withdraw this request?', text: 'It will no longer be pending for the Coordinator.', confirmLabel: 'Withdraw request', tone: 'danger' }
};

function CreateRequest({ token, onCreated }) {
  const id = useId();
  const [options, setOptions] = useState(null);
  const [studentId, setStudentId] = useState('');
  const [termId, setTermId] = useState('');
  const [courseIds, setCourseIds] = useState([]);
  const [requestedHours, setRequestedHours] = useState('');
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  // Shown under the course list when no course is checked (checked before the same submit as before).
  const [courseError, setCourseError] = useState('');
  const courseListRef = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    extraHoursRequest(token, '/options', { signal: controller.signal }).then(setOptions).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [token, retry]);
  const term = options?.terms.find(item => item._id === termId);
  const courses = options?.courses.filter(item => !term || item.offeringSeasons.includes(term.season)) ?? [];
  function change(setter, value) { setter(value); setQuote(null); setError(''); }
  async function submit(event, create) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      const result = await extraHoursRequest(token, create ? '' : '/preview', { method: 'POST', body: { studentId, termId, courseIds, requestedHours: Number(requestedHours) } });
      if (create) { setQuote(null); setCourseIds([]); setRequestedHours(''); onCreated(result.request); }
      else setQuote(result.quote);
    } catch (err) { setError(err.message); setQuote(null); }
    finally { setBusy(false); }
  }
  return <section className="kit-panel eh-panel"><h2>Request extra hours</h2>
    <p>Select the courses being requested and their total credit hours. Repeated courses cost EGP 1,000 per hour; new courses cost EGP 800 per hour.</p>
    {!options ? <><p role="status">{error || 'Loading your students and courses…'}</p>{error && <button onClick={() => { setError(''); setRetry(value => value + 1); }}>Retry</button>}</> : <form onSubmit={event => {
      if (!courseIds.length) {
        event.preventDefault();
        setCourseError('Choose at least one course');
        (courseListRef.current?.querySelector('input') ?? courseListRef.current)?.focus();
        return;
      }
      submit(event, false);
    }}>
      <fieldset disabled={busy} className="eh-fields"><legend>Request details</legend>
        <label htmlFor={`${id}-student`}>Advising student<select id={`${id}-student`} required value={studentId} onChange={event => change(setStudentId, event.target.value)}><option value="">Choose an assigned student</option>{options.students.map(item => <option key={item._id} value={item.student.studentId}>{item.student.studentId} — {item.fullName}</option>)}</select></label>
        <label htmlFor={`${id}-term`}>Academic term<select id={`${id}-term`} required value={termId} onChange={event => { change(setTermId, event.target.value); setCourseIds([]); }}><option value="">Choose a term</option>{options.terms.map(item => <option key={item._id} value={item._id}>{item.season} {item.academicYear}</option>)}</select></label>
        {/* A checkbox list instead of a Ctrl+click multi-select. courseIds stays in list order (like
            the select's selected options) and at least one course is required, as before. */}
        <fieldset className="eh-course-list" ref={courseListRef} tabIndex={-1} aria-describedby={courseError ? `${id}-courses-error` : undefined}>
          <legend>Requested courses (select one or more)</legend>
          {courses.length ? courses.map(item => <label key={item._id} className="eh-course-option">
            <input
              type="checkbox" value={item._id} checked={courseIds.includes(item._id)} aria-invalid={courseError ? true : undefined}
              onChange={event => { setCourseError(''); change(setCourseIds, courses.filter(course => (course._id === item._id ? event.target.checked : courseIds.includes(course._id))).map(course => course._id)); }}
            />
            <span><strong>{item.code}</strong> {item.name}</span>
            <span className="eh-course-hours">{item.creditHours} hours</span>
          </label>) : <p className="eh-course-empty">No courses are listed for this term.</p>}
          <FieldError id={`${id}-courses-error`} message={courseError} />
        </fieldset>
        <p>Selected course hours: {options.courses.filter(item => courseIds.includes(item._id)).reduce((sum, item) => sum + item.creditHours, 0)}</p>
        <label htmlFor={`${id}-hours`}>Requested credit hours<input id={`${id}-hours`} type="number" required min="1" max="34" step="1" value={requestedHours} onChange={event => change(setRequestedHours, event.target.value)} /></label>
        {/* The area's main action until a price is shown; then "Submit request" becomes the main one. */}
        <button type="submit" className={quote ? undefined : 'primary-button'}>{busy ? 'Checking…' : 'Check eligibility and price'}</button>
      </fieldset>
      {error && <p className="eh-error" role="alert">{error}</p>}
      {quote && <div className="eh-quote"><h3>Review before submitting</h3><Eligibility value={quote.eligibility} /><ItemTable request={quote} /><button type="button" className="primary-button" disabled={busy} onClick={event => submit(event, true)}>{busy ? 'Submitting…' : 'Submit request to Coordinator'}</button></div>}
    </form>}
    {options && !options.students.length && <p>You have no active advising students assigned to you.</p>}
  </section>;
}

function Details({ request, role, busy, onAction, token, onSettled, focusSettlement }) {
  const id = useId();
  const [note, setNote] = useState('');
  const [decision, setDecision] = useState('approved');
  useEffect(() => { setNote(''); setDecision('approved'); }, [request._id]);
  // Which confirmation is open: 'approved' | 'rejected' | 'withdraw' | null.
  const [confirming, setConfirming] = useState(null);
  const decisionFormRef = useRef(null);
  function confirmAction() {
    const chosen = confirming;
    setConfirming(null);
    // Approve / Reject submit the same decision form as before (same handler, same { decision, note }).
    if (chosen === 'approved' || chosen === 'rejected') decisionFormRef.current?.requestSubmit();
    else if (chosen === 'withdraw') onAction('withdraw');
  }
  return <section className="kit-panel eh-panel" aria-label="Extra-hours request details">
    <h2 tabIndex={-1} data-autofocus>{request.student?.fullName} — {request.studentNumber}</h2>
    <p>Requested by {request.requestedBy?.fullName} ({request.requestedBy?.email}) on {date(request.createdAt)}</p>
    <p>Term: {request.term?.season} {request.term?.academicYear}</p>
    <dl className="eh-facts"><div><dt>Coordinator decision</dt><dd>{labels[request.decision]}</dd></div><div><dt>Settlement choice</dt><dd>{labels[request.settlementOption]}</dd></div><div><dt>Settlement status</dt><dd>{labels[request.settlementStatus]}</dd></div></dl>
    {request.responseNote && <p><strong>Coordinator response:</strong> {request.responseNote} — {request.decidedBy?.fullName}, {date(request.decidedAt)}</p>}
    <ItemTable request={request} /><h3>Eligibility checks</h3><Eligibility value={request.eligibility} />
    {request.decision === 'approved' && <p>Active approved requests count toward your schedule’s credit-hour limit.</p>}
    {role === 'advising_student' && request.decision === 'approved' && <SettlementPanel token={token} requestId={request._id} onSettled={onSettled} scrollIntoView={focusSettlement} />}
    {role === 'coordinator' && request.decision === 'pending' && <form ref={decisionFormRef} onSubmit={event => { event.preventDefault(); onAction('decision', { decision, note }); }}>
      <fieldset disabled={busy} className="eh-fields"><legend>Coordinator decision</legend>
        <label htmlFor={`${id}-note`}><span>Response note <span className="eh-required" aria-hidden="true">*</span></span><textarea id={`${id}-note`} required maxLength="2000" value={note} onChange={event => setNote(event.target.value)} /></label>
        {/* Reject (danger) and Approve (primary), the same size; each asks for confirmation first. */}
        <div className="eh-decision-actions">
          <button type="button" className="danger-button" disabled={!note.trim()} onClick={() => { setDecision('rejected'); setConfirming('rejected'); }}>Reject</button>
          <button type="button" className="primary-button" disabled={!note.trim()} onClick={() => { setDecision('approved'); setConfirming('approved'); }}>Approve</button>
        </div>
      </fieldset>
    </form>}
    {role === 'advisor' && request.decision === 'pending' && <button type="button" className="danger-button" disabled={busy} onClick={() => setConfirming('withdraw')}>Withdraw pending request</button>}
    {confirming && <ConfirmDialog title={CONFIRM_COPY[confirming].title} confirmLabel={CONFIRM_COPY[confirming].confirmLabel} busyLabel="Saving…" busy={busy} tone={CONFIRM_COPY[confirming].tone} onConfirm={confirmAction} onCancel={() => setConfirming(null)}>{CONFIRM_COPY[confirming].text}</ConfirmDialog>}
    <h3>Status and decision history</h3>
    <ol className="eh-history">{request.history.map((event, index) => <li key={index}><strong>{labels[event.action] || event.action}</strong> — {event.actor?.fullName || 'Staff'} — {date(event.occurredAt)}<p>{labels[event.decision]} · {labels[event.settlementStatus]}{event.note ? ` · ${event.note}` : ''}</p></li>)}</ol>
  </section>;
}

export default function ExtraHours({ session }) {
  const { token, user } = session;
  const id = useId();
  const [filters, setFilters] = useState({ studentId: '', advisorId: '', decision: '', settlementOption: '', settlementStatus: '', page: 1 });
  const [studentSearch, setStudentSearch] = useState('');
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [revision, setRevision] = useState(0);
  const returnFocusTo = useRef(null);
  // Reqs 90-93: "Pay or defer" opens the request at its payment panel.
  const [focusSettlement, setFocusSettlement] = useState(false);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(''); setSelected(null);
    listExtraHours(token, filters, controller.signal).then(result => { if (!controller.signal.aborted) setData(result); }).catch(err => { if (!controller.signal.aborted) setError(err.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, filters, revision]);
  function filter(key, value) { setFilters(previous => ({ ...previous, [key]: value, page: key === 'page' ? value : 1 })); }
  // The same reset the "Clear filters" button always did (also offered by the empty state).
  function clearFilters() { setStudentSearch(''); setFilters({ studentId: '', advisorId: '', decision: '', settlementOption: '', settlementStatus: '', page: 1 }); }
  const filterActive = Boolean(filters.studentId || filters.advisorId || filters.decision || filters.settlementOption || filters.settlementStatus);
  // The active filters as chips. Removing one sets it back to "All" with the same filter() call.
  const chips = [
    filters.studentId && { name: 'studentId', text: `Student ID: ${filters.studentId}` },
    filters.advisorId && { name: 'advisorId', text: `Advisor: ${data?.advisors?.find(advisor => advisor._id === filters.advisorId)?.fullName ?? 'Selected advisor'}` },
    ...FILTER_FIELDS.filter(([key]) => filters[key]).map(([key, label]) => ({ name: key, text: `${label}: ${labels[filters[key]] ?? filters[key]}` }))
  ].filter(Boolean);
  function removeChip(name) {
    if (name === 'studentId') setStudentSearch('');
    filter(name, '');
  }
  // Empty list: explain why and what to do next (only mention filters when one is active).
  const emptyCopy = filterActive
    ? { title: 'No requests match these filters.', text: 'Change or clear the filters to see more requests.' }
    : user.role === 'advising_student'
      ? { title: 'You have no extra-hours requests yet.', text: 'Your advisor creates a request when you need more credit hours than your allowance.' }
      : user.role === 'advisor'
        ? { title: 'No extra-hours requests yet.', text: 'Use “Request extra hours” above to send one to the Coordinator.' }
        : { title: 'No extra-hours requests yet.', text: 'Requests that advisors send appear here.' };
  async function action(path, body) {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await extraHoursRequest(token, `/${selected._id}/${path}`, { method: 'PATCH', body });
      setSelected(result.request);
      setData(previous => {
        const matches = ['decision', 'settlementOption', 'settlementStatus'].every(key => !filters[key] || result.request[key] === filters[key]);
        return { ...previous, total: previous.total - (matches ? 0 : 1), requests: previous.requests.flatMap(item => item._id !== result.request._id ? [item] : matches ? [result.request] : []) };
      });
      setMessage(path === 'withdraw' ? 'Request withdrawn.' : 'Coordinator decision saved.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  // Reqs 90-93: after the student settles a request, show its new status here and in the list.
  async function refreshSelected() {
    try {
      const { request } = await extraHoursRequest(token, `/${selected._id}`);
      setSelected(request);
      setData(previous => previous && { ...previous, requests: previous.requests.map(item => (item._id === request._id ? request : item)) });
    } catch { /* the list refresh button still works */ }
  }
  // The request details show as a full view in the page (no modal), under the same condition the
  // dialog used. The list and the request form stay mounted (only hidden), so nothing typed is lost.
  const showDetails = Boolean(selected) && !loading;
  // Number of pages, from the same total and page size the Next button already uses.
  const totalPages = data?.limit ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const detailRef = useRef(null);
  useEffect(() => {
    if (!showDetails) return;
    detailRef.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    detailRef.current?.querySelector('[data-autofocus]')?.focus({ preventScroll: true });
  }, [showDetails, selected?._id]);
  // "← Back to requests": what closing the dialog did (same state change, focus back to the row button).
  function backToRequests() {
    setSelected(null);
    requestAnimationFrame(() => returnFocusTo.current?.focus());
  }
  return <div className="kit-page eh-page"><header><h1>Extra-hours requests</h1><p>{user.role === 'advising_student' ? 'Review your requested courses, Coordinator decisions and settlement history.' : 'Manage extra-hours requests and track their decisions and settlement status.'}</p></header>
    <div className="eh-list-view" hidden={showDetails}>
    {user.role === 'advisor' && <CreateRequest token={token} onCreated={() => { setMessage('Request submitted to the Coordinator.'); setRevision(value => value + 1); }} />}
    <section className="kit-panel eh-panel" aria-label="Requests">{/* The page title already names the list; no second heading. */}
      {/* One "Filters (n)" button with the same filters (same state, same filter() calls, same
          request params); active filters as removable chips with "Clear all". */}
      <FilterBar
        id={`${id}-filters`} label="Search and filters" panelTitle="Filter extra-hours requests"
        {...(user.role !== 'advising_student' ? {
          searchLabel: 'Student ID', searchValue: studentSearch, onSearchChange: setStudentSearch,
          onSearchSubmit: () => filter('studentId', studentSearch.trim()), searchPlaceholder: 'Student ID, e.g. 61-1001'
        } : {})}
        activeCount={chips.filter(chip => chip.name !== 'studentId').length} chips={chips} onRemoveChip={removeChip}
        onClearAll={clearFilters} canClear={filterActive || Boolean(studentSearch)}
        toolbarActions={<button type="button" className="secondary-button eh-refresh" title="Reload the list" disabled={loading || busy} onClick={() => setRevision(value => value + 1)}>Refresh</button>}
      >
        {user.role === 'coordinator' && <FilterField id={`${id}-advisorId`} label="Requesting advisor" active={Boolean(filters.advisorId)}><select id={`${id}-advisorId`} value={filters.advisorId} onChange={event => filter('advisorId', event.target.value)}><option value="">All advisors</option>{data?.advisors.map(advisor => <option key={advisor._id} value={advisor._id}>{advisor.fullName}</option>)}</select></FilterField>}
        {FILTER_FIELDS.map(([key, label, values]) => <FilterField key={key} id={`${id}-${key}`} label={label} active={Boolean(filters[key])}><select id={`${id}-${key}`} value={filters[key]} onChange={event => filter(key, event.target.value)}><option value="">All</option>{values.map(value => <option key={value} value={value}>{labels[value]}</option>)}</select></FilterField>)}
      </FilterBar>
      {loading ? <Skeleton rows lines={5} label="Loading requests…" /> : data && <><p className="eh-count">{data.total} request{data.total === 1 ? '' : 's'}</p>{!data.requests.length ? <EmptyState title={emptyCopy.title} action={filterActive ? <button type="button" disabled={busy} onClick={clearFilters}>Clear filters</button> : null}>{emptyCopy.text}</EmptyState> : <div className="kit-table-wrap eh-list-wrap"><table className="kit-table eh-list-table"><thead><tr><th>Student</th><th>Advisor</th><th>Submitted</th><th>Hours / cost</th><th>Decision</th><th>Settlement</th><th>Details</th></tr></thead><tbody>
        {data.requests.map(request => <tr key={request._id}><td data-label="Student">{request.studentNumber}<small>{request.student?.fullName}</small></td><td data-label="Advisor">{request.requestedBy?.fullName}</td><td data-label="Submitted">{date(request.createdAt)}</td><td data-label="Hours / cost">{request.requestedHours} hours<small>{money(request.totalCost)}</small></td><td data-label="Decision">{labels[request.decision]}</td><td data-label="Settlement">{labels[request.settlementStatus]}</td><td data-label="Details" className="eh-actions-cell"><div className="kit-row-actions eh-row-actions" style={{ justifyContent: 'flex-start' }}>{user.role === 'advising_student' && request.decision === 'approved' && ['awaiting_payment_choice', 'failed', 'cancelled'].includes(request.settlementStatus) && <button className="primary-button eh-pay-button" disabled={busy} onClick={event => { returnFocusTo.current = event.currentTarget; setError(''); setMessage(''); setFocusSettlement(true); setSelected(request); }}>{request.settlementStatus === 'awaiting_payment_choice' ? 'Pay or defer' : 'Retry payment'}</button>}<button disabled={busy} onClick={event => { returnFocusTo.current = event.currentTarget; setError(''); setMessage(''); setFocusSettlement(false); setSelected(request); }}>View request</button></div></td></tr>)}
      </tbody></table></div>}{(totalPages > 1 || filters.page > 1) && <div className="eh-pager"><button type="button" disabled={filters.page <= 1 || busy} onClick={() => filter('page', filters.page - 1)}>Previous</button><span>Page {filters.page} of {totalPages}</span><button type="button" disabled={filters.page * data.limit >= data.total || busy} onClick={() => filter('page', filters.page + 1)}>Next</button></div>}</>}
    </section>
    {!selected && <>{message && <p role="status">{message}</p>}{error && <p className="eh-error" role="alert">{error}</p>}</>}
    </div>
    {showDetails && <div className="eh-detail-view" ref={detailRef}>
      <button type="button" className="kit-back" onClick={backToRequests} disabled={busy}>← Back to requests</button>
      <Details request={selected} role={user.role} busy={busy} onAction={action} token={token} onSettled={refreshSelected} focusSettlement={focusSettlement} />
      {message && <p role="status">{message}</p>}{error && <p className="eh-error" role="alert">{error}</p>}
    </div>}
  </div>;
}
