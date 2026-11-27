import Role from '../data/enums/role.enum.js';
import StudentSchedule from '../models/StudentSchedule.js';
// Imported so the models used by populate() below are registered with mongoose.
import '../models/AcademicTerm.js';
import '../models/Course.js';
import '../models/CourseOffering.js';

// GUC teaching days (Saturday to Thursday). A day with no classes is a day off.
export const TEACHING_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const ALL_DAYS = [...TEACHING_DAYS, 'Friday'];
export const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];

export const ScheduleStatus = Object.freeze({
  DRAFT: 'draft',
  READY_FOR_STUDENT_REVIEW: 'ready_for_student_review',
  PROCESSED: 'processed'
});

export const studentRoles = [Role.NORMAL_STUDENT, Role.ADVISING_STUDENT];

// Times are stored as 24-hour "HH:MM".
export function toMinutes(time) {
  const [hours, minutes] = String(time).split(':').map(Number);
  return hours * 60 + minutes;
}

function normalizeDay(day) {
  const text = String(day ?? '').trim();
  return ALL_DAYS.find((name) => name.toLowerCase() === text.toLowerCase()) ?? text;
}

function sessionsOverlap(a, b) {
  return (
    a.day === b.day &&
    toMinutes(a.startTime) < toMinutes(b.endTime) &&
    toMinutes(b.startTime) < toMinutes(a.endTime)
  );
}

// The "current" schedule is the one of the term running today. If no term is running
// (for example between terms), it is the schedule of the most recent term.
export async function findCurrentSchedule(studentUserId) {
  const schedules = await StudentSchedule.find({ student: studentUserId }).populate(
    'term',
    'academicYear season startDate endDate'
  );

  if (schedules.length === 0) {
    return null;
  }

  const now = new Date();
  const startOf = (schedule) => schedule.term?.startDate?.getTime() ?? 0;
  const running = schedules.find(
    (schedule) => schedule.term && schedule.term.startDate <= now && now <= schedule.term.endDate
  );
  const current = running ?? schedules.sort((a, b) => startOf(b) - startOf(a))[0];

  await current.populate([
    { path: 'courses.course', select: 'code name creditHours courseType' },
    { path: 'courses.offering', select: 'instructors slots' }
  ]);

  return current;
}

// A lecture, tutorial or lab group may meet more than once a week (for example lab group 1 on
// Sunday 10:00 and 11:45). A student in that group attends every one of its weekly sessions, so
// assigning only some of them leaves the schedule incomplete (Reqs 79/80: every lecture, tutorial
// and lab slot must be assigned). Returns one message per partly assigned group.
// offeringSlots and assignedSlots are plain slots with an id (or _id / slotId), type and groupNumber.
export function findPartlyAssignedGroups(code, offeringSlots, assignedSlots) {
  const key = (slot) => String(slot.id ?? slot._id ?? slot.slotId);
  const group = (slot) => String(slot.groupNumber).trim().toLocaleLowerCase();
  const assignedIds = new Set(assignedSlots.map(key));
  const messages = [];
  SLOT_TYPES.forEach((type) => {
    const chosen = [...new Set(assignedSlots.filter((slot) => slot.type === type).map(group))];
    if (chosen.length !== 1) return; // none chosen, or several groups (reported separately)
    const inGroup = offeringSlots.filter((slot) => slot.type === type && group(slot) === chosen[0]);
    const missing = inGroup.filter((slot) => !assignedIds.has(key(slot)));
    if (missing.length === 0) return;
    const label = inGroup.find((slot) => assignedIds.has(key(slot)))?.groupNumber ?? chosen[0];
    const when = missing.map((slot) => `${normalizeDay(slot.day)} ${slot.startTime}`).join(', ');
    messages.push(`${code}: ${type} group ${label} meets ${inGroup.length} times a week, but only ${inGroup.length - missing.length} of its sessions ${inGroup.length - missing.length === 1 ? 'is' : 'are'} assigned. Also assign ${when}.`);
  });
  return messages;
}

