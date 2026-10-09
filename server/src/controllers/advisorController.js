import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import User from '../models/User.js';
import { advisingStudentQuery } from '../services/advisingStudentLookup.js';

const ADVISOR_FIELDS = 'fullName email';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getQueryValue(query, key) {
  return typeof query?.[key] === 'string' ? query[key].trim() : '';
}

function formatStudentSummary(student) {
  const advisor = student.student?.assignedAdvisor;

  return {
    id: student._id,
    studentId: student.student?.studentId,
    fullName: student.fullName,
    email: student.email,
    major: student.student?.major ?? null,
    advisingReason: student.student?.advisingReason ?? null,
    assignedAdvisor: advisor
      ? { id: advisor._id, fullName: advisor.fullName, email: advisor.email }
      : null,
    scheduleStatus: student.student?.scheduleStatus ?? null,
    blockingStep: student.student?.blockingStep ?? null,
    pendingRequestType: student.student?.pendingRequestType ?? null,
    updatedAt: student.updatedAt
  };
}

// Req 50, 51, 52: list all advising students with optional search and combined filters.
export async function getAdvisingStudents(req, res, next) {
  try {
    const query = { role: Role.ADVISING_STUDENT };

    const search = getQueryValue(req.query, 'search');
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
      scheduleStatus: 'student.scheduleStatus',
      pendingRequestType: 'student.pendingRequestType'
    };

    for (const [param, field] of Object.entries(exactFilters)) {
      const value = getQueryValue(req.query, param);
      if (value) {
        query[field] = value;
      }
    }

    const students = await User.find(query)
      .populate('student.assignedAdvisor', ADVISOR_FIELDS)
      .sort({ 'student.studentId': 1 })
      .lean();

    return res.status(200).json({
      count: students.length,
      students: students.map(formatStudentSummary)
    });
  } catch (error) {
    return next(error);
  }
}

// Req 52: options for the filter dropdowns.
export async function getAdvisingStudentFilters(req, res, next) {
  try {
    const studentQuery = { role: Role.ADVISING_STUDENT };

    const [advisors, majors, advisingReasons, scheduleStatuses, pendingRequestTypes] = await Promise.all([
      User.find({ role: Role.ADVISOR, isInAdvisingSystem: true })
        .select(ADVISOR_FIELDS)
        .sort({ fullName: 1 })
        .lean(),
      User.distinct('student.major', studentQuery),
      User.distinct('student.advisingReason', studentQuery),
      User.distinct('student.scheduleStatus', studentQuery),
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
      scheduleStatuses: clean(scheduleStatuses),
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

    return res.status(200).json({
      student: {
        ...formatStudentSummary(student),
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
