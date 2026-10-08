import Role from '../data/enums/role.enum.js';
import {
  buildAcademicHistory,
  findAcademicRecords,
  findStudentProfile
} from '../services/academicHistoryService.js';
import { advisingStudentQuery } from '../services/advisingStudentLookup.js';

class AcademicHistoryError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

// Advising students only ever reach their own record: /me uses the logged-in account and
// has no id in the URL. Advisors and Coordinators reach any advising student through
// /students/:id, where :id is the account id or the student ID (e.g. 61-1001).
async function loadStudent(req) {
  let query = { _id: req.user._id, role: Role.ADVISING_STUDENT };

  if (req.params.id !== undefined) {
    query = advisingStudentQuery(String(req.params.id).trim());
    if (!query) {
      throw new AcademicHistoryError(
        400,
        'Invalid student identifier. Use the account id or a student ID such as 61-1001.'
      );
    }
  }

  const student = await findStudentProfile(query);
  if (!student) {
    throw new AcademicHistoryError(404, 'Advising student not found');
  }
  return student;
}

function handleError(error, res, next) {
  if (error instanceof AcademicHistoryError) {
    return res.status(error.statusCode).json({ message: error.message });
  }
  return next(error);
}

// Req 54: completed courses with grades, current courses and remaining courses, plus the
// student's advisor, major, GPA, completed hours and current semester.
export async function getAcademicHistory(req, res, next) {
  try {
    const student = await loadStudent(req);
    const records = await findAcademicRecords(student._id);

    return res.status(200).json(buildAcademicHistory(student, records));
  } catch (error) {
    return handleError(error, res, next);
  }
}
