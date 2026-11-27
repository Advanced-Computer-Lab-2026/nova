import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import sgMail from '@sendgrid/mail';
import { afterEach, describe, it, mock } from 'node:test';
import AcademicStandingRecord from '../../src/models/AcademicStandingRecord.js';
import AcademicTerm from '../../src/models/AcademicTerm.js';
import User from '../../src/models/User.js';
import { recordAcademicStanding } from '../../src/controllers/academicStandingController.js';

const originalSendGridKey = process.env.SENDGRID_API_KEY;
const originalSenderEmail = process.env.SENDER_EMAIL;

const chain = value => {
  const query = {
    select: () => query,
    sort: () => query,
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
  };
  return query;
};

describe('Req 118 probation warning', () => {
  afterEach(() => {
    mock.restoreAll();
    if (originalSendGridKey === undefined) delete process.env.SENDGRID_API_KEY;
    else process.env.SENDGRID_API_KEY = originalSendGridKey;
    if (originalSenderEmail === undefined) delete process.env.SENDER_EMAIL;
    else process.env.SENDER_EMAIL = originalSenderEmail;
  });

  for (const reverse of [false, true]) {
    it(`sends one warning when probation terms are saved in ${reverse ? 'reverse' : 'chronological'} order`, async () => {
      process.env.SENDGRID_API_KEY = 'test-probation-key';
      process.env.SENDER_EMAIL = 'nova-test@example.com';
      const studentId = new mongoose.Types.ObjectId();
      const firstTerm = { _id: new mongoose.Types.ObjectId(), startDate: new Date('2026-09-01'), academicYear: '2026/2027', season: 'winter' };
      const secondTerm = { _id: new mongoose.Types.ObjectId(), startDate: new Date('2027-02-01'), academicYear: '2026/2027', season: 'spring' };
      let currentTerm = reverse ? secondTerm : firstTerm;
      let currentRecord = { _id: new mongoose.Types.ObjectId(), student: studentId, term: firstTerm._id, standing: 'probation', warningSentAt: null, warningClaimedAt: null };
      const sent = [];
      mock.method(sgMail, 'setApiKey', () => {});
      mock.method(sgMail, 'send', async message => { sent.push(message); });
      mock.method(User, 'findOne', () => chain({ _id: studentId, fullName: 'Student Example', email: 'student@student.guc.edu.eg' }));
      mock.method(AcademicTerm, 'findById', () => chain(currentTerm));
      mock.method(AcademicTerm, 'find', () => chain([firstTerm, secondTerm]));
      mock.method(AcademicStandingRecord, 'findOneAndUpdate', async (filter, update) => {
        if (update.$set?.standing) {
          currentRecord = saved.get(String(currentTerm._id)) || { _id: new mongoose.Types.ObjectId(), term: currentTerm._id, standing: update.$set.standing };
          saved.set(String(currentTerm._id), currentRecord);
          return currentRecord;
        }
        currentRecord = [...saved.values()].find(record => record._id.equals(filter._id));
        return currentRecord;
      });
      const saved = new Map();
      mock.method(AcademicStandingRecord, 'findOne', filter => chain(saved.get(String(filter.term))));
      mock.method(AcademicStandingRecord, 'updateOne', async (_filter, update) => {
        if (update.$set?.warningSentAt) currentRecord.warningSentAt = update.$set.warningSentAt;
        if (update.$unset?.warningClaimedAt) delete currentRecord.warningClaimedAt;
      });
      const respond = async () => {
        let body;
        let status;
        await recordAcademicStanding({ body: { studentId: '61-1001', termId: String(currentTerm._id), standing: 'probation' } }, {
          status: code => { status = code; return { json: value => { body = value; return value; } }; }
        }, error => { throw error; });
        return { status, body };
      };

      const first = await respond();
      assert.equal(first.status, 200);
      assert.equal(first.body.warningSent, false);
      assert.equal(sent.length, 0);
      currentTerm = reverse ? firstTerm : secondTerm;
      const second = await respond();
      assert.equal(second.body.warningSent, true);
      assert.equal(sent.length, 1);
      assert.equal(sent[0].to, 'student@student.guc.edu.eg');
      assert.match(sent[0].text, /two consecutive semesters/i);
      assert.match(sent[0].text, /may be exposed to termination/i);
      assert.ok(saved.get(String(secondTerm._id)).warningSentAt);
      const repeated = await respond();
      assert.equal(repeated.body.warningSent, false);
      assert.equal(sent.length, 1);
    });
  }
});
