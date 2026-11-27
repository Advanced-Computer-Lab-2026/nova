import React, { useEffect, useRef, useState } from 'react';
import { requestFinancialReversal, getPaymentResult, goToCheckout, listMyFinancialRecords, startGatewayPayment } from '../../api/extraHoursFinance.js';
import OverviewDialog from '../advisingOverview/OverviewDialog.jsx';
import SettlementDocument from './SettlementDocument.jsx';
import { dateOnly, dateTime, documentLabel, timeOnly, methodLabels, money, optionLabels, RecordStatus } from './financeFormat.jsx';
import '../advisingOverview/advisingOverview.css';
import '../pageKit.css';
import '../extraHours/extraHours.css';
import './extraHoursFinance.css';

// Req 97: the Advising Student's extra-hours payment and deferred-charge history, with each
// record's settlement option and status. Also the page the payment gateway returns to.
export const RETURN_PARAM = 'extraHoursPayment';

function ReturnNotice({ token, recordId, onDismiss, onViewDocument, onNavigate, onChanged }) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getPaymentResult(token, recordId, controller.signal)
      .then(result => { setRecord(result.record); onChanged(); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [token, recordId, onChanged]);

  async function retry() {
    setBusy(true); setError('');
    try { goToCheckout((await startGatewayPayment(token, record.requestId)).checkoutPath); }
    catch (err) { setError(err.message); setBusy(false); }
  }

  if (error) return <div className="ehf-notice is-warning" role="alert"><span className="ehf-notice-icon" aria-hidden="true"><span>!</span></span><p><strong>We could not load the payment result</strong>{error}</p></div>;
  if (!record) return <p role="status">Checking your payment…</p>;
  if (record.status === 'paid') {
    return <div className="ehf-notice is-success ehf-reveal" role="status">
      <span className="ehf-notice-icon" aria-hidden="true"><span>✓</span></span>
      <div><p><strong>Payment successful: {money(record.amount)}</strong>Transaction {record.transactionReference}. Your extra hours are now active.</p>
        <div className="ehf-notice-actions">
          <button type="button" className="ehf-primary" onClick={() => onViewDocument(record)}>View receipt</button>
          <button type="button" onClick={onDismiss}>Dismiss</button>
        </div></div>
    </div>;
  }
  if (record.status === 'pending') {
    return <div className="ehf-notice is-info" role="status"><span className="ehf-notice-icon" aria-hidden="true"><span>i</span></span>
      <div><p><strong>Your card payment is not finished yet</strong>The checkout is still open. Return to it to complete the payment.</p>
        <div className="ehf-notice-actions"><button type="button" className="ehf-primary" onClick={() => goToCheckout(`/sandbox-gateway/checkout/${record.gatewaySessionId}`)}>Return to checkout</button></div></div>
    </div>;
  }
  return <div className="ehf-notice is-warning ehf-reveal" role="status">
    <span className="ehf-notice-icon" aria-hidden="true"><span>!</span></span>
    <div><p><strong>{record.status === 'failed' ? 'Your card payment failed' : 'Your card payment was cancelled'}</strong>{record.message ? `${record.message} ` : ''}Nothing was charged. Your request is still waiting to be settled.</p>
      <div className="ehf-notice-actions">
        <button type="button" className="ehf-primary" onClick={retry} disabled={busy}>{busy ? 'Opening checkout…' : 'Retry card payment'}</button>
        <button type="button" onClick={() => onNavigate?.('extra-hours')} disabled={busy}>Choose another option</button>
        <button type="button" onClick={onDismiss} disabled={busy}>Dismiss</button>
      </div></div>
  </div>;
}

