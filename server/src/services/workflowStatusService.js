import Role from '../data/enums/role.enum.js';
import { ScheduleStatus } from './scheduleViewService.js';

// Req 6: a student's scheduling workflow status is calculated from completed workflow
// actions (their schedule and advisor assignment). Nobody sets it by hand, so the stored
// student.scheduleStatus and student.blockingStep fields on User are not used.

export const WorkflowStatus = Object.freeze({
  // Normal students
  SCHEDULE_ASSIGNED: 'Schedule Assigned',
  // Advising students
  NOT_STARTED: 'Not Started',
  DRAFT: 'Draft',
  READY_FOR_STUDENT_REVIEW: 'Ready for Student Review',
  PROCESSED: 'Processed'
});

// Sprint 2: these statuses need data that does not exist yet. When a requirement below
// is built, add its status to WorkflowStatus and check for it in the matching function.
//
// Normal students (normalStudentWorkflow):
//   'Swap Request Open'            - req 35: the student has an open whole-schedule swap request.
//   'Swap Completed'               - req 37: another student completed the swap request.
//   'Swap Withdrawn'               - req 39: the student withdrew their swap request.
//   'Swap Expired'                 - req 35 + 38: the request was still open at the swap deadline (req 16).
//
// Advising students (advisingStudentWorkflow):
//   'Change Request Pending'       - req 40: a slot-change request is Pending (resolved by req 48).
//   'Pending Approval'             - req 83 + 87: an extra-hours request is waiting for the Coordinator.
//   'Awaiting Payment Choice'      - req 87 + 90: an approved extra-hours request has no payment choice yet.
//   'Deferred to Next Installment' - req 92: the student chose to pay with the next installment.
//   'Ready to Process'             - req 40-48 + 87-92: reviewed, with no pending requests, approvals
//                                    or payments left, so it can be processed (req 81).
//   'Reopened'                     - req 82: a processed schedule was reopened (needs reopen history).

export const BlockingStep = Object.freeze({
  NO_STANDARD_GROUP: 'Coordinator must assign a standard schedule group',
  NO_ADVISOR: 'No Advisor assigned',
  CREATE_DRAFT: 'Advisor must create a draft schedule',
  COMPLETE_DRAFT: 'Advisor must complete the draft and mark it Ready for Student Review',
  PROCESS_SCHEDULE: 'Schedule must be processed'
});

// Same rule as findCurrentSchedule() in scheduleViewService.js, so the directory and the
// schedule view (req 31) agree: the schedule of the term running today, otherwise the
// schedule of the most recent term. Works on schedules that are already loaded.
export function pickCurrentSchedule(schedules, now = new Date()) {
  if (!schedules?.length) {
    return null;
  }

  const running = schedules.find(
    (schedule) => schedule.term && schedule.term.startDate <= now && now <= schedule.term.endDate
  );

  if (running) {
    return running;
  }

  const startOf = (schedule) => schedule.term?.startDate?.getTime() ?? 0;
  return [...schedules].sort((a, b) => startOf(b) - startOf(a))[0];
}

function normalStudentWorkflow(schedule) {
  // Sprint 2: check the swap-request statuses (req 35-39) here first.
  if (schedule?.status === ScheduleStatus.PROCESSED) {
    return { workflowStatus: WorkflowStatus.SCHEDULE_ASSIGNED, blockingStep: null };
  }

  // No processed schedule yet: none of the normal-student statuses apply.
  return { workflowStatus: null, blockingStep: BlockingStep.NO_STANDARD_GROUP };
}

function advisingStudentWorkflow(schedule, hasAdvisor) {
  // Sprint 2: check the request, approval, payment and reopen statuses here first.
  switch (schedule?.status) {
    case ScheduleStatus.DRAFT:
      return { workflowStatus: WorkflowStatus.DRAFT, blockingStep: BlockingStep.COMPLETE_DRAFT };
    case ScheduleStatus.READY_FOR_STUDENT_REVIEW:
      return {
        workflowStatus: WorkflowStatus.READY_FOR_STUDENT_REVIEW,
        blockingStep: BlockingStep.PROCESS_SCHEDULE
      };
    case ScheduleStatus.PROCESSED:
      return { workflowStatus: WorkflowStatus.PROCESSED, blockingStep: null };
    default:
      return {
        workflowStatus: WorkflowStatus.NOT_STARTED,
        blockingStep: hasAdvisor ? BlockingStep.CREATE_DRAFT : BlockingStep.NO_ADVISOR
      };
  }
}

// Last update time: the most recent workflow event, which is a change to the current
// schedule or an advisor (re)assignment. Falls back to when the student account was created.
function latestWorkflowUpdate(student, schedule, latestAssignmentAt) {
  const times = [schedule?.updatedAt, latestAssignmentAt]
    .filter(Boolean)
    .map((value) => new Date(value).getTime());

  return times.length ? new Date(Math.max(...times)) : student.createdAt ?? null;
}

// Returns { workflowStatus, blockingStep, lastUpdatedAt } for one student.
// workflowStatus and blockingStep are null when nothing applies (shown as "—").
export function getWorkflowSummary({ student, schedule, hasAdvisor, latestAssignmentAt }) {
  const workflow = student.role === Role.ADVISING_STUDENT
    ? advisingStudentWorkflow(schedule, hasAdvisor)
    : normalStudentWorkflow(schedule);

  return {
    ...workflow,
    lastUpdatedAt: latestWorkflowUpdate(student, schedule, latestAssignmentAt)
  };
}
