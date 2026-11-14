import { SLOT_TYPES, toMinutes } from './scheduleViewService.js';

// Req 79: every problem that stops a draft advising schedule from being processed.
// Each issue has a category, so the screen can group them, and is blocking: Req 80 refuses
// to mark a schedule Ready for Student Review while any issue remains.
export const IssueCategory = Object.freeze({
  COURSES: 'courses',
  MANDATORY: 'mandatory_course',
  PREREQUISITE: 'prerequisite',
  OFFERING: 'offering',
  SLOT: 'missing_slot',
  CLASH: 'timetable_clash',
  CAPACITY: 'capacity',
  CREDIT_HOURS: 'credit_hours'
});

export const CategoryLabel = Object.freeze({
  courses: 'Courses',
  mandatory_course: 'Missing mandatory courses',
  prerequisite: 'Prerequisites',
  offering: 'Unpublished offerings',
  missing_slot: 'Missing required slots',
  timetable_clash: 'Timetable clashes',
  capacity: 'Capacity',
  credit_hours: 'Credit hours'
});

const issue = (category, message, courseCode = null) => ({ category, courseCode, severity: 'blocking', message });

const sessionsOverlap = (a, b) =>
  a.day === b.day && toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(b.startTime) < toMinutes(a.endTime);

// Pure function: all inputs are plain data, so it is easy to test.
//  - courses: the scheduled courses, each { courseId, code, creditHours, prerequisites: [{ id, code }],
//      offering: null | { isPublished, termId, slots: [{ id, type, day, startTime, endTime, maximumCapacity,
//      assignedStudentCount, groupNumber }] }, slotIds: [], reservedSlotIds: [] }
//  - mandatoryCourses: [{ courseId, code }] failed or unattended courses with no approved removal
//  - completedCourseIds: courses the student has passed
//  - allowance: result of calculateAllowance (allowedHours is null for first-year students)
//  - approvedExtraHours: hours added by an approved extra-hours request (0 until that feature exists)
export function findDraftValidationIssues({
  courses,
  mandatoryCourses = [],
  completedCourseIds = new Set(),
  allowance = null,
  approvedExtraHours = 0,
  termId = null
}) {
  const issues = [];
  if (courses.length === 0) issues.push(issue(IssueCategory.COURSES, 'No courses have been added to this schedule.'));

  const scheduledIds = new Set(courses.map((course) => String(course.courseId)));
  mandatoryCourses.forEach((course) => {
    if (!scheduledIds.has(String(course.courseId))) {
      issues.push(issue(IssueCategory.MANDATORY, `${course.code} is mandatory for this student and is not in the schedule.`, course.code));
    }
  });

  const sessions = [];
  courses.forEach((course) => {
    course.prerequisites.forEach((prerequisite) => {
      if (!completedCourseIds.has(String(prerequisite.id))) {
        issues.push(issue(IssueCategory.PREREQUISITE, `${course.code}: prerequisite ${prerequisite.code ?? 'course'} has not been completed.`, course.code));
      }
    });

    const offering = course.offering;
    if (!offering) {
      issues.push(issue(IssueCategory.OFFERING, `${course.code}: the course offering no longer exists.`, course.code));
      return;
    }
    if (!offering.isPublished) issues.push(issue(IssueCategory.OFFERING, `${course.code}: the course offering is not published.`, course.code));
    if (termId && String(offering.termId) !== String(termId)) {
      issues.push(issue(IssueCategory.OFFERING, `${course.code}: the course offering belongs to a different term.`, course.code));
    }

    const assigned = [];
    course.slotIds.forEach((slotId) => {
      const slot = offering.slots.find((candidate) => String(candidate.id) === String(slotId));
      if (!slot) {
        issues.push(issue(IssueCategory.SLOT, `${course.code}: an assigned slot no longer exists.`, course.code));
        return;
      }
      assigned.push(slot);
      sessions.push({ ...slot, code: course.code });
      if ((slot.assignedStudentCount ?? 0) > slot.maximumCapacity) {
        issues.push(issue(IssueCategory.CAPACITY, `${course.code}: ${slot.type} group ${slot.groupNumber} is over capacity.`, course.code));
      }
      if (!course.reservedSlotIds.some((reservedId) => String(reservedId) === String(slotId))) {
        issues.push(issue(IssueCategory.CAPACITY, `${course.code}: ${slot.type} group ${slot.groupNumber} has no recorded seat reservation.`, course.code));
      }
    });

    // A course needs one slot of every type its offering has (it may meet more than once a week).
    SLOT_TYPES.filter((type) => offering.slots.some((slot) => slot.type === type)).forEach((type) => {
      if (!assigned.some((slot) => slot.type === type)) {
        issues.push(issue(IssueCategory.SLOT, `${course.code}: no ${type} slot is assigned.`, course.code));
      }
    });
  });

  sessions.forEach((a, index) => {
    sessions.slice(index + 1).forEach((b) => {
      if (sessionsOverlap(a, b)) {
        issues.push(issue(IssueCategory.CLASH, `Time clash on ${a.day}: ${a.code} ${a.type} and ${b.code} ${b.type}.`));
      }
    });
  });

  const selectedHours = courses.reduce((total, course) => total + (course.creditHours ?? 0), 0);
  const allowedHours = allowance?.allowedHours ?? null;
  // First-year students follow a fixed curriculum load, so there is no limit to compare with.
  const limit = allowedHours === null ? null : allowedHours + Math.max(0, approvedExtraHours);
  if (limit !== null && selectedHours > limit) {
    issues.push(issue(
      IssueCategory.CREDIT_HOURS,
      `The schedule has ${selectedHours} credit hours, which is more than the ${limit} allowed (${allowedHours} allowed${approvedExtraHours > 0 ? ` plus ${approvedExtraHours} approved extra` : ''}).`
    ));
  }

  return {
    issues,
    creditHours: { selected: selectedHours, allowed: allowedHours, approvedExtra: Math.max(0, approvedExtraHours), limit }
  };
}

// Counts per category, in a fixed order, for the summary shown above the issue list.
export function summarizeIssues(issues) {
  return Object.keys(CategoryLabel)
    .map((category) => ({ category, label: CategoryLabel[category], count: issues.filter((item) => item.category === category).length }))
    .filter((entry) => entry.count > 0);
}
