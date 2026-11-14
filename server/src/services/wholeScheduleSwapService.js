import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import StudentSchedule from '../models/StudentSchedule.js';
import WholeScheduleSwapRequest, { SwapStatus } from '../models/WholeScheduleSwapRequest.js';
import { describeSlot, describeTemplateCourses, SLOT_TYPE_ORDER } from './scheduleTemplateService.js';

export const sortedUnique = (codes) => [...new Set(codes)].sort();
export const sameSet = (a, b) => a.length === b.length && a.every((code, index) => code === b[index]);

// Same rule as req 34: the swap is open until the term's whole-schedule swap deadline.
export function swapDeadlinePassed(term, now = new Date()) {
  const deadline = term?.wholeScheduleSwapDeadline;
  return Boolean(deadline) && now > new Date(deadline);
}

// The student's processed schedule, found the same way as req 34.
export function findProcessedSchedule(studentId, session) {
  const query = StudentSchedule.findOne({ student: studentId, status: 'processed' })
    .sort({ createdAt: -1 })
    .populate('courses.course', 'code name')
    .populate('term', 'wholeScheduleSwapDeadline academicYear season');
  return session ? query.session(session) : query;
}

export const scheduleCodes = (schedule) =>
  sortedUnique(schedule.courses.filter((entry) => entry.course?.code).map((entry) => entry.course.code));

// Course codes of a schedule whose courses are not populated (used inside the swap transaction).
export async function loadScheduleCodes(schedule, session) {
  const courses = await Course.find({ _id: { $in: schedule.courses.map((entry) => entry.course) } })
    .select('code')
    .session(session);
  return sortedUnique(courses.map((course) => course.code));
}

// Groups (templates) of the same term that have exactly the same set of courses (as req 34).
export async function findEligibleTemplates(schedule) {
  const myCodes = scheduleCodes(schedule);
  const templates = await ScheduleTemplate.find({ term: schedule.term._id, _id: { $ne: schedule.sourceTemplate } })
    .sort({ groupNumber: 1 })
    .populate({ path: 'courses.offering', populate: { path: 'course', select: 'code name' } });
  return templates
    .map((template) => ({ template, courses: describeTemplateCourses(template) }))
    .filter(({ courses }) => sameSet(sortedUnique(courses.map((course) => course.courseCode)), myCodes));
}

export function describeGroup(template, courses) {
  return {
    templateId: String(template._id),
    groupNumber: template.groupNumber,
    major: template.major,
    semester: template.semester,
    courses
  };
}

// Loads and describes the given templates in one query: Map(templateId -> group description).
export async function loadGroupDescriptions(templateIds) {
  const templates = await ScheduleTemplate.find({ _id: { $in: templateIds } })
    .populate({ path: 'courses.offering', populate: { path: 'course', select: 'code name' } });
  return new Map(templates.map((template) => [String(template._id), describeGroup(template, describeTemplateCourses(template))]));
}

// A copy of a student's schedule that can be stored on the request: no seat counts, which go stale.
// Needs `courses.course` (code, name) and `courses.offering` (slots) populated.
export function snapshotSchedule(schedule) {
  return schedule.courses
    .filter((entry) => entry.course && entry.offering)
    .map((entry) => ({
      courseCode: entry.course.code,
      courseName: entry.course.name,
      slots: entry.slots
        .map((slotId) => entry.offering.slots.id(slotId))
        .filter(Boolean)
        .map((slot) => {
          const { remainingCapacity, ...rest } = describeSlot(slot);
          return rest;
        })
        .sort((a, b) => SLOT_TYPE_ORDER.indexOf(a.type) - SLOT_TYPE_ORDER.indexOf(b.type))
    }))
    .sort((a, b) => a.courseCode.localeCompare(b.courseCode));
}

// Marks open requests whose term swap deadline has passed as Expired. Run before any read
// or change, so a request never looks open after its deadline (reqs 35, 38, 39).
export async function expireOverdueRequests(filter = {}) {
  const open = await WholeScheduleSwapRequest.find({ ...filter, status: SwapStatus.OPEN }).select('term');
  if (!open.length) return 0;
  const terms = await AcademicTerm.find({ _id: { $in: open.map((request) => request.term) } }).select('wholeScheduleSwapDeadline');
  const termById = new Map(terms.map((term) => [String(term._id), term]));
  const overdue = open.filter((request) => swapDeadlinePassed(termById.get(String(request.term)))).map((request) => request._id);
  if (!overdue.length) return 0;
  const result = await WholeScheduleSwapRequest.updateMany(
    { _id: { $in: overdue }, status: SwapStatus.OPEN },
    { $set: { status: SwapStatus.EXPIRED, expiredAt: new Date() } }
  );
  return result.modifiedCount;
}

// Exchanges the slot assignments of two schedules that hold the same courses. Returns the new
// `courses` arrays, or null when the schedules do not hold the same course offerings.
// Both arrays keep the other student's slots AND the matching capacity-reservation markers,
// so every seat stays reserved exactly once and no capacity counter has to change.
export function exchangeScheduleCourses(requesterCourses, completerCourses) {
  if (requesterCourses.length !== completerCourses.length) return null;
  const byOffering = (courses) => new Map(courses.map((entry) => [String(entry.offering), entry]));
  const requesterByOffering = byOffering(requesterCourses);
  const completerByOffering = byOffering(completerCourses);
  if (requesterByOffering.size !== requesterCourses.length || completerByOffering.size !== completerCourses.length) return null;
  if ([...requesterByOffering.keys()].some((id) => !completerByOffering.has(id))) return null;

  const take = (own, other) => ({
    course: own.course,
    offering: own.offering,
    slots: [...other.slots],
    reservedSlots: [...(other.reservedSlots ?? [])]
  });
  return {
    requester: requesterCourses.map((entry) => take(entry, completerByOffering.get(String(entry.offering)))),
    completer: completerCourses.map((entry) => take(entry, requesterByOffering.get(String(entry.offering))))
  };
}

// True when every assigned slot has exactly one recorded capacity reservation (as other schedule code checks).
export function reservationsAreConsistent(courses) {
  return courses.every((entry) => {
    const assigned = entry.slots.map(String);
    const reserved = (entry.reservedSlots ?? []).map(String);
    return new Set(assigned).size === assigned.length
      && new Set(reserved).size === reserved.length
      && assigned.length === reserved.length
      && assigned.every((id) => reserved.includes(id));
  });
}
