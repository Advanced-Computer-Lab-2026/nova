import GraduationPlan from '../models/GraduationPlan.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import ExtraHoursFinancialRecord from '../models/ExtraHoursFinancialRecord.js';
import Role from '../data/enums/role.enum.js';
import StudentSchedule from '../models/StudentSchedule.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import WholeScheduleSwapRequest from '../models/WholeScheduleSwapRequest.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import User from '../models/User.js';
import { getWorkflowSummary, pickCurrentSchedule } from '../services/workflowStatusService.js';

export async function getPendingWork(req, res, next) {
  try {
    const [students, schedules, removalRequests, swapRequests, slotChangeRequests, extraHoursRequests, plans, exams, reversals] = await Promise.all([
      User.find({ role: { $in: [Role.NORMAL_STUDENT, Role.ADVISING_STUDENT] } })
        .select('fullName email role createdAt updatedAt student.studentId student.studentType student.major student.currentSemester student.assignedAdvisor student.standardScheduleTemplate')
        .populate({ path: 'student.assignedAdvisor', select: 'fullName email' }).lean(),
      StudentSchedule.find({}).sort({ updatedAt: -1 }).populate({ path: 'term', select: 'startDate endDate academicYear season advisingDeadline' }).lean(),
      MandatoryCourseRemoval.find({ status: 'pending' })
        .populate({ path: 'student', select: 'fullName email role student.studentId student.major student.currentSemester student.assignedAdvisor' })
        .populate({ path: 'course', select: 'code name' })
        .lean(),
      WholeScheduleSwapRequest.find({ status: { $in: ['open', 'completed'] } })
        .select('requester completedBy status updatedAt createdAt')
        .lean(),
      SlotChangeRequest.find({ status: 'pending' })
        .select('student course status createdAt')
        .populate({ path: 'course', select: 'code name' })
        .lean(),
      ExtraHoursRequest.find({ active: true, decision: { $in: ['pending', 'approved'] } })
        .select('student decision settlementStatus items createdAt updatedAt')
        .lean(),
      GraduationPlan.find({ status: 'submitted' }).select('student submittedAt').lean(),
      ExitExamRequest.find({ status: 'pending' }).select('student createdAt').lean(),
      ExtraHoursFinancialRecord.find({ status: { $in: ['paid', 'outstanding'] }, 'reversalRequest.at': { $exists: true } })
        .select('student reversalRequest.at').lean()
    ]);
    const schedulesByStudent = new Map();
    for (const schedule of schedules) {
      const key = String(schedule.student);
      const list = schedulesByStudent.get(key) || [];
      list.push(schedule);
      schedulesByStudent.set(key, list);
    }
    const requestsByStudent = new Map();
    const addRequest = (studentId, request) => {
      if (!studentId) return;
      const key = String(studentId);
      const requests = requestsByStudent.get(key) || [];
      requests.push(request);
      requestsByStudent.set(key, requests);
    };
    for (const [type, records] of [['Graduation plan', plans], ['Exit exam', exams], ['Financial reversal', reversals]]) {
      for (const request of records) addRequest(request.student, {
        id: String(request._id), type, pending: true, status: 'Pending Coordinator decision',
        submittedAt: request.submittedAt ?? request.reversalRequest?.at ?? request.createdAt
      });
    }
    for (const request of removalRequests) {
      if (!request.student) continue;
      addRequest(request.student._id, {
        id: String(request._id), pending: true,
        type: 'Mandatory-course removal',
        status: 'Pending coordinator decision',
        courseCode: request.course?.code || null,
        courseName: request.course?.name || null,
        submittedAt: request.createdAt
      });
    }
    for (const request of swapRequests) {
      const entry = {
        id: String(request._id), type: 'Whole schedule swap',
        status: request.status === 'open' ? 'Open' : 'Completed',
        pending: request.status === 'open', submittedAt: request.createdAt,
        updatedAt: request.updatedAt
      };
      addRequest(request.requester, entry);
      if (request.status === 'completed' && request.completedBy && String(request.completedBy) !== String(request.requester)) {
        addRequest(request.completedBy, { ...entry, status: 'Completed as swap partner' });
      }
    }
    for (const request of slotChangeRequests) {
      const course = request.course || {};
      addRequest(request.student, {
        id: String(request._id), type: 'Slot change', status: 'Pending Advisor decision', pending: true,
        courseCode: course.code || null, courseName: course.name || null, submittedAt: request.createdAt
      });
    }
    for (const request of extraHoursRequests) {
      const needsDecision = request.decision === 'pending';
      const needsSettlement = request.decision === 'approved' && request.settlementStatus === 'awaiting_payment_choice';
      const settlementLabel = {
        deferred_to_next_installment: 'Deferred to Next Installment',
        paid: 'Paid', failed: 'Payment Failed', cancelled: 'Payment Cancelled'
      }[request.settlementStatus];
      if (!needsDecision && !needsSettlement && !settlementLabel) continue;
      addRequest(request.student, {
        id: String(request._id), type: 'Extra hours',
        status: needsDecision ? 'Pending Coordinator decision' : needsSettlement ? 'Awaiting student payment choice' : settlementLabel,
        pending: needsDecision || needsSettlement || ['failed', 'cancelled'].includes(request.settlementStatus), submittedAt: request.createdAt,
        courseCodes: (request.items || []).map(item => item.code).filter(Boolean)
      });
    }
    let work = students.map(student => {
      const schedule = pickCurrentSchedule(schedulesByStudent.get(String(student._id)) || []);
      const summary = getWorkflowSummary({
        student,
        schedule,
        hasAdvisor: Boolean(student.student?.assignedAdvisor)
      });
      const studentRequests = requestsByStudent.get(String(student._id)) || [];
      const awaitingRequests = studentRequests.filter(request => request.pending);
      const assignedAdvisor = student.student?.assignedAdvisor;
      const requestTypes = [...new Set([
        ...studentRequests.map(request => request.type),
        ...(schedule?.status === 'ready_for_student_review' ? ['Student review'] : [])
      ].filter(Boolean))];
      const openSwap = studentRequests.find(request => request.type === 'Whole schedule swap' && request.status === 'Open');
      const completedSwap = studentRequests.find(request => request.type === 'Whole schedule swap' && request.status.startsWith('Completed'));
      const slotChange = awaitingRequests.find(request => request.type === 'Slot change');
      const extraHours = awaitingRequests.find(request => request.type === 'Extra hours');
      const needsApproval = awaitingRequests.some(request => ['Mandatory-course removal', 'Graduation plan', 'Exit exam', 'Financial reversal'].includes(request.type));
      const deferredExtraHours = studentRequests.find(request => request.type === 'Extra hours' && request.status === 'Deferred to Next Installment');
      const workflowStatus = student.role === Role.NORMAL_STUDENT
        ? openSwap ? 'Swap Request Open' : completedSwap ? 'Swap Completed' : summary.workflowStatus
        : slotChange ? 'Change Request Pending'
          : extraHours?.status === 'Pending Coordinator decision' ? 'Pending Approval'
            : extraHours?.status === 'Awaiting student payment choice' ? 'Awaiting Payment Choice'
              : extraHours?.status === 'Payment Failed' || extraHours?.status === 'Payment Cancelled' ? 'Awaiting Payment Retry'
              : needsApproval ? 'Pending Approval'
              : schedule?.status === 'processed' ? 'Processed'
                : deferredExtraHours ? 'Deferred to Next Installment'
                  : schedule?.status === 'ready_for_student_review' ? 'Ready for Student Review'
                    : summary.workflowStatus;
      const blockingStep = awaitingRequests.length
        ? awaitingRequests.map(request => request.status).join('; ')
        : openSwap ? 'Waiting for another student to complete the group swap' : workflowStatus === 'Ready for Student Review' ? 'Awaiting student review' : summary.blockingStep;
      return {
        id: String(student._id), studentId: student.student?.studentId || '', fullName: student.fullName,
        email: student.email, studentType: student.role === Role.ADVISING_STUDENT ? 'Advising Student' : 'Normal Student',
        major: student.student?.major || '', currentSemester: student.student?.currentSemester ?? null,
        advisor: assignedAdvisor ? { id: String(assignedAdvisor._id), fullName: assignedAdvisor.fullName, email: assignedAdvisor.email } : null,
        status: workflowStatus || 'Not Started',
        blockingStep,
        requestType: awaitingRequests[0]?.type || studentRequests[0]?.type || (schedule?.status === 'ready_for_student_review' ? 'Student review' : 'Schedule'),
        requestTypes,
        awaitingRequests,
        requests: studentRequests,
        updatedAt: schedule?.updatedAt || student.updatedAt || student.createdAt,
        term: schedule?.term ? { academicYear: schedule.term.academicYear, season: schedule.term.season, advisingDeadline: schedule.term.advisingDeadline } : null
      };
    });
    const { studentType, requestType, advisor, search } = req.query;
    if (studentType) work = work.filter(item => item.studentType.toLowerCase() === String(studentType).toLowerCase());
    if (requestType) work = work.filter(item => (item.requestTypes.length ? item.requestTypes : ['Schedule']).some(type => type.toLowerCase() === String(requestType).toLowerCase()));
    if (advisor) work = work.filter(item => item.advisor?.id === advisor || item.advisor?.fullName.toLowerCase().includes(String(advisor).toLowerCase()));
    if (search) {
      const term = String(search).toLowerCase();
      work = work.filter(item => [item.studentId, item.fullName, item.email].some(value => String(value).toLowerCase().includes(term)));
    }
    const grouped = (key) => {
      const groups = new Map();
      for (const item of work) {
        const names = key === 'advisor'
          ? [item.advisor?.fullName || 'Unassigned']
          : key === 'requestType'
            ? (item.requestTypes.length ? item.requestTypes : ['Schedule'])
            : [item[key] || 'Unassigned'];
        for (const name of new Set(names)) {
          const group = groups.get(name) || { name, count: 0, pending: 0 };
          group.count += 1;
          if (key === 'requestType' ? item.awaitingRequests.some(request => request.type === name) : Boolean(item.blockingStep)) group.pending += 1;
          groups.set(name, group);
        }
      }
      return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
    };
    return res.json({
      summary: { totalStudents: work.length, pending: work.filter(item => item.blockingStep).length, awaitingStudentReview: work.filter(item => item.status === 'Ready for Student Review').length, awaitingRequests: work.reduce((total, item) => total + item.awaitingRequests.length, 0) },
      groups: { studentType: grouped('studentType'), requestType: grouped('requestType'), advisor: grouped('advisor') },
      students: work
    });
  } catch (error) { return next(error); }
}
