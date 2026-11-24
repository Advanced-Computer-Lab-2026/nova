import React, { useEffect, useId, useRef, useState } from 'react';
import { exportFinancialRecords, listFinancialRecords } from '../../api/extraHoursFinance.js';
import OverviewDialog from '../advisingOverview/OverviewDialog.jsx';
import RecordDetails from './RecordDetails.jsx';
import SettlementDocument from './SettlementDocument.jsx';
import { dateOnly, documentLabel, money, optionLabels, RecordStatus, recordStatusLabels, timeOnly } from './financeFormat.jsx';
import '../advisingOverview/advisingOverview.css';
import '../pageKit.css';
import '../extraHours/extraHours.css';
import './extraHoursFinance.css';

// Reqs 98, 99 and 100: Coordinators and Administrators list extra-hours financial records, search
// them by student ID, request ID, transaction reference or deferred-charge reference, and filter
// them by date, settlement option and status. Req 101 opens a record's details, Req 102 refunds or
// cancels its charge from there, and Req 127 exports the filtered records.
const EMPTY = { search: '', from: '', to: '', settlementOption: '', status: '', page: 1 };

// A reference or ID that copies itself when clicked, so it can be pasted into the search box.
function CopyValue({ value, shown = value, label }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  }
  return <button type="button" className="ehf-chip" onClick={copy} title={`Copy ${label}: ${value}`} aria-label={`Copy ${label} ${value}`}>
    <span className="ehf-mono">{shown}</span><span className="ehf-chip-state" aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
  </button>;
}

