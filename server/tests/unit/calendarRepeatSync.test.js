import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveCalendarSlot } from '../../src/services/googleCalendarService.js';

for (const initialStatus of ['confirmed', 'cancelled']) {
  test('repeat sync with an unlisted ' + initialStatus + ' event', async t => {
    const slot = { id: 'abc', extendedProperties: { private: { novaManagedBy: 'nova', novaScheduleId: 's', novaSlotId: 'a' } } };
    const events = new Map([[slot.id, { ...slot, status: initialStatus }]]);
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      const id = url.split('/').pop();
      if (!options.method) return Response.json(events.get(id));
      const body = JSON.parse(options.body);
      if (options.method === 'POST' && events.has(body.id)) {
        return Response.json({ error: { errors: [{ reason: 'duplicate' }] } }, { status: 409 });
      }
      if (options.method === 'PUT') assert.equal(body.id, id);
      events.set(body.id, body);
      return Response.json(body);
    });
    const first = await saveCalendarSlot('token', '/events', slot);
    const second = await saveCalendarSlot('token', '/events', slot, first.id);
    assert.equal(second.id, first.id);
    assert.equal([...events.values()].filter(item => item.status !== 'cancelled').length, 1);
  });
}
