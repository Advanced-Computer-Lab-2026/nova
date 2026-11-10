import CourseOffering from '../models/CourseOffering.js';
import { buildAcademicHistory, findAcademicRecords } from './academicHistoryService.js';
import { buildScheduleView } from './scheduleViewService.js';

// No student may take more than 34 credit hours in a term, even with approved extra hours (req 83).
export const MAX_TERM_CREDIT_HOURS = 34;

// Loads a schedule with everything validateAdvisingSchedule() needs.
export function populateScheduleForValidation(query) {
  return query.populate([
    { path: 'term', select: 'academicYear season' },
    {
      path: 'courses.course',
      select: 'code name creditHours courseType prerequisites',
      populate: { path: 'prerequisites', select: 'code name' }
    },
    { path: 'courses.offering', select: 'term isPublished instructors slots' }
  ]);
}

// Req 79 / 81: every problem that stops an advising schedule from being processed.
// `schedule` must be loaded with populateScheduleForValidation(). Returns a list of plain
// sentences; an empty list means the schedule is valid.
export async function validateAdvisingSchedule(schedule, student) {
  // Missing lecture/tutorial/lab slots, removed slots and timetable clashes.
  const { issues } = buildScheduleView(schedule, student);

  const history = buildAcademicHistory(student, await findAcademicRecords(student._id));
  const completed = new Set(history.completed.map((course) => String(course.courseId)));
  const mandatory = history.remaining.filter((course) => ['failed', 'unattended'].includes(course.status));
  const scheduledCourseIds = new Set(schedule.courses.map((entry) => String(entry.course?._id ?? entry.course)));

  let totalHours = 0;
  schedule.courses.forEach((entry) => {
    const { course, offering } = entry;
    if (!course) return;
    totalHours += course.creditHours ?? 0;

    if (offering && !offering.isPublished) {
      issues.push(`${course.code}: the course offering is not published.`);
    }
    if (offering && String(offering.term) !== String(schedule.term?._id ?? schedule.term)) {
      issues.push(`${course.code}: the course offering belongs to a different term.`);
    }
    if (completed.has(String(course._id))) {
      issues.push(`${course.code}: the student has already completed this course.`);
    }

    const missingPrerequisites = (course.prerequisites ?? [])
      .filter((prerequisite) => !completed.has(String(prerequisite._id ?? prerequisite)));
    if (missingPrerequisites.length > 0) {
      const codes = missingPrerequisites.map((prerequisite) => prerequisite.code ?? 'a prerequisite').join(', ');
      issues.push(`${course.code}: missing prerequisite ${codes}.`);
    }

    // Draft and review-ready schedules do not hold seats, so a full slot means processing would fail.
    entry.slots.forEach((slotId) => {
      const slot = offering?.slots?.find((candidate) => candidate._id.equals(slotId));
      if (slot && slot.assignedStudentCount >= slot.maximumCapacity) {
        issues.push(`${course.code}: no seats left in ${slot.type} group ${slot.groupNumber}.`);
      }
    });
  });

  if (totalHours > MAX_TERM_CREDIT_HOURS) {
    issues.push(`The schedule has ${totalHours} credit hours; the maximum is ${MAX_TERM_CREDIT_HOURS}.`);
  }

  // Failed and unattended courses are mandatory when they are offered in this term.
  const missingMandatory = mandatory.filter((course) => !scheduledCourseIds.has(String(course.courseId)));
  if (missingMandatory.length > 0) {
    const offered = await CourseOffering.find({
      term: schedule.term?._id ?? schedule.term,
      isPublished: true,
      course: { $in: missingMandatory.map((course) => course.courseId) }
    }).select('course').lean();
    const offeredIds = new Set(offered.map((offering) => String(offering.course)));
    missingMandatory
      .filter((course) => offeredIds.has(String(course.courseId)))
      .forEach((course) => issues.push(`${course.code}: mandatory course (${course.status}) is missing.`));
  }

  return issues;
}
