import Course from '../models/Course.js';
import User from '../models/User.js';
import { buildStudentRows } from '../controllers/studentDirectoryController.js';
import { buildAcademicHistory, findAcademicRecords } from './academicHistoryService.js';

// Req 59: an advising student's advising reason, credit-hour allowance, schedule status and
// bachelor-project eligibility. Everything here is calculated on each request from the
// student's profile and academic records; nothing is stored.

// On the GUC scale (lower is better), a GPA of 3.70 or above means probation.
export const PROBATION_GPA = 3.7;

// Probation students receive 25% fewer hours than the standard allowance (rounded up).
const PROBATION_FACTOR = 0.75;

// The English courses of the MET curriculum, including Research Paper Writing (RPW).
// The catalogue has no "English" flag, so they are identified by their codes.
export const ENGLISH_COURSE_CODES = ['AS102', 'SM101', 'CPS402', 'RPW401'];

// Failed courses are counted per regular season only; makeups are left out so a course
// failed in Winter and again in its makeup is not counted twice.
const REGULAR_SEASONS = ['winter', 'spring', 'summer'];
const SEASON_LABELS = { winter: 'Winter', spring: 'Spring', summer: 'Summer' };

// Course codes are stored without spaces (e.g. "RPW401"); older data may still have them.
const normalizeCode = (code) => String(code ?? '').replace(/\s+/g, '').toUpperCase();

// The student's major as used in Course.facultyOrMajor ("CS" -> "CSEN").
const majorKey = (major) => {
  const value = String(major ?? '').trim().toUpperCase();
  return value === 'CS' ? 'CSEN' : value;
};

// Loads one advising student with their advisor's name and email (same fields as the
// student directory, so buildStudentRows can calculate the schedule status).
export function findAdvisingStudent(query) {
  return User.findOne(query)
    .select('fullName email role isActive student createdAt')
    .populate('student.assignedAdvisor', 'fullName email')
    .lean();
}

// Probation is calculated from the GPA, as Req 59 defines it. The stored academicStanding
// text is not used. null when the GPA is missing.
export function calculateProbation(gpa) {
  if (typeof gpa !== 'number') return null;
  return gpa >= PROBATION_GPA;
}

// The standard allowance per semester band - the ONE place these numbers are defined. The
// calculation below reads them, and the advising overview sends them to the browser for the
// "How the allowed hours are calculated" table. toSemester null = "and later".
// Semesters 1-2 have no band: first-year students follow the fixed curriculum load.
export const ALLOWANCE_BANDS = Object.freeze([
  Object.freeze({ fromSemester: 3, toSemester: 4, hours: 34 }),
  Object.freeze({ fromSemester: 5, toSemester: 6, hours: 30 }),
  Object.freeze({ fromSemester: 7, toSemester: 7, hours: 28 }),
  Object.freeze({ fromSemester: 8, toSemester: null, hours: 24 })
]);

// Probation students get this many percent fewer hours (rounded up).
export const PROBATION_REDUCTION_PERCENT = Math.round((1 - PROBATION_FACTOR) * 100);

function standardAllowance(semester) {
  if (!Number.isInteger(semester)) return null;
  const band = ALLOWANCE_BANDS.find((item) =>
    semester >= item.fromSemester && (item.toSemester === null || semester <= item.toSemester));
  return band ? band.hours : null;
}

export function calculateCreditHourAllowance(semester, onProbation) {
  const standardHours = standardAllowance(semester);
  // The same table and percentage the calculation uses, for explaining it on screen.
  const rule = { bands: ALLOWANCE_BANDS, probationReductionPercent: PROBATION_REDUCTION_PERCENT };

  if (standardHours === null) {
    return {
      semester: semester ?? null,
      standardHours: null,
      allowedHours: null,
      reducedForProbation: false,
      canReceiveIncrease: onProbation !== true,
      note: Number.isInteger(semester)
        ? 'Not applicable: first-year students follow the fixed curriculum load'
        : 'Current semester is not recorded',
      ...rule
    };
  }

  const allowedHours = onProbation ? Math.ceil(standardHours * PROBATION_FACTOR) : standardHours;

  return {
    semester,
    standardHours,
    allowedHours,
    reducedForProbation: onProbation === true,
    // Probation students cannot receive an increase (extra hours).
    canReceiveIncrease: onProbation !== true,
    note: null,
    ...rule
  };
}

