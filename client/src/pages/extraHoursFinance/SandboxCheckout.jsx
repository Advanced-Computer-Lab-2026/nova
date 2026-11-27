import React, { useEffect, useRef, useState } from 'react';
import { cancelCheckoutSession, getCheckoutSession, payCheckoutSession } from '../../api/extraHoursFinance.js';
import { money } from './financeFormat.jsx';
import { celebrate } from '../../theme/nebulaMotion.jsx';
import './extraHoursFinance.css';

// Reqs 91 and 93: hosted checkout page of the sandbox payment gateway. It plays the role of a
// third-party site (its own look, no Nova login). Card fields live only in this page's memory and
// are sent once to the gateway; nothing is saved in the browser (autocomplete is off, so browsers do
// not offer to save the test card).
const TEST_CARDS = [
  ['4242 4242 4242 4242', 'Payment succeeds'],
  ['4000 0000 0000 0002', 'Card declined'],
  ['4000 0000 0000 9995', 'Insufficient funds']
];

const formatCardNumber = value => value.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 ');
function formatExpiry(value) {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
}

const RESULT_COPY = {
  succeeded: ['✓', 'Payment successful', 'Returning you to Nova…'],
  failed: ['×', 'Payment failed', 'You have not been charged.'],
  cancelled: ['×', 'Payment cancelled', 'You have not been charged.'],
  expired: ['!', 'This checkout expired', 'Start the payment again from Nova. You have not been charged.']
};

// A live preview of the card being typed. It turns over to show the back while the security code is typed.
function CardPreview({ card, flipped }) {
  const digits = card.cardNumber.replace(/\s/g, '');
  const shown = (digits + '•'.repeat(Math.max(0, 16 - digits.length))).slice(0, 16).replace(/(.{4})(?=.)/g, '$1 ');
  return (
    <div className={`sbx-card-preview${flipped ? ' is-flipped' : ''}`} aria-hidden="true">
      <div className="sbx-card-face sbx-card-front">
        <span className="sbx-card-chip" />
        <span className="sbx-card-number">{shown}</span>
        <span className="sbx-card-row"><span>{card.holderName || 'NAME ON CARD'}</span><span>{card.expiry || 'MM/YY'}</span></span>
      </div>
      <div className="sbx-card-face sbx-card-back">
        <span className="sbx-card-stripe" />
        <span className="sbx-card-cvc">{card.cvc ? card.cvc.replace(/./g, '•') : 'CVC'}</span>
      </div>
    </div>
  );
}

// The success mark draws itself.
function ResultIcon({ status, fallback }) {
  if (status !== 'succeeded') return <div className="sbx-result-icon" aria-hidden="true">{fallback}</div>;
  return (
    <div className="sbx-result-icon" aria-hidden="true">
      <svg viewBox="0 0 52 52" className="sbx-check"><circle cx="26" cy="26" r="23" /><path d="M15 27 l7 7 l15 -16" /></svg>
    </div>
  );
}

