import GraduationPlan from '../../src/models/GraduationPlan.js';
import ExitExamRequest from '../../src/models/ExitExamRequest.js';
import ExtraHoursFinancialRecord from '../../src/models/ExtraHoursFinancialRecord.js';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import ExtraHoursRequest from '../../src/models/ExtraHoursRequest.js';
import MandatoryCourseRemoval from '../../src/models/MandatoryCourseRemoval.js';
import SlotChangeRequest from '../../src/models/SlotChangeRequest.js';
import StudentSchedule from '../../src/models/StudentSchedule.js';
import User from '../../src/models/User.js';
import WholeScheduleSwapRequest from '../../src/models/WholeScheduleSwapRequest.js';
import { getPendingWork } from '../../src/controllers/pendingWorkController.js';

const query = value => {
  const chain = {
    select: () => chain,
    populate: () => chain,
    sort: () => chain,
    lean: async () => value
  };
  return chain;
};

async function loadDashboard({ students, swaps = [], slotChanges = [], extraHours = [], schedules = [], plans = [], exams = [], reversals = [] }) {
  mock.method(User, 'find', () => query(students));
  mock.method(StudentSchedule, 'find', () => query(schedules));
  mock.method(GraduationPlan, 'find', () => query(plans));
  mock.method(ExitExamRequest, 'find', () => query(exams));
  mock.method(ExtraHoursFinancialRecord, 'find', () => query(reversals));
  mock.method(MandatoryCourseRemoval, 'find', () => query([]));
  mock.method(WholeScheduleSwapRequest, 'find', () => query(swaps));
  mock.method(SlotChangeRequest, 'find', () => query(slotChanges));
  mock.method(ExtraHoursRequest, 'find', () => query(extraHours));
  let result;
  await getPendingWork({ query: {} }, { json: value => { result = value; return value; } }, error => { throw error; });
  return result;
}

describe('Req 122 coordinator pending-work dashboard', () => {
  afterEach(() => mock.restoreAll());

  it('distinguishes student review from pending coordinator decisions', async () => {
    const students = ['review', 'approval'].map(_id => ({ _id, role: 'advising_student', student: { assignedAdvisor: { _id: 'advisor' } } }));
    const pending = [{ _id: 'request', student: 'approval' }];
    const result = await loadDashboard({ students, schedules: [{ student: 'review', status: 'ready_for_student_review' }],
      plans: pending, exams: pending, reversals: pending });
    assert.equal(result.students[0].status, 'Ready for Student Review');
    assert.equal(result.students[0].blockingStep, 'Awaiting student review');
    assert.equal(result.students[1].status, 'Pending Approval');
    assert.deepEqual(result.students[1].requestTypes, ['Graduation plan', 'Exit exam', 'Financial reversal']);
  });

  it('derives open and completed swap states for both students', async () => {
    const students = [
      { _id: 'normal-open', fullName: 'Open Student', email: 'open@student.guc.edu.eg', role: 'normal_student', student: { studentId: '61-1001' } },
      { _id: 'normal-completed', fullName: 'Completed Student', email: 'done@student.guc.edu.eg', role: 'normal_student', student: { studentId: '61-1002' } }
    ];
    const dashboard = await loadDashboard({ students, swaps: [
      { _id: 'swap-open', requester: 'normal-open', status: 'open', createdAt: new Date('2026-11-01') },
      { _id: 'swap-done', requester: 'normal-open', completedBy: 'normal-completed', status: 'completed', createdAt: new Date('2026-11-02'), updatedAt: new Date('2026-11-03') }
    ] });
    const open = dashboard.students.find(student => student.id === 'normal-open');
    const completed = dashboard.students.find(student => student.id === 'normal-completed');
    assert.equal(open.status, 'Swap Request Open');
    assert.ok(open.requests.some(request => request.status === 'Completed'));
    assert.equal(completed.status, 'Swap Completed');
    assert.equal(dashboard.groups.requestType.find(group => group.name === 'Whole schedule swap').count, 2);
  });

  it('surfaces pending slot changes and extra-hours approval and settlement blockers', async () => {
    const student = { _id: 'advising-1', fullName: 'Advising Student', email: 'advising@student.guc.edu.eg', role: 'advising_student', student: { studentId: '61-2001', assignedAdvisor: { _id: 'advisor-1', fullName: 'Advisor A', email: 'a@guc.edu.eg' } } };
    const dashboard = await loadDashboard({ students: [student], slotChanges: [
      { _id: 'slot-change-1', student: student._id, status: 'pending', course: { code: 'CSEN401', name: 'Graphics' }, createdAt: new Date() }
    ], extraHours: [
      { _id: 'hours-pending', student: student._id, decision: 'pending', settlementStatus: 'not_available', items: [{ code: 'CSEN401' }], createdAt: new Date() },
      { _id: 'hours-pay', student: student._id, decision: 'approved', settlementStatus: 'awaiting_payment_choice', items: [{ code: 'CSEN402' }], createdAt: new Date() },
      { _id: 'hours-failed', student: student._id, decision: 'approved', settlementStatus: 'failed', items: [{ code: 'CSEN403' }], createdAt: new Date() },
      { _id: 'hours-deferred', student: student._id, decision: 'approved', settlementStatus: 'deferred_to_next_installment', items: [{ code: 'CSEN404' }], createdAt: new Date() }
    ] });
    const row = dashboard.students[0];
    assert.equal(row.status, 'Change Request Pending');
    assert.equal(row.awaitingRequests.length, 4);
    assert.ok(row.requestTypes.includes('Slot change'));
    assert.ok(row.requestTypes.includes('Extra hours'));
    assert.ok(row.requests.some(request => request.status === 'Payment Failed'));
    assert.ok(row.requests.some(request => request.status === 'Deferred to Next Installment'));
    assert.equal(dashboard.summary.awaitingRequests, 4);
  });
});
