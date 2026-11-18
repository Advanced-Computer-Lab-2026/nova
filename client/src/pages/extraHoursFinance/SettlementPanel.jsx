import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  confirmDeferral, getSettlementOptions, goToCheckout, payFromWallet, startGatewayPayment
} from '../../api/extraHoursFinance.js';
import SettlementDocument from './SettlementDocument.jsx';
import { dateOnly, dateTime, methodLabels, money, RecordStatus } from './financeFormat.jsx';
import './extraHoursFinance.css';

// Reqs 90-93 (and the way into Req 94) for an Advising Student's approved extra-hours request:
// choose to pay now or add the amount to the next installment, pay from the wallet or through the
// payment gateway, confirm a deferral, and retry a failed or cancelled card payment.

function Tracker({ status }) {
  const settled = ['paid', 'deferred_to_next_installment'].includes(status);
  const problem = ['failed', 'cancelled'].includes(status);
  const steps = [
    ['Approved by Coordinator', 'is-done'],
    ['Choose how to pay', settled ? 'is-done' : problem ? 'is-problem' : 'is-current'],
    [status === 'deferred_to_next_installment' ? 'Added to installment' : 'Payment completed', settled ? 'is-done' : ''],
    ['Extra hours active', settled ? 'is-done' : '']
  ];
  return <ol className="ehf-track" aria-label="Request progress">
    {steps.map(([label, state]) => <li key={label} className={state} aria-current={state === 'is-current' ? 'step' : undefined}>{label}</li>)}
  </ol>;
}

function Choice({ name, value, checked, onChange, title, children, disabled }) {
  return <label className={`ehf-choice${disabled ? ' is-disabled' : ''}`}>
    <input type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={() => onChange(value)} />
    <strong>{title}</strong>
    {children}
  </label>;
}

function Attempts({ records }) {
  if (!records.length) return null;
  return <details className="ehf-attempts-wrap">
    <summary className="ehf-section-title">Payment attempts ({records.length})</summary>
    <ul className="ehf-attempts">
      {records.map(record => <li key={record.id}>
        <span>
          {record.settlementOption === 'next_installment' ? 'Added to next installment' : `${methodLabels[record.method]}${record.method === 'gateway' ? `, attempt ${record.attempt}` : ''}`}
          <small>{dateTime(record.date)}{record.reference ? `, ${record.reference}` : ''}{record.message ? `. ${record.message}` : ''}</small>
        </span>
        <RecordStatus status={record.status} />
      </li>)}
    </ul>
  </details>;
}