export default function FinanceRecords({ session }) {
  const { token, user } = session;
  const id = useId();
  const [filters, setFilters] = useState(EMPTY);
  const [searchText, setSearchText] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [documentRecord, setDocumentRecord] = useState(null);
  const [detailsRecord, setDetailsRecord] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const returnFocusTo = useRef(null);

  // Req 127: downloads every record matching the current search and filters, not just this page.
  async function exportRecords() {
    setExporting(true); setExportError('');
    try {
      const blob = await exportFinancialRecords(token, filters);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `extra-hours-financial-records-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setExportError(!err.status || err.status >= 500 ? "Couldn't reach the server. Please try again in a moment." : err.message);
    } finally {
      setExporting(false);
    }
  }
  const isFiltered = Object.entries(filters).some(([key, value]) => key !== 'page' && value);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    listFinancialRecords(token, filters, controller.signal)
      .then(result => setData(result))
      .catch(err => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, filters, revision]);

  const set = (key, value) => setFilters(previous => ({ ...previous, [key]: value, page: key === 'page' ? value : 1 }));
  const dateError = filters.from && filters.to && filters.from > filters.to;

  function clearAll() { setSearchText(''); setFilters(EMPTY); }

  return <div className="kit-page ehf-page">
    <header className="kit-header">
      <div>
        <h1>Extra-hours financial records</h1>
        <p className="kit-hint">Every payment, failed or cancelled attempt and deferred charge for approved extra-hours requests. Open a record to see its details or to refund or cancel its charge.</p>
      </div>
      <div className="kit-header-actions"><button type="button" onClick={() => setRevision(value => value + 1)} disabled={loading}>Refresh</button></div>
    </header>

    <section className="kit-card" aria-label="Search and filters">
      <form role="search" onSubmit={event => { event.preventDefault(); set('search', searchText.trim()); }}>
        <label className="ehf-label" htmlFor={`${id}-search`}>Search records</label>
        <div className="ehf-search">
          <input id={`${id}-search`} type="search" value={searchText} onChange={event => setSearchText(event.target.value)} placeholder="61-1003, a request ID, TXN-… or DEF-…" maxLength="60" aria-describedby={`${id}-search-hint`} />
          <button type="submit" className="ehf-primary">Search</button>
        </div>
        <p className="ehf-hint" id={`${id}-search-hint`}>Enter a student ID, a request ID, a transaction reference or a deferred-charge reference. References work with or without the date part.</p>
      </form>
      <div className="ehf-filters">
        <label className="kit-field" htmlFor={`${id}-from`}>From date
          <input id={`${id}-from`} type="date" value={filters.from} max={filters.to || undefined} onChange={event => set('from', event.target.value)} />
        </label>
        <label className="kit-field" htmlFor={`${id}-to`}>To date
          <input id={`${id}-to`} type="date" value={filters.to} min={filters.from || undefined} onChange={event => set('to', event.target.value)} />
        </label>
        <label className="kit-field" htmlFor={`${id}-option`}>Settlement option
          <select id={`${id}-option`} value={filters.settlementOption} onChange={event => set('settlementOption', event.target.value)}>
            <option value="">All options</option>
            {Object.entries(optionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="kit-field" htmlFor={`${id}-status`}>Status
          <select id={`${id}-status`} value={filters.status} onChange={event => set('status', event.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(recordStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      {dateError && <p className="eh-error" role="alert" style={{ marginTop: 12 }}>The from date must be on or before the to date.</p>}
    </section>

    <section className="kit-card" aria-labelledby={`${id}-results`} aria-busy={loading}>
      <div className="kit-card-heading">
        <h2 id={`${id}-results`}>Records</h2>
        {(isFiltered || searchText) && <button type="button" onClick={clearAll}>Clear search and filters</button>}
        {data && <p className="ehf-count" role="status">{data.total} record{data.total === 1 ? '' : 's'}{filters.search ? ` matching "${filters.search}"` : ''}{isFiltered && !filters.search ? ' match these filters' : ''}</p>}
        <button type="button" className="ehf-export" onClick={exportRecords} disabled={exporting || loading || !data?.total || dateError}
          title={data?.total ? `Download ${isFiltered ? 'the filtered' : 'all'} records as a CSV file` : 'There are no records to export'}>
          {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </div>
      {exportError && <p className="eh-error" role="alert">{exportError}</p>}
      {error && <p className="eh-error" role="alert">{error}</p>}
      {loading && !data && <p role="status">Loading records…</p>}
      {data && (data.records.length === 0 ? <div className="ehf-empty">
        <strong>{isFiltered ? 'No records match' : 'No financial records yet'}</strong>
        {isFiltered ? 'Check the reference or student ID, or widen the date range.' : 'Records appear when students pay for or defer approved extra-hours requests.'}
        {isFiltered && <div className="kit-actions" style={{ justifyContent: 'center' }}><button type="button" onClick={clearAll}>Clear search and filters</button></div>}
      </div> : <>
        <div className="kit-table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="kit-table ehf-cards-on-phone">
          <thead><tr><th>Student</th><th>Request</th><th className="is-num">Amount</th><th>Settlement</th><th>Reference</th><th>Date</th><th>Status</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
          <tbody>{data.records.map(record => <tr key={record.id}>
            <td data-label="Student">{record.student?.fullName}<small>{record.studentNumber}</small></td>
            <td data-label="Request"><CopyValue value={record.requestId} shown={`…${record.requestId.slice(-8)}`} label="request ID" /><small className="is-nowrap">{record.term}</small></td>
            <td data-label="Amount" className="is-num is-nowrap">{money(record.amount)}<small>{record.requestedHours} hours</small></td>
            <td data-label="Settlement">{record.settlementOption === 'next_installment' ? 'Next installment' : 'Pay now'}<small>{record.settlementOption === 'next_installment' ? 'Deferred' : `${record.method === 'wallet' ? 'Wallet' : 'Card'}${record.method === 'gateway' ? `, attempt ${record.attempt}` : ''}`}</small></td>
            <td data-label="Reference">{record.reference ? <CopyValue value={record.reference} label={record.transactionReference ? 'transaction reference' : 'deferred-charge reference'} /> : <small className="ehf-wrap">{record.message ?? 'Not completed'}</small>}{record.reference && <small>{record.transactionReference ? 'Transaction' : 'Deferred charge'}</small>}</td>
            <td data-label="Date" className="is-nowrap">{dateOnly(record.date)}<small>{timeOnly(record.date)}</small></td>
            <td data-label="Status"><div className="ehf-status-cell"><RecordStatus status={record.status} />{record.hasDocument && <button type="button" className="kit-link-button" aria-haspopup="dialog" aria-label={`View ${documentLabel(record)} ${record.reference}`} onClick={event => { returnFocusTo.current = event.currentTarget; setDocumentRecord(record); }}>View {record.status === 'paid' ? 'receipt' : 'confirmation'}</button>}</div></td>
            <td data-label="Details"><button type="button" className="ehf-details-button" aria-haspopup="dialog" aria-label={`View details of ${record.student?.fullName ?? record.studentNumber}'s record ${record.reference ?? ''}`} onClick={event => { returnFocusTo.current = event.currentTarget; setDetailsRecord(record); }}>View details</button></td>
          </tr>)}</tbody>
        </table></div>
        <div className="ehf-pager">
          <span>Page {data.page} of {data.pages}</span>
          <div>
            <button type="button" disabled={data.page <= 1 || loading} onClick={() => set('page', data.page - 1)}>Previous</button>
            <button type="button" disabled={data.page >= data.pages || loading} onClick={() => set('page', data.page + 1)}>Next</button>
          </div>
        </div>
      </>)}
    </section>

    <OverviewDialog open={Boolean(documentRecord)} title={documentRecord?.status === 'outstanding' ? 'Deferred-payment confirmation' : 'Payment receipt'} onClose={() => setDocumentRecord(null)} returnFocusTo={returnFocusTo}>
      <div className="ehf-dialog">{documentRecord && <SettlementDocument token={token} recordId={documentRecord.id} />}</div>
    </OverviewDialog>

    <OverviewDialog open={Boolean(detailsRecord)} title={detailsRecord ? `Financial record · ${detailsRecord.student?.fullName ?? detailsRecord.studentNumber}` : 'Financial record'} onClose={() => setDetailsRecord(null)} returnFocusTo={returnFocusTo}>
      <div className="ehf-dialog">{detailsRecord && <RecordDetails token={token} recordId={detailsRecord.id} onChanged={() => setRevision(value => value + 1)} />}</div>
    </OverviewDialog>
  </div>;
}
