import AcademicRecord from '../models/AcademicRecord.js';
import User from '../models/User.js';
// Imported so the model used by populate() below is registered with mongoose.
import '../models/Course.js';

// Order of the seasons inside an academic year.
export const SEASON_ORDER = ['winter', 'spring', 'summer', 'first_makeup', 'second_makeup'];

// Attempts that have a result (as opposed to 'current' and 'remaining').
const RESULT_STATUSES = ['completed', 'failed', 'unattended'];

// Attempts that belong on a transcript: results, plus courses being taken now.
// 'remaining' courses were never attended, so they are not on any transcript.
const TRANSCRIPT_STATUSES = [...RESULT_STATUSES, 'current'];

// GUC grade scale (lower is better), used for the semester GPA on the transcript.
export const GRADE_POINTS = {
  'A+': 0.7, A: 1.0, 'A-': 1.3,
  'B+': 1.7, B: 2.0, 'B-': 2.3,
  'C+': 2.7, C: 3.0, 'C-': 3.3,
  'D+': 3.7, D: 4.0,
  F: 5.0
};
const FAIL_POINTS = GRADE_POINTS.F;

// Grade points of one transcript row, or null when it does not count in the GPA.
// - in progress: no grade yet, not counted
// - not attended: counts as F (its result still shows "Not attended")
// - failed without a grade: counts as F
function gradePoints(row) {
  if (row.result === 'in_progress') return null;
  if (row.result === 'not_attended') return FAIL_POINTS;
  const points = GRADE_POINTS[String(row.grade ?? '').trim().toUpperCase()];
  if (points !== undefined) return points;
  return row.result === 'failed' ? FAIL_POINTS : null;
}

// Semester GPA: grade points weighted by credit hours, rounded to 2 decimals.
// null when the season has no graded course (e.g. only courses in progress).
function semesterGpa(rows) {
  let points = 0;
  let hours = 0;
  rows.forEach((row) => {
    const value = gradePoints(row);
    if (value === null || !row.creditHours) return;
    points += value * row.creditHours;
    hours += row.creditHours;
  });
  return hours ? Math.round((points / hours) * 100) / 100 : null;
}

// How each attempt status is shown on the transcript.
const TRANSCRIPT_RESULTS = {
  completed: 'passed',
  failed: 'failed',
  unattended: 'not_attended',
  current: 'in_progress'
};

const seasonIndex = (season) => {
  const index = SEASON_ORDER.indexOf(season);
  return index === -1 ? SEASON_ORDER.length : index;
};

// Loads the student with their assigned advisor's name and email.
export function findStudentProfile(query) {
  return User.findOne(query)
    .select('fullName email role student')
    .populate('student.assignedAdvisor', 'fullName email')
    .lean();
}

// Loads every AcademicRecord of the student with each course and its prerequisites.
export function findAcademicRecords(studentUserId) {
  return AcademicRecord.find({ student: studentUserId })
    .populate({
      path: 'courses.course',
      select: 'code name creditHours offeringSeasons prerequisites recommendedSemester',
      populate: { path: 'prerequisites', select: 'code name' }
    })
    .lean();
}

// The header of the history: advisor, major, GPA, completed hours and current semester
// come from the student's profile, the same source as the rest of the system.
function summarizeStudent(student) {
  const profile = student.student ?? {};
  const advisor = profile.assignedAdvisor;

  return {
    id: student._id,
    fullName: student.fullName,
    email: student.email,
    studentId: profile.studentId ?? null,
    major: profile.major ?? null,
    currentSemester: profile.currentSemester ?? null,
    gpa: profile.gpa ?? null,
    completedHours: profile.completedHours ?? null,
    academicStanding: profile.academicStanding ?? null,
    advisor: advisor ? { id: advisor._id, fullName: advisor.fullName, email: advisor.email } : null
  };
}

function courseInfo(course, attempt) {
  return {
    courseId: course._id,
    code: course.code,
    name: course.name,
    creditHours: course.creditHours ?? attempt.creditHours ?? 0
  };
}

// Every course attempt from every record, oldest first (by academic year, then season).
// Attempts whose course was deleted from the catalogue are skipped.
function listAttempts(records) {
  return records
    .flatMap((record) => record.courses
      .filter((attempt) => attempt.course)
      .map((attempt) => ({ ...attempt, academicYear: record.academicYear })))
    .sort((a, b) =>
      a.academicYear.localeCompare(b.academicYear) || seasonIndex(a.season) - seasonIndex(b.season));
}

// Groups the attempts by course, keeping each course's attempts in order.
function groupByCourse(attempts) {
  const byCourse = new Map();
  attempts.forEach((attempt) => {
    const key = String(attempt.course._id);
    byCourse.set(key, [...(byCourse.get(key) ?? []), attempt]);
  });
  return [...byCourse.values()];
}