export default function MyPayments({ session, onNavigate }) {
  const { token } = session;
  const [records, setRecords] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [returnRecordId, setReturnRecordId] = useState(() => new URLSearchParams(window.location.search).get(RETURN_PARAM));
  const [requestId, setRequestId] = useState(null);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  async function submitReversal(event) {
    event.preventDefault();
    setSending(true);
    setError('');
    try {
      await requestFinancialReversal(token, requestId, reason.trim());
      setRequestId(null);
      setReason('');
      setRevision(value => value + 1);
    } catch (err) { setError(err.message); }
    finally { setSending(false); }
  }
  const [documentRecord, setDocumentRecord] = useState(null);
  const returnFocusTo = useRef(null);

  useEffect(() => {
    // The gateway's return link is used once; keep the address bar clean afterwards.
    if (returnRecordId) window.history.replaceState(null, '', window.location.pathname);
  }, [returnRecordId]);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    listMyFinancialRecords(token, controller.signal)
      .then(result => setRecords(result.records))
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [token, revision]);

  const refresh = React.useCallback(() => setRevision(value => value + 1), []);
  const paidTotal = records?.filter(record => record.status === 'paid').reduce((sum, record) => sum + record.amount, 0) ?? 0;
  const outstanding = records?.filter(record => record.status === 'outstanding') ?? [];
  const outstandingTotal = outstanding.reduce((sum, record) => sum + record.amount, 0);

  function openDocument(record, event) {
    returnFocusTo.current = event?.currentTarget ?? null;
    setDocumentRecord(record);
  }

  return <div className="kit-page ehf-page">
    <header className="kit-header">
      <div>
        <h1>My payments</h1>
        <p className="kit-hint">Payments and installment deferrals for your approved extra credit hours. Open a receipt or confirmation to view or download it.</p>
      </div>
      <div className="kit-header-actions">
        {records?.length > 0 && <button type="button" onClick={() => onNavigate?.('extra-hours')}>Go to my extra-hours requests</button>}
        <button type="button" onClick={refresh} disabled={!records && !error}>Refresh</button>
      </div>
    </header>

    {returnRecordId && <ReturnNotice token={token} recordId={returnRecordId} onDismiss={() => setReturnRecordId(null)} onViewDocument={record => openDocument(record)} onNavigate={onNavigate} onChanged={refresh} />}

    {error && <p className="eh-error" role="alert">{error}</p>}
    {!records && !error && <p role="status">Loading your payments…</p>}

    {records && <>
      <div className="ehf-summary">
        <div className="ehf-stat"><p>Paid</p><strong>{money(paidTotal)}</strong><small>{records.filter(record => record.status === 'paid').length} payment{records.filter(record => record.status === 'paid').length === 1 ? '' : 's'}</small></div>
        <div className="ehf-stat"><p>Added to installments</p><strong>{money(outstandingTotal)}</strong><small>{outstanding.length ? `Next due ${dateOnly(outstanding.map(record => record.installment?.dueDate).sort()[0])}` : 'Nothing outstanding'}</small></div>
      </div>

      <section className="kit-card" aria-labelledby="ehf-history-title">
        <div className="kit-card-heading"><h2 id="ehf-history-title">Payment and deferred-charge history</h2></div>
        {records.length === 0 ? <div className="ehf-empty">
          <strong>No payments yet</strong>
          When a Coordinator approves one of your extra-hours requests, settle it from your extra-hours requests and it will appear here.
          <div className="kit-actions" style={{ justifyContent: 'center' }}><button type="button" className="ehf-primary" onClick={() => onNavigate?.('extra-hours')}>Go to my extra-hours requests</button></div>
        </div> : <div className="kit-table-wrap"><table className="kit-table ehf-cards-on-phone">
          <caption className="visually-hidden">Your extra-hours payments and deferred charges, newest first</caption>
          <thead><tr><th>Date</th><th>Request</th><th className="is-num">Amount</th><th>Settlement option</th><th>Reference</th><th>Status</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
          <tbody>{records.map(record => <tr key={record.id}>
            <td data-label="Date" className="is-nowrap">{dateOnly(record.date)}<small>{timeOnly(record.date)}</small></td>
            <td data-label="Request">{record.term}<small>{record.requestedHours} extra hours</small></td>
            <td data-label="Amount" className="is-num">{money(record.amount)}</td>
            <td data-label="Settlement option">{optionLabels[record.settlementOption]}<small>{record.settlementOption === 'next_installment' ? record.installment?.label : `${methodLabels[record.method]}${record.method === 'gateway' ? `, attempt ${record.attempt}` : ''}`}</small></td>
            <td data-label="Reference">{record.reference ? <span className="ehf-mono">{record.reference}</span> : <small>{record.message ?? 'No reference'}</small>}</td>
            <td data-label="Status"><RecordStatus status={record.status} /></td>
            <td data-label="Actions"><div className="kit-row-actions">
              {record.hasDocument && (record.reversalRequest ? <span>Reversal requested</span>
                : <button type="button" disabled={sending} onClick={() => { setRequestId(record.id); setReason(''); }}>Request {record.status === 'paid' ? 'refund' : 'charge cancellation'}</button>)}
              {requestId === record.id && <form onSubmit={submitReversal}>
                <label>Reason <input required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>
                <button disabled={sending || !reason.trim()}>Send request</button>
                <button type="button" disabled={sending} onClick={() => setRequestId(null)}>Cancel</button>
              </form>}
              {record.hasDocument && <button type="button" aria-haspopup="dialog" onClick={event => openDocument(record, event)}>View {documentLabel(record)}</button>}
              {record.status === 'pending' && <button type="button" onClick={() => goToCheckout(`/sandbox-gateway/checkout/${record.gatewaySessionId}`)}>Return to checkout</button>}
            </div></td>
          </tr>)}</tbody>
        </table></div>}
      </section>
    </>}

    <OverviewDialog open={Boolean(documentRecord)} title={documentRecord?.status === 'outstanding' ? 'Deferred-payment confirmation' : 'Payment receipt'} onClose={() => setDocumentRecord(null)} returnFocusTo={returnFocusTo}>
      <div className="ehf-dialog">{documentRecord && <SettlementDocument token={token} recordId={documentRecord.id} />}</div>
    </OverviewDialog>
  </div>;
}