// Resolves the slot IDs saved on each scheduled course into the offering's slot details.
function resolveCourses(schedule) {
  return schedule.courses.map((entry) => {
    const offeringSlots = entry.offering?.slots ?? [];
    const slots = [];
    let missingSlots = 0;

    entry.slots.forEach((slotId) => {
      const slot = offeringSlots.find((candidate) => candidate._id.equals(slotId));
      if (!slot) {
        missingSlots += 1;
        return;
      }
      slots.push({
        slotId: slot._id,
        type: slot.type,
        groupNumber: slot.groupNumber,
        day: normalizeDay(slot.day),
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room
      });
    });

    slots.sort((a, b) => SLOT_TYPES.indexOf(a.type) - SLOT_TYPES.indexOf(b.type));

    return {
      courseId: entry.course?._id ?? null,
      code: entry.course?.code ?? 'N/A',
      name: entry.course?.name ?? 'Course no longer in the catalogue',
      creditHours: entry.course?.creditHours ?? 0,
      instructors: entry.offering?.instructors ?? [],
      slots,
      // Used only for the completeness check below; removed before sending the response.
      offeringExists: Boolean(entry.offering),
      offeredTypes: SLOT_TYPES.filter((type) => offeringSlots.some((slot) => slot.type === type)),
      partlyAssigned: findPartlyAssignedGroups(entry.course?.code ?? 'N/A', offeringSlots, slots),
      missingSlots
    };
  });
}

// A draft is complete when every course has its lecture, tutorial and lab slots assigned
// (for each type the course offers) and nothing clashes. A course may meet more than once
// a week, so several slots of the same type are allowed. Returns the list of problems found.
function findScheduleIssues(courses) {
  if (courses.length === 0) {
    return ['No courses have been added to this schedule.'];
  }

  const issues = [];
  const sessions = [];

  courses.forEach((course) => {
    if (!course.offeringExists) {
      issues.push(`${course.code}: the course offering no longer exists.`);
      return;
    }
    if (course.missingSlots > 0) {
      issues.push(`${course.code}: an assigned slot no longer exists.`);
    }
    course.offeredTypes.forEach((type) => {
      if (!course.slots.some((slot) => slot.type === type)) {
        issues.push(`${course.code}: no ${type} slot is assigned.`);
      }
    });
    issues.push(...course.partlyAssigned);
    course.slots.forEach((slot) => sessions.push({ ...slot, code: course.code }));
  });

  sessions.forEach((a, index) => {
    sessions.slice(index + 1).forEach((b) => {
      if (sessionsOverlap(a, b)) {
        issues.push(`Time clash on ${a.day}: ${a.code} ${a.type} and ${b.code} ${b.type}.`);
      }
    });
  });

  return issues;
}

// Groups the sessions by day for the weekly calendar and marks the days off.
function buildWeek(courses) {
  const sessions = courses.flatMap((course) =>
    course.slots.map((slot) => ({
      courseId: course.courseId,
      courseCode: course.code,
      courseName: course.name,
      ...slot
    }))
  );

  // Friday (or any unexpected day) is only shown when a class is actually on it.
  const extraDays = [...new Set(sessions.map((session) => session.day))].filter(
    (day) => !TEACHING_DAYS.includes(day)
  );

  const days = [...TEACHING_DAYS, ...extraDays].map((day) => {
    const daySessions = sessions
      .filter((session) => session.day === day)
      .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
    return { day, isDayOff: daySessions.length === 0, sessions: daySessions };
  });

  return { days, daysOff: days.filter((day) => day.isDayOff).map((day) => day.day) };
}

// Builds the schedule that is sent to the client, plus the problems that make a draft incomplete.
export function buildScheduleView(schedule, student) {
  const resolvedCourses = resolveCourses(schedule);
  const issues = findScheduleIssues(resolvedCourses);
  const { days, daysOff } = buildWeek(resolvedCourses);

  const view = {
    id: schedule._id,
    status: schedule.status,
    groupNumber: schedule.groupNumber ?? null,
    processedAt: schedule.processedAt ?? null,
    term: schedule.term
      ? {
          id: schedule.term._id,
          academicYear: schedule.term.academicYear,
          season: schedule.term.season
        }
      : null,
    student: {
      id: student._id,
      fullName: student.fullName,
      email: student.email,
      role: student.role,
      studentId: student.student?.studentId ?? null,
      major: student.student?.major ?? null,
      currentSemester: student.student?.currentSemester ?? null
    },
    courses: resolvedCourses.map(({ offeringExists, offeredTypes, missingSlots, partlyAssigned, ...course }) => course),
    days,
    daysOff
  };

  return { view, issues };
}

// Req 31 visibility rules for a student looking at their own schedule:
// - a processed schedule is always visible;
// - an advising student sees a schedule once it is marked Ready for Student Review.
// A later staff edit may make the schedule incomplete; it stays visible so the student
// can see the current schedule and its validation issues.
export function isVisibleToStudent(student, schedule, issues) {
  if (schedule.status === ScheduleStatus.PROCESSED) {
    return true;
  }

  return (
    student.role === Role.ADVISING_STUDENT &&
    schedule.status === ScheduleStatus.READY_FOR_STUDENT_REVIEW
  );
}
