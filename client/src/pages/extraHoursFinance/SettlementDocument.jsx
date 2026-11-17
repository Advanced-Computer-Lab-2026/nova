import React, { useEffect, useState } from 'react';
import { downloadSettlementDocument, getSettlementDocument } from '../../api/extraHoursFinance.js';
import { dateOnly, dateTime, money } from './financeFormat.jsx';
import './extraHoursFinance.css';

// Req 94: a paid receipt or a deferred-payment confirmation, with a PDF download. The two are
// styled and worded differently, and the confirmation is never labelled as a receipt.
export async function saveDocumentPdf(token, recordId, fallbackName) {
  const blob = await downloadSettlementDocument(token, recordId);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function SettlementDocument({ token, recordId }) {
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setDoc(null); setError('');
    getSettlementDocument(token, recordId, controller.signal)
      .then(result => setDoc(result.document))
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [token, recordId]);

  if (error) return <p className="eh-error" role="alert">{error}</p>;
  if (!doc) return <p role="status">Loading document…</p>;
  const isReceipt = doc.kind === 'payment_receipt';
  const reference = doc.transactionReference ?? doc.deferredChargeReference;

  async function download() {
    setDownloading(true); setError('');
    try {
      await saveDocumentPdf(token, recordId, `nova-${isReceipt ? 'receipt' : 'deferred-payment-confirmation'}-${reference}.pdf`);
    } catch (err) { setError(err.message); }
    finally { setDownloading(false); }
  }

  return <article className={`ehf-document ${isReceipt ? 'is-receipt' : 'is-deferral'}`} aria-label={doc.title}>
    <header>
      <div>
        <p className="ehf-doc-kicker">Nova extra credit hours</p>
        <h3>{doc.title}</h3>
      </div>
      <p className="ehf-document-stamp">{isReceipt ? `Paid ${money(doc.amountPaid, doc.currency)}` : `Not paid, ${money(doc.amountDue, doc.currency)} due`}</p>
    </header>
    {!isReceipt && <p className="ehf-document-notice">{doc.notice}</p>}
    <dl className="ehf-facts">
      <div><dt>Student</dt><dd>{doc.student.fullName} ({doc.student.studentId})</dd></div>
      <div><dt>Term</dt><dd>{doc.term}</dd></div>
      <div><dt>Request ID</dt><dd className="ehf-mono">{doc.requestId}</dd></div>
      {isReceipt ? <>
        <div><dt>Payment method</dt><dd>{doc.paymentMethod}</dd></div>
        <div><dt>Transaction reference</dt><dd className="ehf-mono">{doc.transactionReference}</dd></div>
        <div><dt>Payment date</dt><dd>{dateTime(doc.paidAt)}</dd></div>
        <div><dt>Amount paid</dt><dd>{money(doc.amountPaid, doc.currency)}</dd></div>
      </> : <>
        <div><dt>Deferred-charge reference</dt><dd className="ehf-mono">{doc.deferredChargeReference}</dd></div>
        <div><dt>Related installment</dt><dd>{doc.installment}</dd></div>
        <div><dt>Installment due date</dt><dd>{dateOnly(doc.installmentDueDate)}</dd></div>
        <div><dt>Amount due</dt><dd>{money(doc.amountDue, doc.currency)}</dd></div>
        <div><dt>Confirmation date</dt><dd>{dateTime(doc.confirmedAt)}</dd></div>
      </>}
    </dl>
    <div className="kit-table-wrap"><table className="kit-table">
      <thead><tr><th>Course</th><th className="is-num">Credit hours</th><th className="is-num">Price / hour</th><th className="is-num">Subtotal</th></tr></thead>
      <tbody>{doc.items.map(item => <tr key={item.code}><td>{item.code}<small>{item.name}</small></td><td className="is-num">{item.creditHours}</td><td className="is-num">{money(item.pricePerHour)}</td><td className="is-num">{money(item.subtotal)}</td></tr>)}</tbody>
      <tfoot><tr><th>Total</th><td className="is-num">{doc.requestedHours}</td><td /><th className="is-num">{money(isReceipt ? doc.amountPaid : doc.amountDue)}</th></tr></tfoot>
    </table></div>
    <div className="kit-actions">
      <button type="button" className="ehf-primary" onClick={download} disabled={downloading}>
        {downloading ? 'Preparing PDF…' : `Download ${isReceipt ? 'receipt' : 'confirmation'} (PDF)`}
      </button>
    </div>
  </article>;
}
