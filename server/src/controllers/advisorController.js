import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import ExtraHoursFinancialRecord from '../models/ExtraHoursFinancialRecord.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import GraduationPlan from '../models/GraduationPlan.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import User from '../models/User.js';
import { advisingStudentQuery } from '../services/advisingStudentLookup.js';
import { WorkflowStatus } from '../services/workflowStatusService.js';
import { buildStudentRows } from './studentDirectoryController.js';

const ADVISOR_FIELDS = 'fullName email';

// Workflow statuses an advising student can have (Schedule Assigned is for normal students only).
const ADVISING_WORKFLOW_STATUSES = [
  WorkflowStatus.NOT_STARTED,
  WorkflowStatus.DRAFT,
  WorkflowStatus.READY_FOR_STUDENT_REVIEW,
  WorkflowStatus.PROCESSED
];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getQueryValue(query, key) {
  return typeof query?.[key] === 'string' ? query[key].trim() : '';
}

// Req 52: the request types a student can have waiting. The names match the Coordinator's
// pending-work dashboard, so both pages describe the same request the same way.
export const PENDING_REQUEST_TYPES = [
  'Slot change',
  'Extra hours',
  'Mandatory-course removal',
  'Exit exam',
  'Graduation plan',
  'Financial reversal'
];

// Req 52: every request type each student has waiting right now, read from the requests
// themselves (so it is always up to date). Returns Map(studentId -> [type, ...]).
async function findPendingRequestTypes(studentIds) {
  const student = { $in: studentIds };
  const [slotChanges, extraHours, removals, exitExams, plans, reversals] = await Promise.all([
    SlotChangeRequest.distinct('student', { student, status: 'pending' }),
    // Waiting for the Coordinator's approval, or approved but not paid or deferred yet
    // (a failed or cancelled card payment still waits for the student).
    ExtraHoursRequest.distinct('student', {
      student,
      active: true,
      $or: [
        { decision: 'pending' },
        { decision: 'approved', settlementStatus: { $in: ['awaiting_payment_choice', 'failed', 'cancelled'] } }
      ]
    }),
    MandatoryCourseRemoval.distinct('student', { student, status: 'pending' }),
    ExitExamRequest.distinct('student', { student, status: 'pending' }),
    GraduationPlan.distinct('student', { student, status: 'submitted' }),
    ExtraHoursFinancialRecord.distinct('student', { student, status: { $in: ['paid', 'outstanding'] }, 'reversalRequest.at': { $exists: true } })
  ]);

  const byStudent = new Map();
  const lists = [slotChanges, extraHours, removals, exitExams, plans, reversals];
  lists.forEach((ids, index) => {
    for (const id of ids) {
      const key = String(id);
      if (!byStudent.has(key)) byStudent.set(key, []);
      byStudent.get(key).push(PENDING_REQUEST_TYPES[index]);
    }
  });
  return byStudent;
}

// Workflow status, blocking step and last update time are calculated by the same code as the
// student directory (req 6), so both pages always agree.
async function buildAdvisingRows(students) {
  const [rows, pendingByStudent] = await Promise.all([
    buildStudentRows(students),
    findPendingRequestTypes(students.map(student => student._id))
  ]);

  return students.map((student, index) => ({
    id: rows[index].id,
    studentId: rows[index].studentId,
    fullName: rows[index].fullName,
    email: rows[index].email,
    major: rows[index].major,
    advisingReason: student.student?.advisingReason ?? null,
    assignedAdvisor: rows[index].assignedAdvisor,
    workflowStatus: rows[index].workflowStatus,
    blockingStep: rows[index].blockingStep,
    // All waiting request types; pendingRequestType is the same list as one line of text.
    pendingRequestTypes: pendingByStudent.get(String(student._id)) ?? [],
    pendingRequestType: (pendingByStudent.get(String(student._id)) ?? []).join(', ') || null,
    lastUpdatedAt: rows[index].lastUpdatedAt
  }));
}