const sumHours = (courses) => courses.reduce((total, course) => total + course.creditHours, 0);

// Req 54: splits the student's courses into completed (with grades), current and remaining.
// Each course lands in exactly one list, decided by all of its attempts:
// - passed in any attempt                      -> completed (grade of the passing attempt)
// - otherwise being taken now                   -> current
// - otherwise failed / unattended, never passed -> remaining, tagged "failed" / "unattended"
// - otherwise only planned                      -> remaining, tagged "not_taken"
export function buildAcademicHistory(student, records) {
  const completed = [];
  const current = [];
  const remaining = [];

  groupByCourse(listAttempts(records)).forEach((attempts) => {
    const { course } = attempts[0];
    const passed = attempts.filter((attempt) => attempt.status === 'completed').at(-1);

    if (passed) {
      completed.push({
        ...courseInfo(course, passed),
        grade: passed.grade ?? null,
        academicYear: passed.academicYear,
        season: passed.season ?? null,
        // True when the course was failed or not attended before it was passed.
        retaken: attempts.some((attempt) => ['failed', 'unattended'].includes(attempt.status))
      });
      return;
    }

    const inProgress = attempts.find((attempt) => attempt.status === 'current');
    if (inProgress) {
      current.push({
        ...courseInfo(course, inProgress),
        academicYear: inProgress.academicYear,
        season: inProgress.season ?? null
      });
      return;
    }

    const lastResult = attempts.filter((attempt) => RESULT_STATUSES.includes(attempt.status)).at(-1);
    remaining.push({
      ...courseInfo(course, attempts[0]),
      recommendedSemester: course.recommendedSemester ?? null,
      prerequisites: (course.prerequisites ?? []).map((prerequisite) => ({
        courseId: prerequisite._id,
        code: prerequisite.code,
        name: prerequisite.name
      })),
      offeringSeasons: course.offeringSeasons ?? [],
      status: lastResult ? lastResult.status : 'not_taken'
    });
  });

  // Failed / unattended courses first (they are mandatory), then by recommended semester.
  const remainingOrder = (course) => (course.status === 'not_taken' ? 1 : 0);
  remaining.sort((a, b) =>
    remainingOrder(a) - remainingOrder(b)
    || (a.recommendedSemester ?? 99) - (b.recommendedSemester ?? 99)
    || a.code.localeCompare(b.code));
  current.sort((a, b) => a.code.localeCompare(b.code));

  return {
    student: summarizeStudent(student),
    completed,
    current,
    remaining,
    sectionHours: {
      completed: sumHours(completed),
      current: sumHours(current),
      remaining: sumHours(remaining)
    }
  };
}

// Req 55: the academic years the student attended, newest first. A year counts when it has
// at least one result or a course in progress (so the current year is included).
export function listAttendedYears(records) {
  return records
    .filter((record) => record.courses.some(
      (attempt) => attempt.course && TRANSCRIPT_STATUSES.includes(attempt.status)
    ))
    .map((record) => record.academicYear)
    .sort((a, b) => b.localeCompare(a));
}

// Req 55: one academic year's transcript, grouped by Winter, Spring, Summer, First makeup and
// Second makeup. Only seasons with courses are included ("where applicable").
// Courses in progress show the result "in_progress" with no grade, and are not counted in the
// earned hours. Each season and the whole year show registered and earned credit hours, and
// each season also shows its semester GPA (see semesterGpa above).
export function buildTranscript(student, records, academicYear) {
  const record = records.find((item) => item.academicYear === academicYear);
  const rows = (record?.courses ?? [])
    .filter((attempt) => attempt.course && TRANSCRIPT_STATUSES.includes(attempt.status))
    .map((attempt) => ({
      ...courseInfo(attempt.course, attempt),
      season: attempt.season ?? null,
      grade: attempt.status === 'current' ? null : attempt.grade ?? null,
      result: TRANSCRIPT_RESULTS[attempt.status]
    }));

  const totals = (courses) => ({
    registeredHours: sumHours(courses),
    earnedHours: sumHours(courses.filter((course) => course.result === 'passed'))
  });

  // Known seasons in their fixed order, then any unexpected season value at the end.
  const seasons = [...new Set([...SEASON_ORDER, ...rows.map((row) => row.season)])]
    .map((season) => {
      const courses = rows
        .filter((row) => row.season === season)
        .map(({ season: _season, ...course }) => course)
        .sort((a, b) => a.code.localeCompare(b.code));
      return { season, courses, ...totals(courses), gpa: semesterGpa(courses) };
    })
    .filter((season) => season.courses.length > 0);

  return {
    student: summarizeStudent(student),
    academicYear,
    seasons,
    ...totals(rows)
  };
}
