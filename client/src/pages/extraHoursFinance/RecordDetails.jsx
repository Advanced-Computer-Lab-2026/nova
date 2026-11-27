import React, { useEffect, useId, useState } from 'react';
import { getFinancialRecordDetails, reverseFinancialRecord } from '../../api/extraHoursFinance.js';
import { methodLabels, money, optionLabels, RecordStatus } from './financeFormat.jsx';
import { BusyButton, formatDateTime, Skeleton } from '../pageKit.jsx';

// Same date style as the rest of the staff pages (e.g. Schedule history): "27 Nov 2026, 20:09".
const dateTime = value => (value ? formatDateTime(value) : '-');
import './extraHoursFinance.css';
import './financeRecords.css';

const MAX_REASON = 500;
const settlementLabels = {
  not_available: 'Not available', awaiting_payment_choice: 'Awaiting payment choice', paid: 'Paid',
  deferred_to_next_installment: 'Deferred to next installment', failed: 'Failed', cancelled: 'Cancelled', refunded: 'Refunded'
};
const historyLabels = {
  submitted: 'Submitted', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn', paid: 'Paid', deferred: 'Deferred to next installment',
  payment_failed: 'Payment failed', payment_cancelled: 'Payment cancelled', refunded: 'Refunded to wallet', deferred_charge_cancelled: 'Deferred charge cancelled'
};
const label = (map, value) => map[value] ?? String(value ?? '').replaceAll('_', ' ');