// Req 50, 51, 52: list all advising students with optional search and combined filters.
export async function getAdvisingStudents(req, res, next) {
  try {
    const query = { role: Role.ADVISING_STUDENT };

    const search = getQueryValue(req.query, 'search');
    if (search.length > 100) {
      return res.status(400).json({ message: 'Search must be 100 characters or fewer.' });
    }
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      query.$or = [
        { 'student.studentId': pattern },
        { fullName: pattern },
        { email: pattern }
      ];
    }

    const advisor = getQueryValue(req.query, 'advisor');
    if (advisor === 'me') {
      query['student.assignedAdvisor'] = req.user._id;
    } else if (advisor === 'unassigned') {
      query['student.assignedAdvisor'] = null;
    } else if (advisor) {
      if (!mongoose.isValidObjectId(advisor)) {
        return res.status(400).json({ message: 'Invalid advisor filter.' });
      }
      query['student.assignedAdvisor'] = advisor;
    }

    const exactFilters = {
      major: 'student.major',
      advisingReason: 'student.advisingReason'
    };

    for (const [param, field] of Object.entries(exactFilters)) {
      const value = getQueryValue(req.query, param);
      if (value) {
        // Ignore upper/lower case, so major=cs also matches "CS".
        query[field] = new RegExp(`^${escapeRegex(value)}$`, 'i');
      }
    }

    // The workflow status is calculated, not stored, so it is filtered after the rows are built.
    const workflowStatus = getQueryValue(req.query, 'workflowStatus');
    if (workflowStatus && !ADVISING_WORKFLOW_STATUSES.includes(workflowStatus)) {
      return res.status(400).json({ message: `workflowStatus must be one of: ${ADVISING_WORKFLOW_STATUSES.join(', ')}.` });
    }

    // Req 52: pending requests are read live from the requests, so this filter also runs on the built rows.
    const pendingRequestType = getQueryValue(req.query, 'pendingRequestType');
    if (pendingRequestType && !PENDING_REQUEST_TYPES.includes(pendingRequestType)) {
      return res.status(400).json({ message: `pendingRequestType must be one of: ${PENDING_REQUEST_TYPES.join(', ')}.` });
    }

    const students = await User.find(query)
      .populate('student.assignedAdvisor', ADVISOR_FIELDS)
      .sort({ 'student.studentId': 1 })
      .lean();

    const rows = (await buildAdvisingRows(students))
      .filter(row => !workflowStatus || row.workflowStatus === workflowStatus)
      .filter(row => !pendingRequestType || row.pendingRequestTypes.includes(pendingRequestType));

    return res.status(200).json({ count: rows.length, students: rows });
  } catch (error) {
    return next(error);
  }
}

// Req 52: options for the filter dropdowns.
export async function getAdvisingStudentFilters(req, res, next) {
  try {
    const studentQuery = { role: Role.ADVISING_STUDENT };

    const [advisors, majors, advisingReasons] = await Promise.all([
      User.find({ role: Role.ADVISOR, isInAdvisingSystem: true })
        .select(ADVISOR_FIELDS)
        .sort({ fullName: 1 })
        .lean(),
      User.distinct('student.major', studentQuery),
      User.distinct('student.advisingReason', studentQuery)
    ]);

    const clean = values => values.filter(Boolean).sort();

    return res.status(200).json({
      advisors: advisors.map(advisor => ({
        id: advisor._id,
        fullName: advisor.fullName,
        email: advisor.email,
        isMe: advisor._id.equals(req.user._id)
      })),
      majors: clean(majors),
      advisingReasons: clean(advisingReasons),
      workflowStatuses: ADVISING_WORKFLOW_STATUSES,
      // Every type is always offered, even when no student has one waiting right now.
      pendingRequestTypes: PENDING_REQUEST_TYPES
    });
  } catch (error) {
    return next(error);
  }
}

// Req 53: open one advising student's advising details.
// Accepts either the account ID or the GUC student ID (XX-XXXX).
export async function getAdvisingStudentById(req, res, next) {
  try {
    const query = advisingStudentQuery(req.params.id);

    if (!query) {
      return res.status(400).json({ message: 'Invalid student identifier.' });
    }

    const student = await User.findOne(query)
      .populate('student.assignedAdvisor', ADVISOR_FIELDS)
      .lean();

    if (!student) {
      return res.status(404).json({ message: 'Advising student was not found.' });
    }

    const [row] = await buildAdvisingRows([student]);

    return res.status(200).json({
      student: {
        ...row,
        currentSemester: student.student?.currentSemester ?? null,
        academicStanding: student.student?.academicStanding ?? null,
        gpa: student.student?.gpa ?? null,
        completedHours: student.student?.completedHours ?? null,
        isActive: student.isActive
      }
    });
  } catch (error) {
    return next(error);
  }
}
