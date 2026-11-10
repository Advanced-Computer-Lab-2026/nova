import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 5000}/api`;
const PASSWORD = process.env.SEED_PASSWORD ?? 'Nova@2026';
async function call(method, path, { token, body } = {}) {
  const response = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}
async function login(email) {
  const result = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(result.status, 200, 'Seeded API login failed for ' + email);
  return result.data.token;
}
describe('Req70 eligibility API authorization and validation', () => {
  it('allows Advisors and Coordinators and rejects other roles', async () => {
    const advisor = await login('advisor2.nova@guc.edu.eg');
    const coordinator = await login('coordinator.nova@guc.edu.eg');
    const student = await login('student02.nova@student.guc.edu.eg');
    const advisorTerms = await call('GET', '/advising-course-eligibility/terms', { token: advisor });
    const coordinatorTerms = await call('GET', '/advising-course-eligibility/terms', { token: coordinator });
    const studentTerms = await call('GET', '/advising-course-eligibility/terms', { token: student });
    assert.equal(advisorTerms.status, 200);
    assert.equal(coordinatorTerms.status, 200);
    assert.equal(studentTerms.status, 403);
    assert.ok(Array.isArray(advisorTerms.data.terms));
  });
  it('rejects a malformed selected term', async () => {
    const coordinator = await login('coordinator.nova@guc.edu.eg');
    const response = await call('GET', '/advising-course-eligibility/students/61-1001/courses?termId=invalid', { token: coordinator });
    assert.equal(response.status, 400);
    assert.match(response.data.message, /termId/);
  });
});