// Req 101: everything about one extra-hours financial record. Req 102: refund a paid charge to the
// student's wallet or cancel an outstanding deferred charge, with a required reason.
export default function RecordDetails({ token, recordId, onChanged }) {
  const id = useId();
  const [details, setDetails] = useState(null);
  const [error, setError] = useState('');
  const [reversing, setReversing] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setDetails(null); setError(''); setMessage(''); setReversing(false); setReason('');
    getFinancialRecordDetails(token, recordId, controller.signal)
      .then(setDetails)
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [token, recordId]);

  if (error) return <div className="notice error" role="alert">{error} Close the details and open the record again, or press Refresh.</div>;
  if (!details) return <Skeleton lines={6} label="Loading record details" />;

  const { record, request, otherAttempts, reversal } = details;
  const isRefund = reversal.action === 'refund';

  async function submitReversal(event) {
    event.preventDefault();
    if (!reason.trim()) { setActionError('Write the reason first.'); return; }
    setBusy(true); setActionError('');
    try {
      const updated = await reverseFinancialRecord(token, recordId, reason.trim());
      setDetails(updated);
      setReversing(false); setReason('');
      const removed = updated.record.reversal?.removedCourses ?? [];
      setMessage(`${isRefund ? `${money(record.amount)} was refunded to the student's wallet` : 'The deferred charge was removed from the next installment'}. The extra hours were revoked${removed.length ? ` and ${removed.join(', ')} ${removed.length === 1 ? 'was' : 'were'} removed from the student's schedule` : ''}.`);
      onChanged?.();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="ehf-details fr-details">
    {message && <div className="notice success" role="status">{message}</div>}

    <section aria-labelledby={`${id}-record`}>
      <div className="ehf-details-heading"><h4 id={`${id}-record`}>Record</h4><RecordStatus status={record.status} /></div>
      <dl className="ehf-facts">
        <div><dt>Student</dt><dd>{record.student.fullName}<small className="ehf-sub-line">{record.student.studentId} · {record.student.email}</small></dd></div>
        <div><dt>Term</dt><dd>{record.term}</dd></div>
        <div><dt>Amount</dt><dd>{money(record.amount, record.currency)}</dd></div>
        <div><dt>Settlement option</dt><dd>{label(optionLabels, record.settlementOption)}</dd></div>
        {record.method && <div><dt>Payment method</dt><dd>{label(methodLabels, record.method)}{record.cardBrand ? ` (${record.cardBrand})` : ''}{record.method === 'gateway' ? `, attempt ${record.attempt}` : ''}</dd></div>}
        {record.transactionReference && <div><dt>Transaction reference</dt><dd className="ehf-mono">{record.transactionReference}</dd></div>}
        {record.gatewayTransactionId && <div><dt>Gateway transaction</dt><dd className="ehf-mono">{record.gatewayTransactionId}</dd></div>}
        {record.deferredChargeReference && <div><dt>Deferred-charge reference</dt><dd className="ehf-mono">{record.deferredChargeReference}</dd></div>}
        {record.installment && <div><dt>Installment</dt><dd>{record.installment.label}<small className="ehf-sub-line">Due {dateTime(record.installment.dueDate)}</small></dd></div>}
        {record.paidAt && <div><dt>Paid</dt><dd>{dateTime(record.paidAt)}</dd></div>}
        {record.confirmedAt && <div><dt>Deferral confirmed</dt><dd>{dateTime(record.confirmedAt)}</dd></div>}
        {record.failedAt && <div><dt>Failed</dt><dd>{dateTime(record.failedAt)}</dd></div>}
        {record.cancelledAt && <div><dt>Checkout cancelled</dt><dd>{dateTime(record.cancelledAt)}</dd></div>}
        {record.message && <div><dt>Gateway message</dt><dd>{record.message}</dd></div>}
        {record.walletTransaction && <div><dt>Wallet debit</dt><dd>{money(record.walletTransaction.amount)}<small className="ehf-sub-line">Balance after: {money(record.walletTransaction.balanceAfter)}</small></dd></div>}
      </dl>
    </section>

    {record.reversalRequest && <p role="status">Student requested a reversal on {dateTime(record.reversalRequest.at)}. Reason: {record.reversalRequest.reason}</p>}
    {record.reversal && <section className="ehf-notice is-warning" aria-label="Refund or cancellation">
      <div>
        <strong>{record.reversal.action === 'refunded' ? 'Refunded to the student\'s wallet' : 'Deferred charge cancelled'}</strong>
        <p>{dateTime(record.reversal.at)}{record.reversal.byName ? ` · ${record.reversal.byName}` : ''}</p>
        <p>Reason: {record.reversal.reason}</p>
        {record.reversalWalletTransaction && <p>Wallet credit {money(record.reversalWalletTransaction.amount)}, balance after {money(record.reversalWalletTransaction.balanceAfter)}.</p>}
        {record.reversal.removedCourses?.length > 0 && <p>Removed from the schedule: {record.reversal.removedCourses.join(', ')}</p>}
      </div>
    </section>}

    <section aria-labelledby={`${id}-request`}>
      <div className="ehf-details-heading"><h4 id={`${id}-request`}>Extra-hours request</h4><span className="ehf-mono">{request.id}</span></div>
      <div className="kit-table-wrap"><table className="kit-table">
        <thead><tr><th>Course</th><th className="is-num">Hours</th><th className="is-num">Price / hour</th><th className="is-num">Subtotal</th></tr></thead>
        <tbody>{request.items.map(item => <tr key={item.code}>
          <td>{item.code} {item.name}{item.repeated && <small>Repeated course</small>}</td>
          <td className="is-num">{item.creditHours}</td>
          <td className="is-num">{money(item.pricePerHour, request.currency)}</td>
          <td className="is-num">{money(item.subtotal, request.currency)}</td>
        </tr>)}</tbody>
        <tfoot><tr><th>Total</th><th className="is-num">{request.requestedHours}</th><th /><th className="is-num">{money(request.totalCost, request.currency)}</th></tr></tfoot>
      </table></div>
      <dl className="ehf-facts">
        <div><dt>Requested by</dt><dd>{request.requestedBy?.fullName ?? '-'}<small className="ehf-sub-line">{dateTime(request.submittedAt)}</small></dd></div>
        <div><dt>Coordinator decision</dt><dd>{label({ approved: 'Approved', rejected: 'Rejected', pending: 'Pending', withdrawn: 'Withdrawn' }, request.decision)}{request.decidedBy ? ` by ${request.decidedBy}` : ''}</dd></div>
        <div><dt>Settlement status</dt><dd>{label(settlementLabels, request.settlementStatus)}</dd></div>
        <div><dt>Extra hours</dt><dd>{request.hoursActive ? 'Active' : 'Not active'}</dd></div>
      </dl>
    </section>

    {otherAttempts.length > 0 && <section aria-labelledby={`${id}-attempts`}>
      <h4 id={`${id}-attempts`}>Other settlement attempts for this request</h4>
      <ul className="ehf-list">{otherAttempts.map(attempt => <li key={attempt.id}>
        <RecordStatus status={attempt.status} /> {label(optionLabels, attempt.settlementOption)}{attempt.method ? ` · ${label(methodLabels, attempt.method)}` : ''} · {money(attempt.amount)} · {dateTime(attempt.date)}{attempt.reference ? <span className="ehf-mono"> · {attempt.reference}</span> : null}
      </li>)}</ul>
    </section>}

    {request.history.length > 0 && <section aria-labelledby={`${id}-history`}>
      <h4 id={`${id}-history`}>Request history</h4>
      <ol className="ehf-timeline">{request.history.map((event, index) => <li key={`${event.action}-${index}`}>
        <strong>{label(historyLabels, event.action)}</strong>
        <span>{dateTime(event.at)}{event.actor ? ` · ${event.actor}` : ''}</span>
        {event.note && <p>{event.note}</p>}
      </li>)}</ol>
    </section>}

    {reversal.action && <section className="ehf-reversal fr-reversal" aria-labelledby={`${id}-reversal`}>
      <h4 id={`${id}-reversal`}>{isRefund ? 'Refund this payment' : 'Cancel this deferred charge'}</h4>
      {!reversal.allowed ? <p className="ehf-sub">{reversal.reason}</p> : !reversing ? <>
        <p className="ehf-sub">
          {isRefund ? `${money(record.amount)} goes back to the student's wallet.` : 'The charge is removed from the next installment. The wallet is not credited.'}
          {' '}The extra hours are revoked{reversal.coursesToRemove?.length ? ` and ${reversal.coursesToRemove.join(', ')} ${reversal.coursesToRemove.length === 1 ? 'is' : 'are'} removed from the student's ${reversal.scheduleStatus === 'ready_for_student_review' ? 'review-ready' : 'draft'} schedule` : ''}.
        </p>
        <div><button type="button" className="danger-button" onClick={() => { setReversing(true); setActionError(''); }}>{isRefund ? 'Refund to wallet' : 'Cancel deferred charge'}</button></div>
      </> : <form onSubmit={submitReversal} className="ehf-reversal-form">
        <label htmlFor={`${id}-reason`}>Reason <span aria-hidden="true">*</span></label>
        <textarea id={`${id}-reason`} rows={3} maxLength={MAX_REASON} value={reason} required autoFocus
          onChange={event => { setReason(event.target.value); if (actionError) setActionError(''); }}
          placeholder="e.g. The student dropped CSEN 401 before the term started." aria-describedby={`${id}-count`} />
        <small id={`${id}-count`} className="ehf-sub">{reason.length} / {MAX_REASON}</small>
        {actionError && <p className="kit-field-error" role="alert">{actionError}</p>}
        <div className="ehf-reversal-actions">
          <button type="button" className="secondary-button" onClick={() => { setReversing(false); setActionError(''); }} disabled={busy}>Keep it</button>
          <BusyButton type="submit" className="danger-button" busy={busy} busyLabel="Working…">{isRefund ? `Refund ${money(record.amount)}` : 'Cancel the charge'}</BusyButton>
        </div>
      </form>}
    </section>}
  </div>;
}
