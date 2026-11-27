import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { exportFinancialRecords, listFinancialRecords } from '../../api/extraHoursFinance.js';
import OverviewDialog from '../advisingOverview/OverviewDialog.jsx';
import RecordDetails from './RecordDetails.jsx';
import SettlementDocument from './SettlementDocument.jsx';
import { FilterBar, FilterField } from '../../AdvisorStudents.jsx';
import { EmptyState, Skeleton } from '../pageKit.jsx';
import { CountUp, MagneticButton } from '../../theme/nebulaMotion.jsx';
import { documentLabel, money, optionLabels, RecordStatus, recordStatusLabels } from './financeFormat.jsx';

// Same date style as the rest of the staff pages (e.g. Schedule history): "27 Nov 2026" and "20:09".
const dateOnly = value => (value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const timeOnly = value => (value ? new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');
import '../advisingOverview/advisingOverview.css';
import '../pageKit.css';
import '../extraHours/extraHours.css';
import './extraHoursFinance.css';
import './financeRecords.css';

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

// A record's details slide in from the right. Escape, the close button and a click on the dimmed
// page close it, and focus goes back to the button that opened it.
function DetailsDrawer({ open, title, onClose, returnFocusTo, children }) {
  const panelRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const opener = returnFocusTo?.current;
    panelRef.current?.focus();
    const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.(); };
  }, [open]);
  if (!open) return null;
  const host = document.querySelector('.app-shell') || document.body;
  return createPortal(<>
    <div className="fr-drawer-backdrop" aria-hidden="true" onClick={onClose} />
    <aside ref={panelRef} className="fr-drawer" role="dialog" aria-modal="true" aria-labelledby="fr-drawer-title" tabIndex={-1}>
      <header className="fr-drawer-head">
        <h2 id="fr-drawer-title">{title}</h2>
        <button type="button" className="secondary-button" onClick={onClose}>← Back to records</button>
      </header>
      <div className="fr-drawer-body">{children}</div>
    </aside>
  </>, host);
}

