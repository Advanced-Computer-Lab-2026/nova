import AcademicRecord from '../models/AcademicRecord.js';
import '../models/Course.js';
import { GRADE_POINTS } from './academicHistoryService.js';
import { findCurrentSchedule } from './scheduleViewService.js';

// Feature 5 uses the university's scale from the transcript (A+ = 0.7 ... F = 5.0, lower is
// better). D (4.0) is the lowest passing grade. Planning never writes to the academic record.
export const BEST_POINTS = GRADE_POINTS['A+'];
export const WORST_POINTS = GRADE_POINTS.F;
export const GRADE_SCALE = Object.entries(GRADE_POINTS).map(([grade, points]) => ({ grade, points }));

const round2 = (value) => Math.round(value * 100) / 100;

// Points of a finished attempt for the cumulative GPA, or null when it does not count.
function attemptPoints(attempt) {
  if (attempt.status === 'unattended') return WORST_POINTS;
  const points = GRADE_POINTS[String(attempt.grade ?? '').trim().toUpperCase()];
  if (points !== undefined) return points;
  return attempt.status === 'failed' ? WORST_POINTS : null;
}

// 5.1 Starting point: cumulative GPA and counted hours from the academic record, plus the
// courses being taken now (from the record, or the current schedule if the record has none).
export async function plannerStartingPoint(student) {
  const records = await AcademicRecord.find({ student: student._id }).populate('courses.course', 'code name creditHours').lean();
  let points = 0;
  let hours = 0;
  const current = new Map();
  records.forEach((record) => record.courses.forEach((attempt) => {
    if (!attempt.course) return;
    const creditHours = attempt.course.creditHours ?? attempt.creditHours ?? 0;
    if (attempt.status === 'current') {
      current.set(String(attempt.course._id), { id: attempt.course._id, code: attempt.course.code, name: attempt.course.name, creditHours });
      return;
    }
    if (!['completed', 'failed', 'unattended'].includes(attempt.status)) return;
    const value = attemptPoints(attempt);
    if (value === null || !creditHours) return;
    points += value * creditHours;
    hours += creditHours;
  }));

  if (current.size === 0) {
    const schedule = await findCurrentSchedule(student._id);
    schedule?.courses.forEach((entry) => {
      if (entry.course) current.set(String(entry.course._id), { id: entry.course._id, code: entry.course.code, name: entry.course.name, creditHours: entry.course.creditHours ?? 0 });
    });
  }

  let cumulativeGpa = hours ? round2(points / hours) : null;
  let countedHours = hours;
  // No graded attempts on record: fall back to the GPA and hours on the student's profile.
  if (!hours && typeof student.student?.gpa === 'number') {
    cumulativeGpa = round2(student.student.gpa);
    countedHours = student.student.completedHours ?? 0;
  }
  return { cumulativeGpa, countedHours, courses: [...current.values()].sort((a, b) => a.code.localeCompare(b.code)) };
}

export function validGrade(grade) {
  return Object.prototype.hasOwnProperty.call(GRADE_POINTS, String(grade ?? '').trim().toUpperCase());
}

export function validTarget(target) {
  return typeof target === 'number' && Number.isFinite(target) && target >= BEST_POINTS && target <= WORST_POINTS;
}

// 5.2-5.6 The projection for a target and a set of expected grades ({ courseId: grade }).
export function project(start, { target, grades = {} } = {}) {
  const priorPoints = (start.cumulativeGpa ?? 0) * start.countedHours;
  const priorHours = start.countedHours;
  const plannedHours = start.courses.reduce((total, course) => total + (course.creditHours || 0), 0);

  let gradedPoints = 0;
  let gradedHours = 0;
  const rows = start.courses.map((course) => {
    const grade = grades[String(course.id)] ? String(grades[String(course.id)]).trim().toUpperCase() : null;
    const points = grade && validGrade(grade) ? GRADE_POINTS[grade] : null;
    if (points !== null && course.creditHours) { gradedPoints += points * course.creditHours; gradedHours += course.creditHours; }
    return { courseId: course.id, code: course.code, creditHours: course.creditHours, grade: points === null ? null : grade, points };
  });

  const projectedSemesterGpa = gradedHours ? round2(gradedPoints / gradedHours) : null;
  const projectedCumulativeGpa = priorHours + gradedHours ? round2((priorPoints + gradedPoints) / (priorHours + gradedHours)) : null;
  const bestCumulativeGpa = priorHours + plannedHours ? round2((priorPoints + BEST_POINTS * plannedHours) / (priorHours + plannedHours)) : null;
  const worstCumulativeGpa = priorHours + plannedHours ? round2((priorPoints + WORST_POINTS * plannedHours) / (priorHours + plannedHours)) : null;

  const result = {
    rows,
    plannedHours,
    gradedHours,
    complete: plannedHours > 0 && gradedHours === plannedHours,
    projectedSemesterGpa,
    projectedCumulativeGpa,
    bestCumulativeGpa,
    target: validTarget(target) ? round2(target) : null,
    requiredSemesterGpa: null,
    targetReachable: null,
    alreadySecured: false,
    meetsTarget: null,
    gap: null
  };
  if (result.target === null || plannedHours === 0) return result;

  // Lower is better: the semester GPA needed so the cumulative GPA ends at (or below) the target.
  const required = priorHours ? (result.target * (priorHours + plannedHours) - priorPoints) / plannedHours : result.target;
  result.requiredSemesterGpa = round2(Math.min(Math.max(required, 0), WORST_POINTS));
  result.targetReachable = required >= BEST_POINTS - 1e-9;
  result.alreadySecured = worstCumulativeGpa !== null && worstCumulativeGpa <= result.target + 1e-9;
  if (projectedCumulativeGpa !== null) {
    result.meetsTarget = projectedCumulativeGpa <= result.target + 1e-9;
    result.gap = round2(projectedCumulativeGpa - result.target);
  }
  return result;
}
