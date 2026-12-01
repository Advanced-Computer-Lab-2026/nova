// Second step of the evaluation data (see data/evalData.js): makes the extra-hours requests and
// payments of the evaluation accounts through the real API, so the financial records, wallet and
// history are exactly what the app itself produces (Reqs 81, 101, 102, 127).
// Run it AFTER "npm run seed:eval", from the server folder, while the server is running:
//   npm run seed:eval:flows
// Safe to run again: a student who already has an extra-hours request is skipped.
// Only the eval accounts (94-XXXX) are used; nothing else is changed.
import 'dotenv/config';
import { EVAL_ADVISOR_EMAIL } from '../data/evalData.js';

const API = process.env.EVAL_API_URL || `http://localhost:${process.env.PORT || 5000}/api`;
const PASSWORD = 'Nova@2026';
const COORDINATOR = 'coordinator.nova@guc.edu.eg';
const tokens = new Map();

async function login(email) {
  if (tokens.has(email)) return tokens.get(email);
  const response = await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD })
  });
  const body = await response.json().catch(() => ({}));
  if (!body.token) throw new Error(`Could not log in as ${email}: ${body.message ?? response.status}`);
  tokens.set(email, body.token);
  return body.token;
}

async function call(method, path, as, body) {
  const headers = { authorization: `Bearer ${await login(as)}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json };
}

function must(result, what) {
  if (result.status >= 300) throw new Error(`${what} failed (${result.status}): ${result.json?.message ?? ''}`);
  return result.json;
}

// Creates an extra-hours request for the student with the first course that fits, and approves it.
async function requestAndApprove(studentId, termId, courses) {
  for (const course of courses) {
    const body = { studentId, termId, courseIds: [course._id], requestedHours: course.creditHours, justification: 'Evaluation data' };
    const preview = await call('POST', '/extra-hours-requests/preview', EVAL_ADVISOR_EMAIL, body);
    if (preview.status !== 200) continue;
    const created = must(await call('POST', '/extra-hours-requests', EVAL_ADVISOR_EMAIL, body), `Extra-hours request for ${studentId}`);
    const id = created.request?._id ?? created._id ?? created.id;
    must(await call('PATCH', `/extra-hours-requests/${id}/decision`, COORDINATOR, { decision: 'approved', note: 'Approved for the evaluation.' }), `Approval for ${studentId}`);
    return { id, course };
  }
  throw new Error(`No course fits as extra hours for ${studentId}.`);
}

async function payByCard(requestId, studentEmail, cardNumber) {
  const started = must(await call('POST', `/extra-hours-finance/requests/${requestId}/gateway-payment`, studentEmail), 'Card checkout');
  const sessionId = String(started.checkoutPath ?? '').split('?')[0].split('/').filter(Boolean).pop();
  const paid = await fetch(`${API}/sandbox-gateway/sessions/${sessionId}/pay`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cardNumber, expiry: '12/30', cvc: '123', holderName: 'Eval Card Payer' })
  });
  if (!paid.ok) throw new Error(`Sandbox card payment failed (${paid.status}).`);
  return must(await call('GET', `/extra-hours-finance/payments/${started.record.id}/result`, studentEmail), 'Payment result');
}

// What each evaluation account needs (see the "case" column in evalData.js).
const PLAN = [
  { studentId: '94-1003', email: 'eval.unpaid@student.guc.edu.eg', steps: [] },
  { studentId: '94-1005', email: 'eval.refund@student.guc.edu.eg', steps: ['wallet'] },
  { studentId: '94-1006', email: 'eval.deferred@student.guc.edu.eg', steps: ['defer'] },
  { studentId: '94-1007', email: 'eval.card@student.guc.edu.eg', steps: ['card-declined', 'card-success'] },
  { studentId: '94-1008', email: 'eval.refunded@student.guc.edu.eg', steps: ['wallet', 'refund'] }
];

async function run() {
  const health = await fetch(`${API}/health`).catch(() => null);
  if (!health?.ok) throw new Error(`The server is not running at ${API}. Start it with "npm run dev" first.`);

  const options = must(await call('GET', '/extra-hours-requests/options', EVAL_ADVISOR_EMAIL), 'Extra-hours options');
  const term = options.terms.find((item) => item.season === 'winter') ?? options.terms[0];
  const courses = options.courses.filter((course) => course.offeringSeasons.includes(term.season));
  const done = [];

  for (const plan of PLAN) {
    const existing = await call('GET', `/extra-hours-requests?studentId=${plan.studentId}`, COORDINATOR);
    const list = existing.json?.requests ?? existing.json?.items ?? [];
    if (list.length) { done.push({ student: plan.studentId, result: 'already prepared (skipped)' }); continue; }

    const { id } = await requestAndApprove(plan.studentId, term._id, courses);
    const results = ['request approved'];
    for (const step of plan.steps) {
      if (step === 'wallet') { must(await call('POST', `/extra-hours-finance/requests/${id}/wallet-payment`, plan.email), 'Wallet payment'); results.push('paid by wallet'); }
      if (step === 'defer') { must(await call('POST', `/extra-hours-finance/requests/${id}/deferral`, plan.email, { confirm: true }), 'Deferral'); results.push('deferred to next installment'); }
      if (step === 'card-declined') { await payByCard(id, plan.email, '4000000000000002'); results.push('card declined'); }
      if (step === 'card-success') { await payByCard(id, plan.email, '4242424242424242'); results.push('card paid'); }
      if (step === 'refund') {
        const records = must(await call('GET', `/extra-hours-finance?search=${plan.studentId}&status=paid`, COORDINATOR), 'Records');
        must(await call('POST', `/extra-hours-finance/${records.records[0].id}/reversal`, COORDINATOR, { reason: 'Evaluation: the student withdrew from the course.' }), 'Refund');
        results.push('refunded');
      }
    }
    done.push({ student: plan.studentId, result: results.join(' -> ') });
  }
  console.table(done);
  console.log('Evaluation payments are ready. Log in with any eval.* account (password Nova@2026).');
}

run().catch((error) => {
  console.error('Evaluation flows failed:', error.message);
  process.exitCode = 1;
});