export default function SandboxCheckout({ sessionId }) {
  const [session, setSession] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [card, setCard] = useState({ holderName: '', cardNumber: '', expiry: '', cvc: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cvcFocused, setCvcFocused] = useState(false);
  const firstField = useRef(null);

  useEffect(() => {
    document.title = 'Sandbox Pay checkout';
    getCheckoutSession(sessionId).then(result => setSession(result.session)).catch(err => setLoadError(err.message));
  }, [sessionId]);

  useEffect(() => { if (session?.status === 'open') firstField.current?.focus(); }, [session?.status]);

  // A successful payment returns to Nova automatically; other outcomes wait for the student.
  useEffect(() => {
    if (session?.status !== 'succeeded') return undefined;
    celebrate();
    const timer = setTimeout(() => window.location.assign(session.returnUrl), 1800);
    return () => clearTimeout(timer);
  }, [session]);

  const change = key => event => {
    const raw = event.target.value;
    setCard(previous => ({ ...previous, [key]: key === 'cardNumber' ? formatCardNumber(raw) : key === 'expiry' ? formatExpiry(raw) : key === 'cvc' ? raw.replace(/\D/g, '').slice(0, 4) : raw }));
    setError('');
  };

  async function pay(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const result = await payCheckoutSession(sessionId, card);
      setCard({ holderName: '', cardNumber: '', expiry: '', cvc: '' });
      setSession(result.session);
    } catch (err) {
      if (err.status === 409) getCheckoutSession(sessionId).then(result => setSession(result.session)).catch(() => {});
      setError(err.message);
    } finally { setBusy(false); }
  }

  async function cancel() {
    setBusy(true);
    try {
      const result = await cancelCheckoutSession(sessionId);
      window.location.assign(result.session.returnUrl);
    } catch (err) { setError(err.message); setBusy(false); }
  }

  if (loadError) {
    return <main className="sbx-page"><div className="sbx-shell" style={{ gridTemplateColumns: '1fr' }}>
      <div className="sbx-result is-expired"><div className="sbx-result-icon" aria-hidden="true">!</div><h1>Checkout not found</h1><p>{loadError}</p>
        <a className="sbx-cancel" href="/">Return to Nova</a></div>
    </div></main>;
  }
  if (!session) return <main className="sbx-page"><p role="status" style={{ textAlign: 'center' }}>Loading checkout…</p></main>;

  const summary = <aside className="sbx-summary">
    <div className="sbx-brand"><span className="sbx-brand-mark" aria-hidden="true">S</span>Sandbox Pay</div>
    <div>
      <p className="sbx-merchant">Pay German University in Cairo (Nova)</p>
      <p className="sbx-amount">{money(session.amount, session.currency)}</p>
    </div>
    <p>{session.description}</p>
    <p className="sbx-secure">Your card details go only to Sandbox Pay. Nova receives the payment result, never your card number or security code.</p>
  </aside>;

  if (session.status !== 'open') {
    const [icon, title, text] = RESULT_COPY[session.status];
    return <main className="sbx-page">
      <p className="sbx-test-banner">Test mode. No real money is moved.</p>
      <div className="sbx-shell">
        {summary}
        <div className={`sbx-result is-${session.status}`} role="status">
          <ResultIcon status={session.status} fallback={icon} />
          <h1>{title}</h1>
          <p>{session.status === 'failed' && session.failureMessage ? `${session.failureMessage} ` : ''}{text}</p>
          <a className="sbx-pay sbx-focus" style={{ display: 'grid', placeItems: 'center', padding: '0 24px', textDecoration: 'none' }} href={session.returnUrl}>Return to Nova</a>
        </div>
      </div>
    </main>;
  }

  return <main className="sbx-page">
    <p className="sbx-test-banner">Test mode. Use a test card below; no real money is moved.</p>
    <div className="sbx-shell">
      {summary}
      <form className="sbx-form" onSubmit={pay} noValidate={false} autoComplete="off">
        <h1>Pay with card</h1>
        <CardPreview card={card} flipped={cvcFocused} />
        <label className="sbx-field">Name on card
          <input ref={firstField} name="sbx-holder" autoComplete="off" data-lpignore="true" data-1p-ignore required maxLength="100" value={card.holderName} onChange={change('holderName')} />
        </label>
        <label className="sbx-field">Card number
          <input name="sbx-card" autoComplete="off" data-lpignore="true" data-1p-ignore inputMode="numeric" required placeholder="1234 1234 1234 1234" value={card.cardNumber} onChange={change('cardNumber')} />
        </label>
        <div className="sbx-row">
          <label className="sbx-field">Expiry
            <input name="sbx-expiry" autoComplete="off" data-lpignore="true" data-1p-ignore inputMode="numeric" required placeholder="MM/YY" value={card.expiry} onChange={change('expiry')} />
          </label>
          <label className="sbx-field">Security code
            <input name="sbx-code" autoComplete="off" data-lpignore="true" data-1p-ignore inputMode="numeric" required placeholder="CVC" value={card.cvc} onChange={change('cvc')} onFocus={() => setCvcFocused(true)} onBlur={() => setCvcFocused(false)} />
          </label>
        </div>
        {error && <p className="sbx-error" role="alert">{error}</p>}
        <button type="submit" className="sbx-pay" disabled={busy}>{busy ? 'Processing…' : `Pay ${money(session.amount, session.currency)}`}</button>
        <button type="button" className="sbx-cancel" onClick={cancel} disabled={busy}>Cancel and return to Nova</button>
        <div className="sbx-cards">
          <strong>Test cards</strong>
          <ul>{TEST_CARDS.map(([number, outcome]) => <li key={number}>
            <button type="button" onClick={() => setCard(previous => ({ ...previous, cardNumber: number, expiry: previous.expiry || '12/30', cvc: previous.cvc || '123' }))}>{number}</button> {outcome}
          </li>)}</ul>
          <p style={{ margin: '6px 0 0' }}>Use any future expiry date and any 3-digit code.</p>
        </div>
      </form>
    </div>
  </main>;
}
