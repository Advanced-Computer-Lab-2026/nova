import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { luhnValid, validateCard } from '../../src/services/sandboxGatewayService.js';
import { buildSearchFilter, formatRecord, newReference, zonedDayStart } from '../../src/services/extraHoursPaymentService.js';

// Reqs 90-100: pure rules of the extra-hours payment feature (no database needed).

describe('Req 91 sandbox gateway card validation', () => {
  const card = (cardNumber, extra = {}) => ({ cardNumber, expiry: '12/30', cvc: '123', holderName: 'Omar Hany', ...extra });
  const now = new Date('2026-11-18T10:00:00Z');

  it('accepts the success test card and reports only the brand', () => {
    const result = validateCard(card('4242 4242 4242 4242'), now);
    assert.deepEqual(result, { brand: 'Visa', outcome: 'succeeded', message: undefined });
  });

  it('turns the decline and insufficient-funds test cards into failures', () => {
    assert.equal(validateCard(card('4000000000000002'), now).outcome, 'failed');
    assert.match(validateCard(card('4000-0000-0000-9995'), now).message, /insufficient funds/);
  });

  it('rejects invalid numbers, expired cards, bad CVCs and missing names', () => {
    assert.throws(() => validateCard(card('4242424242424241'), now), /valid card number/);
    assert.throws(() => validateCard(card('4242424242424242', { expiry: '10/26' }), now), /expired/);
    assert.throws(() => validateCard(card('4242424242424242', { expiry: '13/30' }), now), /MM\/YY/);
    assert.throws(() => validateCard(card('4242424242424242', { cvc: '12' }), now), /security code/);
    assert.throws(() => validateCard(card('4242424242424242', { holderName: '  ' }), now), /name on the card/);
  });

  it('treats the current month as not yet expired', () => {
    assert.equal(validateCard(card('4242424242424242', { expiry: '11/26' }), now).outcome, 'succeeded');
  });

  it('implements the Luhn check', () => {
    assert.equal(luhnValid('4242424242424242'), true);
    assert.equal(luhnValid('4242424242424243'), false);
  });
});

describe('Reqs 92 and 94 references', () => {
  it('uses the prefix, the university calendar day and 8 hex characters', () => {
    // 23:30 UTC on 17 November is already 18 November in Cairo.
    assert.match(newReference('TXN', new Date('2026-11-17T23:30:00Z')), /^TXN-20261118-[0-9A-F]{8}$/);
    assert.match(newReference('DEF'), /^DEF-\d{8}-[0-9A-F]{8}$/);
  });
});

describe('Req 99 search', () => {
  it('matches a student ID exactly', () => {
    assert.deepEqual(buildSearchFilter('61-1003').$or[0], { studentNumber: '61-1003' });
  });

  it('matches a full request ID and the last characters of one', () => {
    const full = buildSearchFilter('6afccff92bc5cd2441b9878b');
    assert.ok(full.$or.some(condition => condition.request === '6afccff92bc5cd2441b9878b'));
    const short = buildSearchFilter('…41b9878b');
    assert.ok(short.$or.some(condition => condition.$expr));
  });

  it('matches transaction and deferred-charge references with or without their date part, in any case', () => {
    const full = buildSearchFilter('txn-20261118-7fd54c79').$or.find(condition => condition.transactionReference);
    assert.ok(full.transactionReference.test('TXN-20261118-7FD54C79'));
    const short = buildSearchFilter('DEF-236D858A').$or.find(condition => condition.deferredChargeReference);
    assert.ok(short.deferredChargeReference.test('DEF-20261117-236D858A'));
    assert.ok(!short.deferredChargeReference.test('DEF-20261117-236D858B'));
  });

  it('escapes regular-expression characters and ignores empty searches', () => {
    assert.equal(buildSearchFilter(''), null);
    assert.equal(buildSearchFilter('   '), null);
    const filter = buildSearchFilter('a.*');
    assert.equal(filter.$or.length, 1);
    assert.throws(() => buildSearchFilter('x'.repeat(61)), /Invalid search/);
  });
});

describe('Req 100 date filter', () => {
  it('starts each day at midnight in Cairo, including summer time', () => {
    assert.equal(zonedDayStart('2026-11-18', 'Africa/Cairo').toISOString(), '2026-11-17T22:00:00.000Z');
    assert.equal(zonedDayStart('2026-07-01', 'Africa/Cairo').toISOString(), '2026-06-30T21:00:00.000Z');
  });
});

describe('Reqs 97 and 98 record format', () => {
  it('exposes a document only for paid and deferred records, and the checkout only while open', () => {
    const base = { _id: 'r1', request: 'q1', studentNumber: '61-1003', amount: 3200, currency: 'EGP', settlementOption: 'pay_now', method: 'gateway', attempt: 2, recordDate: new Date(), gatewaySessionId: 'cs_test_x' };
    assert.equal(formatRecord({ ...base, status: 'paid', transactionReference: 'TXN-1' }).hasDocument, true);
    assert.equal(formatRecord({ ...base, status: 'failed' }).hasDocument, false);
    assert.equal(formatRecord({ ...base, status: 'pending' }).gatewaySessionId, 'cs_test_x');
    assert.equal(formatRecord({ ...base, status: 'paid' }).gatewaySessionId, undefined);
    assert.equal(formatRecord({ ...base, status: 'outstanding', settlementOption: 'next_installment', deferredChargeReference: 'DEF-1' }).reference, 'DEF-1');
  });
});
