import { it } from 'node:test';
import assert from 'node:assert/strict';
import app from '../../src/app.js';
import requireCoordinator from '../../src/middleware/requireCoordinator.js';
it('removal list, details and decisions require login', async () => {
  const server = app.listen(0);
  try {
    const { port } = server.address();
    for (const [method, path] of [['GET', ''], ['GET', '/507f1f77bcf86cd799439011'], ['PATCH', '/507f1f77bcf86cd799439011/decision']]) {
      const result = await fetch(`http://127.0.0.1:${port}/api/mandatory-removal-requests${path}`, { method });
      assert.equal(result.status, 401);
    }
  } finally { server.close(); }
});
it('only coordinators may access removal review', () => {
  for (const role of ['advisor', 'administrator', 'normal_student', 'advising_student']) {
    const res = { status(code) { assert.equal(code, 403); return this; }, json() {} };
    requireCoordinator({ user: { role } }, res, () => assert.fail('Unexpected access'));
  }
  let called = false;
  requireCoordinator({ user: { role: 'coordinator' } }, {}, () => { called = true; });
  assert.equal(called, true);
});
