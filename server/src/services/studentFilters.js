import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import { studentRoles } from './scheduleViewService.js';
import { BlockingStep, WorkflowStatus } from './workflowStatusService.js';

const MAX_SEARCH_LENGTH = 100;

// Value used by the advisor, workflowStatus and blockingStep filters for "nothing" (shown as "—").
export const NONE = 'none';

// Thrown when a query parameter has an invalid value; the controller answers with 400.
export class StudentFilterError extends Error {
  constructor(message) {
    super(message);
    this.statusCode = 400;
  }
}

// Express gives an array when a parameter is repeated (?search=a&search=b), so only
// accept a single text value.
function readText(query, name) {
  const value = query[name];

  if (value === undefined) {
    return '';
  }

  if (typeof value !== 'string') {
    throw new StudentFilterError(`${name} must be a single text value.`);
  }

  return value.trim();
}

// Makes characters like . * ( ) match themselves instead of acting as regex symbols.
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Req 7: part of the student ID, full name or GUC email, ignoring upper/lower case.
function searchCondition(query) {
  const search = readText(query, 'search');

  if (!search) {
    return null;
  }

  if (search.length > MAX_SEARCH_LENGTH) {
    throw new StudentFilterError(`search must be ${MAX_SEARCH_LENGTH} characters or fewer.`);
  }

  const pattern = new RegExp(escapeRegex(search), 'i');

  return {
    $or: [
      { 'student.studentId': pattern },
      { fullName: pattern },
      { email: pattern }
    ]
  };
}

// Exact match that ignores upper/lower case, e.g. major=cs matches "CS".
function exactText(value) {
  return new RegExp(`^${escapeRegex(value)}$`, 'i');
}

// Returns the allowed value that matches (ignoring case), or throws.
function oneOf(query, name, allowedValues) {
  const value = readText(query, name);

  if (!value) {
    return '';
  }

  const match = allowedValues.find((allowed) => allowed.toLowerCase() === value.toLowerCase());

  if (!match) {
    throw new StudentFilterError(`${name} must be one of: ${allowedValues.join(', ')}.`);
  }

  return match;
}

// Req 8: filters on fields stored in the database.
function storedFieldConditions(query) {
  const conditions = [];

  const studentType = oneOf(query, 'studentType', studentRoles);
  if (studentType) conditions.push({ role: studentType });

  // Only advising students have an assigned advisor, so this filter keeps advising students only.
  const advisor = readText(query, 'advisor');
  if (advisor.toLowerCase() === NONE) {
    conditions.push({ role: Role.ADVISING_STUDENT, 'student.assignedAdvisor': null });
  } else if (advisor) {
    if (!mongoose.Types.ObjectId.isValid(advisor)) {
      throw new StudentFilterError(`advisor must be an advisor ID or "${NONE}".`);
    }
    conditions.push({
      role: Role.ADVISING_STUDENT,
      'student.assignedAdvisor': new mongoose.Types.ObjectId(advisor)
    });
  }

  const major = readText(query, 'major');
  if (major) conditions.push({ 'student.major': exactText(major) });

  const semesterText = readText(query, 'semester');
  if (semesterText) {
    const semester = Number(semesterText);
    if (!Number.isInteger(semester) || semester < 1) {
      throw new StudentFilterError('semester must be a whole number of 1 or more.');
    }
    conditions.push({ 'student.currentSemester': semester });
  }

  const academicStanding = readText(query, 'academicStanding');
  if (academicStanding) conditions.push({ 'student.academicStanding': exactText(academicStanding) });

  // A missing isActive counts as inactive, the same way login treats it.
  const accountStatus = oneOf(query, 'accountStatus', ['active', 'inactive']);
  if (accountStatus === 'active') conditions.push({ isActive: true });
  if (accountStatus === 'inactive') conditions.push({ isActive: { $ne: true } });

  return conditions;
}

// Req 8: filters on the calculated fields. They cannot go into the database query, so they
// are returned separately and applied to the built rows by matchesCalculatedFilters().
// undefined = no filter, null = "none" (the field is "—"), text = that exact value.
function calculatedFieldFilters(query) {
  const readCalculated = (name, values) => {
    const value = oneOf(query, name, [...values, NONE]);
    if (!value) return undefined;
    return value === NONE ? null : value;
  };

  return {
    workflowStatus: readCalculated('workflowStatus', Object.values(WorkflowStatus)),
    blockingStep: readCalculated('blockingStep', Object.values(BlockingStep))
  };
}

// True when a built student row passes the workflow status and blocking step filters.
export function matchesCalculatedFilters(row, calculatedFilters) {
  return Object.entries(calculatedFilters).every(
    ([field, wanted]) => wanted === undefined || row[field] === wanted
  );
}

// Turns the GET /api/students query parameters into a database query plus the filters on
// calculated fields. All of them must match. Unknown parameters are ignored.
// Throws StudentFilterError for invalid values.
// Inactive students stay included unless accountStatus says otherwise.
export function parseStudentFilters(query = {}) {
  const conditions = [{ role: { $in: studentRoles } }];

  const search = searchCondition(query);
  if (search) conditions.push(search);

  conditions.push(...storedFieldConditions(query));

  return {
    dbQuery: conditions.length === 1 ? conditions[0] : { $and: conditions },
    calculatedFilters: calculatedFieldFilters(query)
  };
}
