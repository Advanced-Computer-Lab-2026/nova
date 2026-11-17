import crypto from 'node:crypto';
import SandboxGatewaySession from '../models/SandboxGatewaySession.js';

// Reqs 91 and 93: a sandbox third-party payment gateway. It behaves like a hosted checkout
// (Stripe Checkout, Paymob, Fawry...): Nova opens a checkout session, the student enters card
// details on the gateway's own page, and the gateway reports the outcome back to Nova.
// Card numbers, expiry dates and CVVs are validated in memory and never stored or logged.
//
// Sandbox test cards (any future expiry date and any 3-digit CVV):
//   4242 4242 4242 4242   payment succeeds
//   4000 0000 0000 0002   card declined
//   4000 0000 0000 9995   insufficient funds
//   any other valid card number succeeds
export const SANDBOX_TEST_CARDS = {
  '4242424242424242': { outcome: 'succeeded' },
  '4000000000000002': { outcome: 'failed', message: 'The card was declined by the issuing bank.' },
  '4000000000009995': { outcome: 'failed', message: 'The card has insufficient funds.' }
};
const SESSION_MINUTES = 30;

export class GatewayError extends Error {
  constructor(statusCode, message) { super(message); this.statusCode = statusCode; }
}

const listeners = new Set();
// Nova registers a listener that plays the role of a gateway webhook.
export function onGatewaySessionCompleted(listener) { listeners.add(listener); }
async function emitCompleted(session) {
  for (const listener of listeners) {
    try { await listener(session.sessionId); } catch (error) { console.error('Sandbox gateway webhook failed:', error.message); }
  }
}

export function luhnValid(digits) {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) { digit *= 2; if (digit > 9) digit -= 9; }
    sum += digit;
  }
  return sum % 10 === 0;
}

function cardBrand(digits) {
  if (digits.startsWith('4')) return 'Visa';
  if (/^5[1-5]/.test(digits) || /^2[2-7]/.test(digits)) return 'Mastercard';
  if (/^50|^6/.test(digits)) return 'Meeza';
  return 'Card';
}

// Validates card fields without keeping them. Returns only what the gateway may store.
export function validateCard({ cardNumber, expiry, cvc, holderName } = {}, now = new Date()) {
  const digits = String(cardNumber ?? '').replace(/[\s-]/g, '');
  if (!/^\d{13,19}$/.test(digits) || !luhnValid(digits)) throw new GatewayError(400, 'Enter a valid card number.');
  const match = /^(\d{2})\s*\/\s*(\d{2})$/.exec(String(expiry ?? '').trim());
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 12) throw new GatewayError(400, 'Enter the expiry date as MM/YY.');
  const expiryEnd = new Date(Date.UTC(2000 + Number(match[2]), Number(match[1]), 1));
  if (expiryEnd <= now) throw new GatewayError(400, 'The card has expired.');
  if (!/^\d{3,4}$/.test(String(cvc ?? '').trim())) throw new GatewayError(400, 'Enter the 3 or 4 digit security code.');
  if (typeof holderName !== 'string' || !holderName.trim() || holderName.trim().length > 100) throw new GatewayError(400, 'Enter the name on the card.');
  const test = SANDBOX_TEST_CARDS[digits] ?? { outcome: 'succeeded' };
  return { brand: cardBrand(digits), outcome: test.outcome, message: test.message };
}

function newSessionId() { return `cs_test_${crypto.randomBytes(16).toString('hex')}`; }
function newGatewayTransactionId() { return `sbx_${crypto.randomBytes(8).toString('hex')}`; }

async function expireIfNeeded(session, now = new Date()) {
  if (session.status !== 'open' || session.expiresAt > now) return session;
  return SandboxGatewaySession.findOneAndUpdate(
    { _id: session._id, status: 'open' },
    { $set: { status: 'expired', completedAt: now } },
    { returnDocument: 'after' }
  ).lean().then(updated => updated ?? SandboxGatewaySession.findById(session._id).lean());
}

export async function createCheckoutSession({ amount, currency = 'EGP', description, merchantReference, returnUrl }) {
  if (!Number.isFinite(amount) || amount <= 0) throw new GatewayError(400, 'The payment amount must be positive.');
  const session = await SandboxGatewaySession.create({
    sessionId: newSessionId(), amount, currency, description, merchantReference, returnUrl,
    expiresAt: new Date(Date.now() + SESSION_MINUTES * 60 * 1000)
  });
  return { sessionId: session.sessionId, checkoutPath: `/sandbox-gateway/checkout/${session.sessionId}`, expiresAt: session.expiresAt };
}

export async function retrieveSession(sessionId) {
  if (typeof sessionId !== 'string' || !/^cs_test_[a-f0-9]{32}$/.test(sessionId)) throw new GatewayError(404, 'Checkout session not found.');
  const session = await SandboxGatewaySession.findOne({ sessionId }).lean();
  if (!session) throw new GatewayError(404, 'Checkout session not found.');
  return expireIfNeeded(session);
}

// What the hosted checkout page may show to the payer.
export function publicSession(session) {
  return {
    sessionId: session.sessionId, amount: session.amount, currency: session.currency, description: session.description,
    status: session.status, returnUrl: session.returnUrl, expiresAt: session.expiresAt,
    cardBrand: session.cardBrand ?? null, failureMessage: session.failureMessage ?? null
  };
}

export async function submitCardPayment(sessionId, card) {
  const session = await retrieveSession(sessionId);
  if (session.status !== 'open') throw new GatewayError(409, `This checkout session is already ${session.status}.`);
  const result = validateCard(card);
  const now = new Date();
  const update = result.outcome === 'succeeded'
    ? { status: 'succeeded', gatewayTransactionId: newGatewayTransactionId(), cardBrand: result.brand, completedAt: now }
    : { status: 'failed', cardBrand: result.brand, failureMessage: result.message, completedAt: now };
  const updated = await SandboxGatewaySession.findOneAndUpdate({ _id: session._id, status: 'open' }, { $set: update }, { returnDocument: 'after' }).lean();
  if (!updated) throw new GatewayError(409, 'This checkout session was already completed.');
  await emitCompleted(updated);
  return updated;
}

export async function cancelCheckoutSession(sessionId, { notify = true } = {}) {
  const session = await retrieveSession(sessionId);
  if (session.status !== 'open') return session;
  const updated = await SandboxGatewaySession.findOneAndUpdate(
    { _id: session._id, status: 'open' },
    { $set: { status: 'cancelled', completedAt: new Date() } },
    { returnDocument: 'after' }
  ).lean();
  const result = updated ?? await SandboxGatewaySession.findById(session._id).lean();
  if (updated && notify) await emitCompleted(updated);
  return result;
}
