import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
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

// Workflow status, blocking step and last update time are calculated by the same code as the
// student directory (req 6), so both pages always agree.
async function buildAdvisingRows(students) {
  const rows = await buildStudentRows(students);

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
    pendingRequestType: student.student?.pendingRequestType ?? null,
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
      advisingReason: 'student.advisingReason',
      pendingRequestType: 'student.pendingRequestType'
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

    const students = await User.find(query)
      .populate('student.assignedAdvisor', ADVISOR_FIELDS)
      .sort({ 'student.studentId': 1 })
      .lean();

    const rows = (await buildAdvisingRows(students))
      .filter(row => !workflowStatus || row.workflowStatus === workflowStatus);

    return res.status(200).json({ count: rows.length, students: rows });
  } catch (error) {
    return next(error);
  }
}

// Req 52: options for the filter dropdowns.
export async function getAdvisingStudentFilters(req, res, next) {
  try {
    const studentQuery = { role: Role.ADVISING_STUDENT };

    const [advisors, majors, advisingReasons, pendingRequestTypes] = await Promise.all([
      User.find({ role: Role.ADVISOR, isInAdvisingSystem: true })
        .select(ADVISOR_FIELDS)
        .sort({ fullName: 1 })
        .lean(),
      User.distinct('student.major', studentQuery),
      User.distinct('student.advisingReason', studentQuery),
      User.distinct('student.pendingRequestType', studentQuery)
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
      pendingRequestTypes: clean(pendingRequestTypes)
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
