import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';

const STUDENT_ID_PATTERN = /^\d{2}-\d{4,5}$/;

// Builds a query for one advising student from either the account ID or the GUC student ID (XX-XXXX).
// Returns null when the identifier has neither format.
export function advisingStudentQuery(identifier) {
  const query = { role: Role.ADVISING_STUDENT };

  if (mongoose.isValidObjectId(identifier)) {
    query._id = identifier;
  } else if (STUDENT_ID_PATTERN.test(identifier)) {
    query['student.studentId'] = identifier;
  } else {
    return null;
  }

  return query;
}