// Reusable by other features (e.g. extra hours, schedule building). Both take a student user
// document (lean or not) that has the `student` profile, and only read it.

// true when the student's GPA is 3.70 or above, false when below, null when no GPA is recorded.
export function isOnProbation(student) {
  return calculateProbation(student?.student?.gpa);
}

// The student's credit-hour allowance for their current semester (see
// calculateCreditHourAllowance for the returned fields).
export function calculateAllowance(student) {
  return calculateCreditHourAllowance(student?.student?.currentSemester, isOnProbation(student));
}

// Req 59, advising overview only: semesters 1-2 have no allowance band, so the overview shows the
// fixed first-year load instead: the credit hours of the curriculum courses recommended for the
// student's semester and major (Course catalogue, electives excluded). No probation reduction or
// increase applies in the first year. calculateAllowance (used by other features) is NOT changed:
// it still returns allowedHours null for first-year students.
async function withFirstYearLoad(allowance, profile) {
  const semester = allowance.semester;
  if (!Number.isInteger(semester) || semester > 2 || !profile.major) return allowance;

  const courses = await Course.find({
    recommendedSemester: semester,
    courseType: { $ne: 'elective' },
    facultyOrMajor: majorKey(profile.major)
  })
    .select('code name creditHours')
    .sort({ code: 1 })
    .lean();
  if (!courses.length) return allowance;

  const totalHours = courses.reduce((total, course) => total + (course.creditHours || 0), 0);
  return {
    ...allowance,
    standardHours: totalHours,
    allowedHours: totalHours,
    reducedForProbation: false,
    canReceiveIncrease: false,
    note: null,
    firstYearLoad: {
      semester,
      major: majorKey(profile.major),
      totalHours,
      courses: courses.map((course) => ({ code: course.code, name: course.name, creditHours: course.creditHours }))
    }
  };
}

// Regular seasons in which the student failed more than two different courses.
function seasonsWithManyFailures(records) {
  const seasons = [];

  records.forEach((record) => {
    REGULAR_SEASONS.forEach((season) => {
      const failedCourses = new Set(
        record.courses
          .filter((attempt) => attempt.course && attempt.season === season && attempt.status === 'failed')
          .map((attempt) => String(attempt.course._id))
      );
      if (failedCourses.size > 2) {
        seasons.push({ academicYear: record.academicYear, season, failedCourses: failedCourses.size });
      }
    });
  });

  return seasons.sort((a, b) => a.academicYear.localeCompare(b.academicYear));
}

// The five advising reasons. Three are calculated from the data; transfer and undeclared
// major cannot be calculated (no field records them), so they are taken from the stored
// advisingReason text and labelled "recorded".
function determineAdvisingReasons({ gpa, onProbation, records, history, storedReason }) {
  const reasons = [];

  if (onProbation) {
    reasons.push({
      code: 'probation',
      label: 'Probation',
      source: 'calculated',
      detail: `GPA ${gpa} is ${PROBATION_GPA.toFixed(2)} or above.`
    });
  }

  const failedSeasons = seasonsWithManyFailures(records);
  if (failedSeasons.length) {
    reasons.push({
      code: 'failed_courses_in_season',
      label: 'More than two failed courses in a season',
      source: 'calculated',
      detail: failedSeasons
        .map((item) => `${item.failedCourses} failed courses in ${SEASON_LABELS[item.season]} ${item.academicYear}`)
        .join('; ')
    });
  }

  const unattended = history.remaining.filter((course) => course.status === 'unattended');
  if (unattended.length) {
    reasons.push({
      code: 'unattended_courses',
      label: 'Unattended courses',
      source: 'calculated',
      detail: `Not attended and not passed since: ${unattended.map((course) => course.code).join(', ')}.`
    });
  }

  const text = String(storedReason ?? '');
  if (/undeclared/i.test(text)) {
    reasons.push({ code: 'undeclared_major', label: 'Undeclared CS or DMET major', source: 'recorded', detail: null });
  }
  if (/transfer/i.test(text)) {
    reasons.push({ code: 'transfer', label: 'Transfer from another major/university', source: 'recorded', detail: null });
  }

  return reasons;
}

