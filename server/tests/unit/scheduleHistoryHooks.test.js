import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { afterEach, describe, it, mock } from 'node:test';
import Notification from '../../src/models/Notification.js';
import ScheduleActivity from '../../src/models/ScheduleActivity.js';
import StudentSchedule from '../../src/models/StudentSchedule.js';
import User from '../../src/models/User.js';
import { requestContext, setCurrentActor } from '../../src/services/requestContext.js';

const actor = { _id: new mongoose.Types.ObjectId(), fullName: 'Coordinator Example', email: 'coord@guc.edu.eg', role: 'coordinator' };
const student = { _id: new mongoose.Types.ObjectId(), role: 'advising_student', fullName: 'Student Example', student: { studentId: '61-1001' } };
let previousSchedule;
const queryChain = value => {
  const chain = { select: () => chain, lean: async () => value, then: (resolve, reject) => Promise.resolve(value).then(resolve, reject) };
  return chain;
};

function hook(list, name) {
  return list.find(entry => entry.fn.name === name).fn;
}

async function transition({ previousStatus, status, scheduleVersion = 0, reopeningReason }) {
  previousSchedule = { _id: new mongoose.Types.ObjectId(), student: student._id, status: previousStatus, scheduleVersion };
  if (!StudentSchedule.findOne.mock) mock.method(StudentSchedule, 'findOne', () => queryChain(previousSchedule));
  if (!User.findById.mock) mock.method(User, 'findById', () => queryChain(student));
  const query = {
    model: StudentSchedule,
    getQuery: () => ({ _id: new mongoose.Types.ObjectId() }),
    getUpdate: () => ({ $set: { status, ...(reopeningReason ? { reopeningReason } : {}) } }),
    setUpdate(update) { this.update = update; },
    setOptions(options) { this.options = options; },
    getOptions: () => ({})
  };
  let preRun;
  requestContext({}, {}, () => {
    setCurrentActor(actor);
    preRun = hook(StudentSchedule.schema.s.hooks._pres.get('findOneAndUpdate'), 'prepareWorkflowTransition').call(query);
  });
  await preRun;
  return query;
}

describe('Req 123 schedule history hooks', () => {
  afterEach(() => mock.restoreAll());

  it('records the actor and increments the schedule version when processing atomically', async () => {
    const query = await transition({ previousStatus: 'ready_for_student_review', status: 'processed', scheduleVersion: 2 });
    assert.equal(query.update.$set.scheduleVersion, 3);
    assert.equal(query.$novaWorkflowTransition.action, 'processed');
    assert.equal(query.$novaWorkflowTransition.actor.email, actor.email);
    assert.equal(query.$novaWorkflowTransition.studentNumber, student.student.studentId);
  });

  it('requires a reopening reason and retains it with the reopen history transition', async () => {
    await assert.rejects(transition({ previousStatus: 'processed', status: 'draft' }), /reason is required/);
    mock.restoreAll();
    const query = await transition({ previousStatus: 'processed', status: 'draft', scheduleVersion: 3, reopeningReason: '  Corrected a timetable clash  ' });
    assert.equal(query.$novaWorkflowTransition.action, 'reopened');
    assert.equal(query.update.$set.reopeningReason, '  Corrected a timetable clash  ');
    assert.equal(query.$novaWorkflowTransition.actor.fullName, actor.fullName);
  });

  it('writes the processed and reopened history rows with staff identity and version', async () => {
    const activities = [];
    mock.method(ScheduleActivity, 'create', async entry => { activities.push(entry); return entry; });
    mock.method(Notification, 'create', async entry => entry);
    const query = await transition({ previousStatus: 'ready_for_student_review', status: 'processed', scheduleVersion: 4 });
    const processed = { _id: new mongoose.Types.ObjectId(), student: student._id, scheduleVersion: 5, $locals: {}, $session: () => null };
    await hook(StudentSchedule.schema.s.hooks._posts.get('findOneAndUpdate'), 'recordAtomicWorkflowTransition').call(query, processed);

    const reopenQuery = await transition({ previousStatus: 'processed', status: 'draft', scheduleVersion: 5, reopeningReason: 'Advisor corrected placement' });
    const reopened = { _id: processed._id, student: student._id, scheduleVersion: 5, reopeningReason: 'Advisor corrected placement', $locals: {}, $session: () => null };
    await hook(StudentSchedule.schema.s.hooks._posts.get('findOneAndUpdate'), 'recordAtomicWorkflowTransition').call(reopenQuery, reopened);
    assert.deepEqual(activities.map(entry => [entry.action, entry.scheduleVersion, entry.staffFullName, entry.staffEmail, entry.staffRole]), [
      ['processed', 5, actor.fullName, actor.email, actor.role],
      ['reopened', 5, actor.fullName, actor.email, actor.role]
    ]);
    assert.equal(activities[1].reopeningReason, 'Advisor corrected placement');
  });
});
