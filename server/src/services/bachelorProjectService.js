import Course from '../models/Course.js';
import StudentSchedule from '../models/StudentSchedule.js';

// Req 60: the bachelor project on an advising student's draft schedule.
// A bachelor student may take up to four courses with the project: at most two core courses and
// two humanities. Every course on a project schedule is treated as extra hours (the extra-hours
// request, approval and payment flow is req 83-90, built by other members).

export const BACHELOR_PROJECT_SEASONS = ['winter', 'spring'];
export const MAX_CORE_WITH_PROJECT = 2;
export const MAX_HUMANITIES_WITH_PROJECT = 2;

// Humanities named by the requirement: German courses, Seminar, Introduction to Management and
// Project Management. The catalogue has no Seminar course; Introduction to Management (MNGT601) is
// typed "core" there, so the list is explicit instead of using courseType.
export const BACHELOR_HUMANITIES_CODES = Object.freeze(['DE101', 'DE202', 'DE303', 'DE404', 'MNGT601', 'HUMA1001']);

const normalizeCode = (code) => String(code ?? '').replace(/\s+/g, '').toUpperCase();
const SEASON_LABELS = { winter: 'Winter', spring: 'Spring' };
export const seasonLabel = (season) => SEASON_LABELS[season] ?? season;

// 'humanities' | 'core' | 'other' (electives and anything else: not allowed with the project).
export function bachelorCourseCategory(course) {
  if (BACHELOR_HUMANITIES_CODES.includes(normalizeCode(course?.code))) return 'humanities';
  if (course?.courseType === 'core') return 'core';
  return 'other';
}

const listCodes = (courses) => courses.map((course) => course.code).join(', ');

// Counts the courses next to the project and lists every rule they break (empty = allowed).
// courses: [{ code, name, courseType, creditHours }].
export function summarizeBachelorCourses(courses) {
  const core = courses.filter((course) => bachelorCourseCategory(course) === 'core');
  const humanities = courses.filter((course) => bachelorCourseCategory(course) === 'humanities');
  const other = courses.filter((course) => bachelorCourseCategory(course) === 'other');

  const problems = [];
  if (other.length) {
    problems.push(`Only core and humanities courses can be taken with the bachelor project. Remove ${listCodes(other)} first.`);
  }
  if (core.length > MAX_CORE_WITH_PROJECT) {
    problems.push(`The bachelor project allows at most ${MAX_CORE_WITH_PROJECT} core courses; this schedule would have ${core.length} (${listCodes(core)}).`);
  }
  if (humanities.length > MAX_HUMANITIES_WITH_PROJECT) {
    problems.push(`The bachelor project allows at most ${MAX_HUMANITIES_WITH_PROJECT} humanities; this schedule would have ${humanities.length} (${listCodes(humanities)}).`);
  }

  return {
    counts: { core: core.length, humanities: humanities.length, other: other.length, total: courses.length },
    limits: { core: MAX_CORE_WITH_PROJECT, humanities: MAX_HUMANITIES_WITH_PROJECT },
    // Every course next to the project is extra hours.
    extraHours: courses.reduce((total, course) => total + (course.creditHours ?? 0), 0),
    courses: courses.map((course) => ({
      code: course.code,
      name: course.name,
      creditHours: course.creditHours ?? 0,
      category: bachelorCourseCategory(course)
    })),
    problems
  };
}

// The catalogue entries of a schedule's courses (populated or not).
async function scheduleCourses(schedule) {
  const ids = (schedule?.courses ?? []).map((entry) => entry.course?._id ?? entry.course);
  if (!ids.length) return [];
  const found = await Course.find({ _id: { $in: ids } }).select('code name courseType creditHours').lean();
  const byId = new Map(found.map((course) => [String(course._id), course]));
  return ids.map((id) => byId.get(String(id)) ?? { code: 'Unknown course', name: '', courseType: null, creditHours: 0 });
}

// For Member 4 (req 71, add a course to a draft) and anyone else changing a draft's courses:
// may `newCourse` (a Course document or id; optional) be on this schedule given its bachelor project?
//   const check = await checkBachelorCourseLimit(schedule, courseId);
//   if (!check.ok) return res.status(409).json({ message: check.message });
// A schedule without a bachelor project is always ok (applies: false).
export async function checkBachelorCourseLimit(schedule, newCourse = null) {
  if (!schedule?.bachelorProject?.season) return { ok: true, applies: false, message: null, problems: [] };

  const courses = await scheduleCourses(schedule);
  if (newCourse) {
    const course = newCourse.code
      ? newCourse
      : await Course.findById(newCourse).select('code name courseType creditHours').lean();
    if (course) courses.push(course);
  }

  const summary = summarizeBachelorCourses(courses);
  return { ok: summary.problems.length === 0, applies: true, message: summary.problems[0] ?? null, ...summary };
}

// The student's current draft schedule (the newest term if there are several), or null.
export async function findDraftSchedule(studentId) {
  const drafts = await StudentSchedule.find({ student: studentId, status: 'draft' })
    .populate('term', 'season academicYear startDate')
    .lean();
  drafts.sort((a, b) => new Date(b.term?.startDate ?? 0) - new Date(a.term?.startDate ?? 0));
  return drafts[0] ?? null;
}

// Everything the overview needs about the project for one student.
export async function describeBachelorProject(schedule) {
  if (!schedule) return null;
  const courses = await scheduleCourses(schedule);
  const term = schedule.term?.season
    ? `${schedule.term.season.charAt(0).toUpperCase()}${schedule.term.season.slice(1)} ${schedule.term.academicYear}`
    : null;
  return {
    scheduleId: String(schedule._id),
    term,
    season: schedule.bachelorProject?.season ?? null,
    addedAt: schedule.bachelorProject?.addedAt ?? null,
    ...summarizeBachelorCourses(courses)
  };
}