// Bachelor-project eligibility: all courses from semesters 1-6 and all English courses
// (including RPW) must be complete. A student with only one or two failed courses from
// semesters 1-6 remains eligible if all English courses including RPW are complete.
async function determineBachelorProjectEligibility(student, history, hasRecords) {
  if (!hasRecords) {
    return {
      eligible: null,
      reason: 'Cannot be determined: the student has no academic records.',
      missingCourses: [],
      missingEnglishCourses: []
    };
  }

  const requiredCourses = await Course.find({
    recommendedSemester: { $gte: 1, $lte: 6 },
    courseType: { $ne: 'elective' },
    facultyOrMajor: majorKey(student.student?.major)
  })
    .select('code name recommendedSemester')
    .sort({ recommendedSemester: 1, code: 1 })
    .lean();

  const completed = new Set(history.completed.map((course) => String(course.courseId)));
  const completedCodes = new Set(history.completed.map((course) => normalizeCode(course.code)));
  const inProgress = new Set(history.current.map((course) => String(course.courseId)));
  const remainingStatus = new Map(history.remaining.map((course) => [String(course.courseId), course.status]));

  const missingCourses = requiredCourses
    .filter((course) => !completed.has(String(course._id)))
    .map((course) => {
      const key = String(course._id);
      return {
        code: course.code,
        name: course.name,
        recommendedSemester: course.recommendedSemester,
        // failed / unattended / in_progress / not_taken
        status: inProgress.has(key) ? 'in_progress' : remainingStatus.get(key) ?? 'not_taken'
      };
    });

  const missingEnglishCourses = ENGLISH_COURSE_CODES.filter((code) => !completedCodes.has(code));
  const englishComplete = missingEnglishCourses.length === 0;
  const onlyFewFailed = missingCourses.length <= 2 && missingCourses.every((course) => course.status === 'failed');
  const eligible = englishComplete && (missingCourses.length === 0 || onlyFewFailed);

  let reason;
  if (!englishComplete) {
    reason = `Not all English courses are complete (missing: ${missingEnglishCourses.join(', ')}).`;
  } else if (missingCourses.length === 0) {
    reason = 'All semester 1-6 courses and all English courses including RPW are complete.';
  } else if (eligible) {
    reason = `Eligible with ${missingCourses.length} failed semester 1-6 course${missingCourses.length === 1 ? '' : 's'}; all English courses including RPW are complete.`;
  } else {
    reason = `${missingCourses.length} semester 1-6 course${missingCourses.length === 1 ? ' is' : 's are'} not complete, and only one or two failed courses are allowed.`;
  }

  return { eligible, reason, missingCourses, missingEnglishCourses };
}

// Req 60: the same bachelor-project eligibility as the overview (req 59), for one student.
// A thin wrapper so other features reuse the rule instead of repeating it.
export async function getBachelorProjectEligibility(student) {
  const records = await findAcademicRecords(student._id);
  const history = buildAcademicHistory(student, records);
  return determineBachelorProjectEligibility(student, history, records.length > 0);
}

// Req 59: builds the advising overview of one advising student (loaded by findAdvisingStudent).
export async function buildAdvisingOverview(student) {
  const profile = student.student ?? {};
  const [records, [row]] = await Promise.all([
    findAcademicRecords(student._id),
    // Same calculated status as the student directory (req 6) and the advisor list (req 50-53).
    buildStudentRows([student])
  ]);
  const history = buildAcademicHistory(student, records);
  const onProbation = isOnProbation(student);

  return {
    student: {
      id: student._id,
      fullName: student.fullName,
      studentId: profile.studentId ?? null,
      major: profile.major ?? null,
      currentSemester: profile.currentSemester ?? null,
      gpa: profile.gpa ?? null
    },
    hasAcademicRecords: records.length > 0,
    probation: { onProbation, gpa: profile.gpa ?? null, threshold: PROBATION_GPA },
    creditHourAllowance: await withFirstYearLoad(calculateAllowance(student), profile),
    advisingReasons: determineAdvisingReasons({
      gpa: profile.gpa,
      onProbation,
      records,
      history,
      storedReason: profile.advisingReason
    }),
    scheduleStatus: {
      workflowStatus: row.workflowStatus,
      blockingStep: row.blockingStep,
      lastUpdatedAt: row.lastUpdatedAt
    },
    bachelorProject: await determineBachelorProjectEligibility(student, history, records.length > 0)
  };
}