export default function SettlementPanel({ token, requestId, onSettled, scrollIntoView = false }) {
  const id = useId();
  const [options, setOptions] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState('');
  const [method, setMethod] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState(null);
  const [showDocument, setShowDocument] = useState(false);
  const sectionRef = useRef(null);

  const load = useCallback(async signal => {
    const result = await getSettlementOptions(token, requestId, signal);
    setOptions(result);
    return result;
  }, [token, requestId]);

  useEffect(() => {
    const controller = new AbortController();
    setOptions(null); setError(''); setChoice(''); setMethod(''); setConfirmed(false); setNotice(null); setShowDocument(false);
    load(controller.signal).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [load]);

  // Opened from "Pay or defer": bring the panel into view and move focus to its heading.
  const loaded = Boolean(options);
  useEffect(() => {
    if (!scrollIntoView || !loaded) return;
    const heading = sectionRef.current?.querySelector('h3');
    sectionRef.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    heading?.focus({ preventScroll: true });
  }, [scrollIntoView, loaded]);

  // Preselect sensible defaults once the options are known.
  useEffect(() => {
    if (!options?.settleable) return;
    if (options.canRetryGateway) { setChoice('pay_now'); setMethod('gateway'); }
  }, [options?.settleable, options?.canRetryGateway]);

  async function run(action, successNotice) {
    setBusy(true); setError(''); setNotice(null);
    try {
      await action();
      const fresh = await load();
      setNotice(successNotice);
      setShowDocument(true);
      onSettled?.(fresh);
    } catch (err) {
      setError(err.message);
      // The request may have changed meanwhile (for example, paid in another tab).
      load().catch(() => {});
    } finally { setBusy(false); }
  }

  async function openCheckout() {
    setBusy(true); setError('');
    try {
      const result = await startGatewayPayment(token, requestId);
      goToCheckout(result.checkoutPath);
    } catch (err) { setError(err.message); setBusy(false); }
  }

  if (error && !options) return <p className="eh-error" role="alert">{error}</p>;
  if (!options) return <p role="status">Loading payment options…</p>;

  const settledRecord = options.records.find(record => ['paid', 'outstanding'].includes(record.status));
  const lastAttempt = options.records[0];

  if (!options.settleable) {
    const deferred = options.settlementStatus === 'deferred_to_next_installment';
    return <section ref={sectionRef} className="ehf-settle" aria-labelledby={`${id}-title`}>
      <header><h3 id={`${id}-title`} tabIndex={-1}>Payment</h3></header>
      <Tracker status={options.settlementStatus} />
      {notice && <div className="ehf-notice is-success ehf-reveal" role="status"><span className="ehf-notice-icon" aria-hidden="true"><span>✓</span></span><p><strong>{notice}</strong>Your {options.requestedHours} extra hours are now active for {options.term}.</p></div>}
      {!notice && settledRecord && <div className={`ehf-notice ${deferred ? 'is-info' : 'is-success'}`}>
        <span className="ehf-notice-icon" aria-hidden="true"><span>✓</span></span>
        <p>
          <strong>{deferred ? `Added to your ${settledRecord.installment?.label}` : `Paid ${money(settledRecord.amount)} by ${methodLabels[settledRecord.method].toLowerCase()}`}</strong>
          {deferred
            ? `${money(settledRecord.amount)} is due on ${dateOnly(settledRecord.installment?.dueDate)}. Your extra hours are already active.`
            : `On ${dateTime(settledRecord.paidAt)}. Your extra hours are active.`}
        </p>
      </div>}
      {settledRecord && <div className="kit-actions">
        <button type="button" className={showDocument ? '' : 'ehf-primary'} aria-expanded={showDocument} onClick={() => setShowDocument(value => !value)}>
          {showDocument ? 'Hide' : 'View'} {deferred ? 'deferred-payment confirmation' : 'receipt'}
        </button>
      </div>}
      {settledRecord && showDocument && <div className="ehf-reveal"><SettlementDocument token={token} recordId={settledRecord.id} /></div>}
      <Attempts records={options.records} />
    </section>;
  }

  const walletShort = options.amount - options.wallet.balance;
  const ctaLabel = choice === 'next_installment'
    ? `Add ${money(options.amount)} to my installment`
    : method === 'wallet' ? `Pay ${money(options.amount)} from wallet`
      : method === 'gateway' ? (options.canRetryGateway ? 'Retry card payment' : 'Continue to secure checkout')
        : 'Choose a payment method';
  const canSubmit = !busy && (choice === 'next_installment' ? confirmed : choice === 'pay_now' && (method === 'gateway' || (method === 'wallet' && options.wallet.sufficient)));

  function submit(event) {
    event.preventDefault();
    if (!canSubmit) return;
    if (choice === 'next_installment') return run(() => confirmDeferral(token, requestId), `Added to your ${options.nextInstallment.label}`);
    if (method === 'wallet') return run(() => payFromWallet(token, requestId), `Paid ${money(options.amount)} from your wallet`);
    return openCheckout();
  }

  return <section ref={sectionRef} className="ehf-settle" aria-labelledby={`${id}-title`}>
    <header>
      <h3 id={`${id}-title`} tabIndex={-1}>Settle this request</h3>
      <p className="ehf-sub">Status: {options.settlementStatus === 'awaiting_payment_choice' ? 'Awaiting Payment Choice' : options.settlementStatus === 'failed' ? 'Payment failed' : 'Payment cancelled'}</p>
    </header>
    <Tracker status={options.settlementStatus} />

    {options.canRetryGateway && lastAttempt && <div className="ehf-notice is-warning" role="status">
      <span className="ehf-notice-icon" aria-hidden="true"><span>!</span></span>
      <p>
        <strong>{options.settlementStatus === 'failed' ? 'Your card payment did not go through' : 'Your card payment was cancelled'}</strong>
        {lastAttempt.message ? `${lastAttempt.message} ` : ''}Nothing was charged. Retry the card payment, or choose another option below.
      </p>
    </div>}

    <div className="ehf-bill">
      <div><p>Amount due</p><p className="ehf-amount">{money(options.amount)}</p></div>
      <dl>
        <div><dt>Extra hours</dt><dd>{options.requestedHours}</dd></div>
        <div><dt>Term</dt><dd>{options.term}</dd></div>
        <div><dt>Wallet balance</dt><dd>{money(options.wallet.balance)}</dd></div>
      </dl>
    </div>

    <form onSubmit={submit} className="ehf-steps">
      <fieldset className="ehf-steps" disabled={busy}>
        <legend>How do you want to settle it?</legend>
        <div className="ehf-choices" role="radiogroup" aria-label="Settlement option">
          <Choice name={`${id}-option`} value="pay_now" checked={choice === 'pay_now'} onChange={value => { setChoice(value); setConfirmed(false); }} title="Pay now">
            <span>Pay the full amount today from your wallet or by card. Your hours activate as soon as the payment succeeds.</span>
          </Choice>
          <Choice name={`${id}-option`} value="next_installment" checked={choice === 'next_installment'} onChange={value => { setChoice(value); setMethod(''); }} title="Add to my next installment">
            <span>Nothing is charged today. {money(options.amount)} is added to your {options.nextInstallment.label}, due {dateOnly(options.nextInstallment.dueDate)}. Your hours activate right away.</span>
          </Choice>
        </div>
      </fieldset>

      {choice === 'pay_now' && <fieldset className="ehf-steps ehf-reveal" disabled={busy}>
        <legend>Pay with</legend>
        <div className="ehf-choices" role="radiogroup" aria-label="Payment method">
          <Choice name={`${id}-method`} value="wallet" checked={method === 'wallet'} onChange={setMethod} title="My wallet" disabled={!options.wallet.sufficient}>
            <span>Balance {money(options.wallet.balance)}.{' '}
              {options.wallet.sufficient
                ? `${money(options.wallet.balance - options.amount)} remains after paying.`
                : <span className="ehf-choice-warning">You need {money(walletShort)} more. Pay by card or add it to your installment instead.</span>}
            </span>
          </Choice>
          <Choice name={`${id}-method`} value="gateway" checked={method === 'gateway'} onChange={setMethod} title="Card">
            <span>Pay on the secure payment gateway page. Nova never sees or stores your card details.</span>
          </Choice>
        </div>
      </fieldset>}

      {choice === 'next_installment' && <div className="ehf-reveal">
        <label className="ehf-confirm">
          <input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} />
          <span>I confirm that {money(options.amount)} will be added to my {options.nextInstallment.label} and must be paid with it.</span>
        </label>
      </div>}

      {error && <p className="eh-error" role="alert">{error}</p>}

      <div className="kit-actions">
        <button type="submit" className="ehf-primary ehf-cta" disabled={!canSubmit} aria-busy={busy}>
          {busy ? <span className="kit-busy"><span className="kit-spinner" aria-hidden="true" />Working…</span> : ctaLabel}
        </button>
      </div>
      <p className="ehf-footnote">This request stays Awaiting Payment Choice until a payment succeeds or you confirm the installment option.</p>
    </form>

    <Attempts records={options.records} />
  </section>;
}
