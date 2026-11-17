import React, { useEffect, useId, useRef, useState } from 'react';
import { extraHoursRequest, listExtraHours } from '../../api/extraHours.js';
import OverviewDialog from '../advisingOverview/OverviewDialog.jsx';
import '../advisingOverview/advisingOverview.css';
import '../pageKit.css';
import './extraHours.css';
import SettlementPanel from '../extraHoursFinance/SettlementPanel.jsx';

const labels = {
  pending: 'Pending approval', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn',
  none: 'Not chosen', pay_now: 'Pay now', next_installment: 'Next university installment',
  not_available: 'Not available', awaiting_payment_choice: 'Awaiting Payment Choice', paid: 'Paid',
  deferred_to_next_installment: 'Deferred to Next Installment', failed: 'Failed', cancelled: 'Cancelled', refunded: 'Refunded', submitted: 'Submitted',
  // Settlement events added by Reqs 90-93.
  deferred: 'Added to next installment', payment_failed: 'Card payment failed', payment_cancelled: 'Card payment cancelled'
};
const money = value => new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 }).format(value);
const date = value => value ? new Date(value).toLocaleString() : '—';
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
    {!options ? <><p role="status">{error || 'Loading your students and courses…'}</p>{error && <button onClick={() => { setError(''); setRetry(value => value + 1); }}>Retry</button>}</> : <form onSubmit={event => submit(event, false)}>
      <fieldset disabled={busy} className="eh-fields"><legend>Request details</legend>
        <label htmlFor={`${id}-student`}>Advising student<select id={`${id}-student`} required value={studentId} onChange={event => change(setStudentId, event.target.value)}><option value="">Choose an assigned student</option>{options.students.map(item => <option key={item._id} value={item.student.studentId}>{item.student.studentId} — {item.fullName}</option>)}</select></label>
        <label htmlFor={`${id}-term`}>Academic term<select id={`${id}-term`} required value={termId} onChange={event => { change(setTermId, event.target.value); setCourseIds([]); }}><option value="">Choose a term</option>{options.terms.map(item => <option key={item._id} value={item._id}>{item.season} {item.academicYear}</option>)}</select></label>
        <label htmlFor={`${id}-courses`}>Requested courses (select one or more)<select id={`${id}-courses`} required multiple size="7" value={courseIds} onChange={event => change(setCourseIds, Array.from(event.target.selectedOptions, option => option.value))}>{courses.map(item => <option key={item._id} value={item._id}>{item.code} — {item.name} ({item.creditHours} hours)</option>)}</select></label>
        <p>Hold Command (Mac) or Ctrl (Windows) to select several courses.</p>
        <p>Selected course hours: {options.courses.filter(item => courseIds.includes(item._id)).reduce((sum, item) => sum + item.creditHours, 0)}</p>
        <label htmlFor={`${id}-hours`}>Requested credit hours<input id={`${id}-hours`} type="number" required min="1" max="34" step="1" value={requestedHours} onChange={event => change(setRequestedHours, event.target.value)} /></label>
        <button type="submit">{busy ? 'Checking…' : 'Check eligibility and price'}</button>
      </fieldset>
      {error && <p className="eh-error" role="alert">{error}</p>}
      {quote && <div className="eh-quote"><h3>Review before submitting</h3><Eligibility value={quote.eligibility} /><ItemTable request={quote} /><button type="button" disabled={busy} onClick={event => submit(event, true)}>{busy ? 'Submitting…' : 'Submit request to Coordinator'}</button></div>}
    </form>}
    {options && !options.students.length && <p>You have no active advising students assigned to you.</p>}
  </section>;
}

