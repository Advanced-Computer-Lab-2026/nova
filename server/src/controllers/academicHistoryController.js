import Role from '../data/enums/role.enum.js';
import {
  buildAcademicHistory,
  buildTranscript,
  findAcademicRecords,
  findStudentProfile,
  listAttendedYears
} from '../services/academicHistoryService.js';

// e.g. "2025/2026"
const ACADEMIC_YEAR_PATTERN = /^\d{4}\/\d{4}$/;
import { advisingStudentQuery } from '../services/advisingStudentLookup.js';
import { buildTranscriptFileName, createTranscriptPdf } from '../services/transcriptPdfService.js';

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

// Reads ?year=2025/2026. Returns '' when it is not given.
function readYear(query) {
  const { year } = query;

  if (year === undefined || year === '') {
    return '';
  }

  if (typeof year !== 'string' || !ACADEMIC_YEAR_PATTERN.test(year.trim())) {
    throw new AcademicHistoryError(400, 'year must be an academic year such as 2025/2026.');
  }

  return year.trim();
}

// Loads the attended years and the transcript of ?year= (or of the newest attended year).
// The screen (req 55) and the PDF (req 56) both use this, so they always show the same data.
async function loadTranscript(req) {
  const requestedYear = readYear(req.query);
  const student = await loadStudent(req);
  const records = await findAcademicRecords(student._id);
  const attendedYears = listAttendedYears(records);

  if (requestedYear && !attendedYears.includes(requestedYear)) {
    throw new AcademicHistoryError(404, `No transcript for academic year ${requestedYear}.`);
  }

  // null when the student has no attended years yet (the transcript is then empty).
  const academicYear = requestedYear || attendedYears[0] || null;

  return { attendedYears, transcript: buildTranscript(student, records, academicYear) };
}

// Req 55: the student's attended academic years and one year's transcript.
// Without ?year= the newest attended year is shown, so the page needs a single request.
export async function getTranscript(req, res, next) {
  try {
    const { attendedYears, transcript } = await loadTranscript(req);

    return res.status(200).json({ attendedYears, ...transcript });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 56: download the displayed transcript (?year=) as a PDF.
// An Advising Student can only reach /me, so they can only download their own.
export async function downloadTranscriptPdf(req, res, next) {
  try {
    const { transcript } = await loadTranscript(req);

    if (!transcript.academicYear) {
      throw new AcademicHistoryError(404, 'There is no transcript to download yet.');
    }

    const pdf = await createTranscriptPdf(transcript);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${buildTranscriptFileName(transcript)}"`);
    return res.status(200).send(pdf);
  } catch (error) {
    return handleError(error, res, next);
  }
}
