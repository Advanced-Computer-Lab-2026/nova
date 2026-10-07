import { studentRoles } from './scheduleViewService.js';

const MAX_SEARCH_LENGTH = 100;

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

// Turns the GET /api/students query parameters into a database query. Unknown parameters
// are ignored. Throws StudentFilterError for invalid values.
// Inactive students stay included unless a filter says otherwise (req 8 account status).
export function parseStudentFilters(query = {}) {
  const conditions = [{ role: { $in: studentRoles } }];

  const search = searchCondition(query);
  if (search) conditions.push(search);

  // Req 8: the stored-field filters will add their conditions here. Filters on the
  // calculated workflow status and blocking step will be returned separately and
  // applied to the built rows.

  return { dbQuery: conditions.length === 1 ? conditions[0] : { $and: conditions } };
}