const filterChipLabels = { from: 'From', to: 'To', settlementOption: 'Settlement', status: 'Status' };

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

  const chips = Object.keys(filterChipLabels).filter(key => filters[key]).map(key => ({
    name: key,
    text: `${filterChipLabels[key]}: ${key === 'settlementOption' ? optionLabels[filters[key]] ?? filters[key] : key === 'status' ? recordStatusLabels[filters[key]] ?? filters[key] : filters[key]}`
  }));
  if (filters.search) chips.unshift({ name: 'search', text: `Search: ${filters.search}` });
  function removeChip(key) { if (key === 'search') setSearchText(''); set(key, ''); }

  return <div className="kit-page ehf-page">
    <header className="kit-header">
      <div>
        <h1>Extra-hours financial records</h1>
        <p className="kit-hint">Every payment, failed or cancelled attempt and deferred charge for approved extra-hours requests. Open a record to see its details or to refund or cancel its charge.</p>
      </div>
      <div className="kit-header-actions">
        <button type="button" className="secondary-button" onClick={() => setRevision(value => value + 1)} disabled={loading}>Refresh</button>
        <MagneticButton type="button" onClick={exportRecords} disabled={exporting || loading || !data?.total || dateError}
          title={data?.total ? `Download ${isFiltered ? 'the filtered' : 'all'} records as a CSV file` : 'There are no records to export'}>
          {exporting ? 'Exporting…' : 'Export CSV'}
        </MagneticButton>
      </div>
    </header>
    {exportError && <p className="notice error" role="alert">{exportError}</p>}

    <section className="kit-card" aria-labelledby={`${id}-results`} aria-busy={loading}>
      <div className="kit-card-heading">
        <div className="sh-heading"><h2 id={`${id}-results`}>Records</h2>{data && <span className="sh-count" aria-hidden="true"><CountUp value={data.total} /></span>}</div>
        {data && <p className="ehf-count" role="status">{data.total} record{data.total === 1 ? '' : 's'}{filters.search ? ` matching "${filters.search}"` : ''}{isFiltered && !filters.search ? ' match these filters' : ''}</p>}
      </div>

      <FilterBar
        id={`${id}-filters`} label="Search and filters" searchLabel="Search records"
        searchValue={searchText} onSearchChange={setSearchText} onSearchSubmit={() => set('search', searchText.trim())}
        searchPlaceholder="61-1003, a request ID, TXN-… or DEF-…"
        searchHint="Enter a student ID, a request ID, a transaction reference or a deferred-charge reference. References work with or without the date part."
        activeCount={chips.filter(chip => chip.name !== 'search').length} chips={chips} onRemoveChip={removeChip}
        onClearAll={clearAll} canClear={Boolean(isFiltered || searchText)} panelTitle="Filter financial records"
      >
        <FilterField id={`${id}-from`} label="From date" active={Boolean(filters.from)}>
          <input id={`${id}-from`} type="date" value={filters.from} max={filters.to || undefined} onChange={event => set('from', event.target.value)} />
        </FilterField>
        <FilterField id={`${id}-to`} label="To date" active={Boolean(filters.to)}>
          <input id={`${id}-to`} type="date" value={filters.to} min={filters.from || undefined} onChange={event => set('to', event.target.value)} />
        </FilterField>
        <FilterField id={`${id}-option`} label="Settlement option" active={Boolean(filters.settlementOption)}>
          <select id={`${id}-option`} value={filters.settlementOption} onChange={event => set('settlementOption', event.target.value)}>
            <option value="">All options</option>
            {Object.entries(optionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </FilterField>
        <FilterField id={`${id}-status`} label="Status" active={Boolean(filters.status)}>
          <select id={`${id}-status`} value={filters.status} onChange={event => set('status', event.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(recordStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </FilterField>
      </FilterBar>
      {dateError && <p className="kit-field-error" role="alert">The from date must be on or before the to date.</p>}

      {error && <div className="notice error ah-error" role="alert"><span>{error}</span><button type="button" className="secondary-button" onClick={() => setRevision(value => value + 1)} disabled={loading}>Try again</button></div>}
      {loading && !data && !error && <Skeleton lines={6} rows label="Loading records" />}
      {data && (data.records.length === 0 ? <EmptyState
        title={isFiltered ? 'No records match' : 'No financial records yet'}
        action={isFiltered ? <button type="button" className="secondary-button" onClick={clearAll}>Clear search and filters</button> : null}>
        {isFiltered ? 'Check the reference or student ID, or widen the date range.' : 'Records appear when students pay for or defer approved extra-hours requests.'}
      </EmptyState> : <>
        <div className="kit-table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="kit-table ehf-cards-on-phone fr-table">
          <thead><tr><th>Student</th><th>Request</th><th className="is-num">Amount</th><th>Settlement</th><th>Reference</th><th>Date</th><th>Status</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
          <tbody>{data.records.map(record => <tr key={record.id}>
            <td data-label="Student">{record.student?.fullName}<small>{record.studentNumber}</small></td>
            <td data-label="Request"><CopyValue value={record.requestId} shown={`…${record.requestId.slice(-8)}`} label="request ID" /><small className="is-nowrap">{record.term}</small></td>
            <td data-label="Amount" className="is-num is-nowrap">{money(record.amount)}<small>{record.requestedHours} hours</small></td>
            <td data-label="Settlement">{record.settlementOption === 'next_installment' ? 'Next installment' : 'Pay now'}<small>{record.settlementOption === 'next_installment' ? 'Deferred' : `${record.method === 'wallet' ? 'Wallet' : 'Card'}${record.method === 'gateway' ? `, attempt ${record.attempt}` : ''}`}</small></td>
            <td data-label="Reference">{record.reference ? <CopyValue value={record.reference} label={record.transactionReference ? 'transaction reference' : 'deferred-charge reference'} /> : <small className="ehf-wrap">{record.message ?? 'Not completed'}</small>}{record.reference && <small>{record.transactionReference ? 'Transaction' : 'Deferred charge'}</small>}</td>
            <td data-label="Date" className="is-nowrap">{dateOnly(record.date)}<small>{timeOnly(record.date)}</small></td>
            <td data-label="Status"><div className="ehf-status-cell"><RecordStatus status={record.status} />{record.hasDocument && <button type="button" className="kit-link-button" aria-haspopup="dialog" aria-label={`View ${documentLabel(record)} ${record.reference}`} onClick={event => { returnFocusTo.current = event.currentTarget; setDocumentRecord(record); }}>View {record.status === 'paid' ? 'receipt' : 'confirmation'}</button>}</div></td>
            <td data-label="Actions"><div className="kit-row-actions"><button type="button" className="secondary-button ehf-details-button" aria-haspopup="dialog" aria-label={`View details of ${record.student?.fullName ?? record.studentNumber}'s record ${record.reference ?? ''}`} onClick={event => { returnFocusTo.current = event.currentTarget; setDetailsRecord(record); }}>View details</button></div></td>
          </tr>)}</tbody>
        </table></div>
        {/* Pager only when there is more than one page (or when on a later page). */}
        {(data.pages > 1 || data.page > 1) && <div className="ehf-pager">
          <span>Page {data.page} of {data.pages}</span>
          <div>
            <button type="button" className="secondary-button" disabled={data.page <= 1 || loading} onClick={() => set('page', data.page - 1)}>Previous</button>
            <button type="button" className="secondary-button" disabled={data.page >= data.pages || loading} onClick={() => set('page', data.page + 1)}>Next</button>
          </div>
        </div>}
      </>)}
    </section>

    <OverviewDialog open={Boolean(documentRecord)} title={documentRecord?.status === 'outstanding' ? 'Deferred-payment confirmation' : 'Payment receipt'} onClose={() => setDocumentRecord(null)} returnFocusTo={returnFocusTo}>
      <div className="ehf-dialog">{documentRecord && <SettlementDocument token={token} recordId={documentRecord.id} />}</div>
    </OverviewDialog>

    <DetailsDrawer open={Boolean(detailsRecord)} title={detailsRecord ? `Financial record · ${detailsRecord.student?.fullName ?? detailsRecord.studentNumber}` : 'Financial record'} onClose={() => setDetailsRecord(null)} returnFocusTo={returnFocusTo}>
      {detailsRecord && <RecordDetails token={token} recordId={detailsRecord.id} onChanged={() => setRevision(value => value + 1)} />}
    </DetailsDrawer>
  </div>;
}