function Details({ request, role, busy, onAction, token, onSettled, focusSettlement }) {
  const id = useId();
  const [note, setNote] = useState('');
  const [decision, setDecision] = useState('approved');
  useEffect(() => { setNote(''); setDecision('approved'); }, [request._id]);
  return <section className="kit-panel eh-panel" aria-label="Extra-hours request details">
    <h2 tabIndex={-1} data-autofocus>{request.student?.fullName} — {request.studentNumber}</h2>
    <p>Requested by {request.requestedBy?.fullName} ({request.requestedBy?.email}) on {date(request.createdAt)}</p>
    <p>Term: {request.term?.season} {request.term?.academicYear}</p>
    <dl className="eh-facts"><div><dt>Coordinator decision</dt><dd>{labels[request.decision]}</dd></div><div><dt>Settlement choice</dt><dd>{labels[request.settlementOption]}</dd></div><div><dt>Settlement status</dt><dd>{labels[request.settlementStatus]}</dd></div></dl>
    {request.responseNote && <p><strong>Coordinator response:</strong> {request.responseNote} — {request.decidedBy?.fullName}, {date(request.decidedAt)}</p>}
    <ItemTable request={request} /><h3>Eligibility checks</h3><Eligibility value={request.eligibility} />
    {request.decision === 'approved' && <p>Approval confirms eligibility and cost. Extra hours become usable only after settlement is confirmed.</p>}
    {role === 'advising_student' && request.decision === 'approved' && <SettlementPanel token={token} requestId={request._id} onSettled={onSettled} scrollIntoView={focusSettlement} />}
    {role === 'coordinator' && request.decision === 'pending' && <form onSubmit={event => { event.preventDefault(); onAction('decision', { decision, note }); }}>
      <fieldset disabled={busy} className="eh-fields"><legend>Coordinator decision</legend>
        <label htmlFor={`${id}-decision`}>Decision<select id={`${id}-decision`} value={decision} onChange={event => setDecision(event.target.value)}><option value="approved">Approve</option><option value="rejected">Reject</option></select></label>
        <label htmlFor={`${id}-note`}><span>Response note <span className="eh-required" aria-hidden="true">*</span></span><textarea id={`${id}-note`} required maxLength="2000" value={note} onChange={event => setNote(event.target.value)} /></label>
        <button type="submit" disabled={!note.trim()}>Confirm decision</button>
      </fieldset>
    </form>}
    {role === 'advisor' && request.decision === 'pending' && <button disabled={busy} onClick={() => onAction('withdraw')}>Withdraw pending request</button>}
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
  return <div className="kit-page eh-page"><header><h1>Extra-hours requests</h1><p>{user.role === 'advising_student' ? 'Review your requested courses, Coordinator decisions and settlement history.' : 'Manage extra-hours requests and track their decisions and settlement status.'}</p></header>
    {user.role === 'advisor' && <CreateRequest token={token} onCreated={() => { setMessage('Request submitted to the Coordinator.'); setRevision(value => value + 1); }} />}
    <section className="kit-panel eh-panel"><h2>{user.role === 'advising_student' ? 'My requests' : 'Requests'}</h2>
      {user.role !== 'advising_student' && <form className="eh-filters" onSubmit={event => { event.preventDefault(); filter('studentId', studentSearch.trim()); }}><label htmlFor={`${id}-search`}>Student ID<input id={`${id}-search`} placeholder="61-1001" value={studentSearch} onChange={event => setStudentSearch(event.target.value)} /></label><button type="submit" disabled={busy}>Search</button></form>}
      <div className="eh-filters">
        {user.role === 'coordinator' && <label htmlFor={`${id}-advisor`}>Requesting Advisor<select id={`${id}-advisor`} value={filters.advisorId} onChange={event => filter('advisorId', event.target.value)}><option value="">All Advisors</option>{data?.advisors.map(advisor => <option key={advisor._id} value={advisor._id}>{advisor.fullName}</option>)}</select></label>}
        {[
          ['decision', 'Coordinator decision', ['pending', 'approved', 'rejected', 'withdrawn']],
          ['settlementOption', 'Settlement option', ['none', 'pay_now', 'next_installment']],
          ['settlementStatus', 'Settlement status', ['not_available', 'awaiting_payment_choice', 'paid', 'deferred_to_next_installment', 'failed', 'cancelled', 'refunded']]
        ].map(([key, label, values]) => <label key={key} htmlFor={`${id}-${key}`}>{label}<select id={`${id}-${key}`} value={filters[key]} onChange={event => filter(key, event.target.value)}><option value="">All</option>{values.map(value => <option key={value} value={value}>{labels[value]}</option>)}</select></label>)}
        <button type="button" disabled={busy} onClick={() => { setStudentSearch(''); setFilters({ studentId: '', advisorId: '', decision: '', settlementOption: '', settlementStatus: '', page: 1 }); }}>Clear filters</button>
        <button type="button" disabled={loading || busy} onClick={() => setRevision(value => value + 1)}>Refresh</button>
      </div>
      {loading ? <p role="status">Loading requests…</p> : data && <><p>{data.total} request{data.total === 1 ? '' : 's'}</p><div className="kit-table-wrap"><table className="kit-table"><thead><tr><th>Student</th><th>Advisor</th><th>Submitted</th><th>Hours / cost</th><th>Decision</th><th>Settlement</th><th>Details</th></tr></thead><tbody>
        {data.requests.map(request => <tr key={request._id}><td>{request.studentNumber}<small>{request.student?.fullName}</small></td><td>{request.requestedBy?.fullName}</td><td>{date(request.createdAt)}</td><td>{request.requestedHours} hours<small>{money(request.totalCost)}</small></td><td>{labels[request.decision]}</td><td>{labels[request.settlementStatus]}</td><td><div className="kit-row-actions" style={{ justifyContent: 'flex-start' }}>{user.role === 'advising_student' && request.decision === 'approved' && ['awaiting_payment_choice', 'failed', 'cancelled'].includes(request.settlementStatus) && <button className="ehf-primary" disabled={busy} aria-haspopup="dialog" onClick={event => { returnFocusTo.current = event.currentTarget; setError(''); setMessage(''); setFocusSettlement(true); setSelected(request); }}>{request.settlementStatus === 'awaiting_payment_choice' ? 'Pay or defer' : 'Retry payment'}</button>}<button disabled={busy} aria-haspopup="dialog" onClick={event => { returnFocusTo.current = event.currentTarget; setError(''); setMessage(''); setFocusSettlement(false); setSelected(request); }}>View request</button></div></td></tr>)}
        {!data.requests.length && <tr><td colSpan="7">No requests match these filters.</td></tr>}
      </tbody></table></div><div className="eh-filters"><button disabled={filters.page <= 1 || busy} onClick={() => filter('page', filters.page - 1)}>Previous</button><span>Page {filters.page}</span><button disabled={filters.page * data.limit >= data.total || busy} onClick={() => filter('page', filters.page + 1)}>Next</button></div></>}
    </section>
    {!selected && <>{message && <p role="status">{message}</p>}{error && <p className="eh-error" role="alert">{error}</p>}</>}
    <OverviewDialog open={Boolean(selected) && !loading} title="Extra-hours request" onClose={() => setSelected(null)} returnFocusTo={returnFocusTo} busy={busy}>
      <div className="eh-request-dialog">
        {selected && <Details request={selected} role={user.role} busy={busy} onAction={action} token={token} onSettled={refreshSelected} focusSettlement={focusSettlement} />}
        {message && <p role="status">{message}</p>}{error && <p className="eh-error" role="alert">{error}</p>}
      </div>
    </OverviewDialog>
  </div>;
}
