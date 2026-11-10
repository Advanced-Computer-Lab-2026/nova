import Role from '../data/enums/role.enum.js';
import StudentSchedule from '../models/StudentSchedule.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import SlotChangeRequest, { SlotChangeStatus } from '../models/SlotChangeRequest.js';
import User from '../models/User.js';

function systemStatus(student, schedule) {
  if (!schedule) {
    if (student.role === Role.NORMAL_STUDENT) {
      return student.student?.standardScheduleTemplate
        ? { status: 'Schedule Assigned', blockingStep: 'Schedule has not been processed' }
        : { status: 'Not Started', blockingStep: 'Standard schedule assignment' };
    }
    return { status: 'Not Started', blockingStep: 'Advisor schedule draft' };
  }
  if (student.role === Role.NORMAL_STUDENT) {
    return { status: 'Schedule Assigned', blockingStep: null };
  }
  if (schedule.status === 'draft' && schedule.reopeningReason) {
    return { status: 'Reopened', blockingStep: 'Update the schedule after reopening' };
  }
  if (schedule.status === 'draft') return { status: 'Draft', blockingStep: 'Complete and validate schedule' };
  if (schedule.status === 'ready_for_student_review') return { status: 'Ready for Student Review', blockingStep: 'Student review or staff processing' };
  return { status: 'Processed', blockingStep: null };
}

export async function getPendingWork(req, res, next) {
  try {
    const [students, schedules, removalRequests, slotChangeRequests] = await Promise.all([
      User.find({ role: { $in: [Role.NORMAL_STUDENT, Role.ADVISING_STUDENT] } })
        .select('fullName email role student.studentId student.studentType student.major student.currentSemester student.assignedAdvisor student.standardScheduleTemplate student.scheduleStatus student.blockingStep')
        .populate({ path: 'student.assignedAdvisor', select: 'fullName email' }).lean(),
      StudentSchedule.find({}).sort({ updatedAt: -1 }).populate({ path: 'term', select: 'academicYear season advisingDeadline' }).lean(),
      MandatoryCourseRemoval.find({ status: 'pending' })
        .populate({ path: 'student', select: 'fullName email role student.studentId' })
        .populate({ path: 'course', select: 'code name' }).sort({ createdAt: -1 }).lean(),
      SlotChangeRequest.find({ status: SlotChangeStatus.PENDING })
        .populate({ path: 'student', select: 'fullName email role student.studentId' })
        .populate({ path: 'course', select: 'code name' }).sort({ createdAt: -1 }).lean()
    ]);
    const latestSchedules = new Map();
    for (const schedule of schedules) {
      const key = String(schedule.student);
      if (!latestSchedules.has(key)) latestSchedules.set(key, schedule);
    }
    const requestsByStudent = new Map();
    for (const request of removalRequests) {
      if (!request.student) continue;
      const key = String(request.student._id);
      const requests = requestsByStudent.get(key) || [];
      requests.push({
        id: String(request._id),
        type: 'Mandatory-course removal',
        status: 'Pending coordinator decision',
        courseCode: request.course?.code || null,
        courseName: request.course?.name || null,
        submittedAt: request.createdAt
      });
      requestsByStudent.set(key, requests);
    }
    for (const request of slotChangeRequests) {
      if (!request.student) continue;
      const key = String(request.student._id);
      const requests = requestsByStudent.get(key) || [];
      requests.push({
        id: String(request._id),
        type: 'Slot-change request',
        status: 'Pending Advisor or Coordinator decision',
        courseCode: request.course?.code || null,
        courseName: request.course?.name || null,
        submittedAt: request.createdAt
      });
      requestsByStudent.set(key, requests);
    }
    let work = students.map(student => {
      const schedule = latestSchedules.get(String(student._id));
      const derived = systemStatus(student, schedule);
      const awaitingRequests = requestsByStudent.get(String(student._id)) || [];
      const requestTypes = [...new Set([
        ...(schedule?.status === 'ready_for_student_review' ? ['Student review'] : []),
        ...awaitingRequests.map(request => request.type)
      ])];
      return {
        id: String(student._id), studentId: student.student?.studentId || '', fullName: student.fullName,
        email: student.email, studentType: student.role === Role.ADVISING_STUDENT ? 'Advising Student' : 'Normal Student',
        major: student.student?.major || '', currentSemester: student.student?.currentSemester ?? null,
        advisor: student.student?.assignedAdvisor ? { id: String(student.student.assignedAdvisor._id), fullName: student.student.assignedAdvisor.fullName, email: student.student.assignedAdvisor.email } : null,
        status: awaitingRequests.some(request => request.type === 'Mandatory-course removal')
          ? 'Pending Approval'
          : awaitingRequests.some(request => request.type === 'Slot-change request')
            ? 'Change Request Pending'
            : derived.status,
        blockingStep: awaitingRequests.length
          ? awaitingRequests.some(request => request.type === 'Mandatory-course removal')
            ? 'Coordinator must review the pending mandatory-course removal request'
            : 'Advisor or Coordinator must decide the pending slot-change request'
          : derived.blockingStep,
        requestType: requestTypes[0] || (schedule?.status === 'ready_for_student_review' ? 'Student review' : 'Schedule'),
        requestTypes,
        awaitingRequests,
        updatedAt: schedule?.updatedAt || student.updatedAt,
        term: schedule?.term ? { academicYear: schedule.term.academicYear, season: schedule.term.season, advisingDeadline: schedule.term.advisingDeadline } : null
      };
    });
    const { studentType, requestType, advisor, search } = req.query;
    if (studentType) work = work.filter(item => item.studentType.toLowerCase() === String(studentType).toLowerCase());
    if (requestType) work = work.filter(item => (item.requestTypes.length ? item.requestTypes : [item.requestType]).some(type => type.toLowerCase() === String(requestType).toLowerCase()));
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
            ? (item.requestTypes.length ? item.requestTypes : [item.requestType || 'Schedule'])
            : [item[key] || 'Unassigned'];
        for (const name of new Set(names)) {
          const group = groups.get(name) || { name, count: 0, pending: 0 };
          group.count += 1;
          if (item.blockingStep) group.pending += 1;
          groups.set(name, group);
        }
      }
      return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
    };
    return res.json({
      summary: {
        totalStudents: work.length,
        pending: work.filter(item => item.blockingStep).length,
        awaitingStudentReview: work.filter(item => item.status === 'Ready for Student Review').length,
        awaitingRequests: work.reduce((total, item) => total + item.awaitingRequests.length, 0)
      },
      groups: { studentType: grouped('studentType'), requestType: grouped('requestType'), advisor: grouped('advisor') },
      students: work
    });
  } catch (error) { return next(error); }
}
