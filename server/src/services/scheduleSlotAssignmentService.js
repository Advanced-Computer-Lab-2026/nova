import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import Role from '../data/enums/role.enum.js';
import { buildScheduleView } from './scheduleViewService.js';
import { reserveOfferingSlot } from './scheduleCapacityService.js';
import { assertNoSlotOverlaps } from './scheduleSlotValidationService.js';

const fail = (status, message) => Object.assign(new Error(message), { status });
const assignableStatuses = ['draft', 'ready_for_student_review'];

export function assertOneGroupPerType(assignedIds, selectedSlots, offering) {
  const groups = new Map();
  for (const slotId of [...assignedIds, ...selectedSlots.map(slot => String(slot._id))]) {
    const slot = offering.slots.id(slotId);
    if (!slot) throw fail(409, 'An assigned slot no longer exists in its offering. Reconcile the schedule before changing it.');
    const group = groups.get(slot.type) ?? new Set();
    group.add(String(slot.groupNumber).trim().toLocaleLowerCase());
    groups.set(slot.type, group);
  }
  for (const [type, numbers] of groups) {
    if (numbers.size > 1) throw fail(409, `A course can have only one ${type} group assigned for this term.`);
  }
}

function assertIds({ studentId, scheduleId, courseId }) {
  if (![scheduleId, courseId].every(mongoose.isValidObjectId)) {
    throw fail(400, 'Invalid schedule or course ID.');
  }
  if (!String(studentId ?? '').trim()) throw fail(400, 'A student ID is required.');
}

export async function loadAssignableCourse({ studentId, scheduleId, courseId, session }) {
  assertIds({ studentId, scheduleId, courseId });
  const studentQuery = User.findOne({
    'student.studentId': String(studentId).trim(),
    role: Role.ADVISING_STUDENT
  }).select('fullName email role student');
  const student = session ? await studentQuery.session(session) : await studentQuery;
  if (!student) throw fail(404, 'Advising student not found.');

  const scheduleQuery = StudentSchedule.findOne({ _id: scheduleId, student: student._id });
  const schedule = session ? await scheduleQuery.session(session) : await scheduleQuery;
  if (!schedule) throw fail(404, 'Student schedule not found.');
  if (!assignableStatuses.includes(schedule.status)) {
    throw fail(409, 'Slots can only be assigned to a draft or review-ready schedule.');
  }

  const matches = schedule.courses.filter((entry) => String(entry.course) === String(courseId));
  if (!matches.length) throw fail(409, 'The course must already be in the selected schedule.');
  if (matches.length !== 1) throw fail(409, 'The schedule contains duplicate entries for this course.');

  const scheduledCourse = matches[0];
  const offeringQuery = CourseOffering.findOne({
    _id: scheduledCourse.offering,
    course: courseId,
    term: schedule.term,
    isPublished: true
  }).populate('course', 'code name');
  const offering = session ? await offeringQuery.session(session) : await offeringQuery;
  if (!offering?.course) throw fail(409, 'The course offering is not published for this schedule term.');

  return { student, schedule, scheduledCourse, offering };
}

function slotDetails(slot, assignedIds = new Set()) {
  return {
    slotId: String(slot._id),
    type: slot.type,
    groupNumber: slot.groupNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room,
    maximumCapacity: slot.maximumCapacity,
    assignedStudentCount: slot.assignedStudentCount ?? 0,
    remainingCapacity: (slot.maximumCapacity ?? 0) - (slot.assignedStudentCount ?? 0),
    isAssigned: assignedIds.has(String(slot._id))
  };
}

export async function getDraftCourseSlotOptions(params) {
  const { student, schedule, scheduledCourse, offering } = await loadAssignableCourse(params);
  const assignedIds = new Set(scheduledCourse.slots.map(String));
  return {
    schedule: { id: String(schedule._id), status: schedule.status, termId: String(schedule.term) },
    student: { studentId: student.student.studentId, fullName: student.fullName },
    course: {
      courseId: String(scheduledCourse.course),
      offeringId: String(offering._id),
      code: offering.course.code,
      name: offering.course.name
    },
    slots: offering.slots.map((slot) => slotDetails(slot, assignedIds))
  };
}

export async function assignDraftCourseSlots({ studentId, scheduleId, courseId, slotIds }) {
  assertIds({ studentId, scheduleId, courseId });
  if (!Array.isArray(slotIds) || slotIds.length === 0) throw fail(400, 'Select at least one slot.');
  if (!slotIds.every(mongoose.isValidObjectId)) throw fail(400, 'Every slot ID must be valid.');
  const normalizedIds = slotIds.map(String);
  if (new Set(normalizedIds).size !== normalizedIds.length) throw fail(400, 'A slot cannot be selected more than once.');

  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const context = await loadAssignableCourse({ studentId, scheduleId, courseId, session });
      const { student, schedule, scheduledCourse, offering } = context;
      const assignedSlotIds = scheduledCourse.slots.map(String);
      const recordedReservations = (scheduledCourse.reservedSlots ?? []).map(String);
      if (new Set(assignedSlotIds).size !== assignedSlotIds.length
        || new Set(recordedReservations).size !== recordedReservations.length
        || assignedSlotIds.some((id) => !recordedReservations.includes(id))
        || recordedReservations.some((id) => !assignedSlotIds.includes(id))) {
        throw fail(409, 'This schedule’s capacity records need reconciliation before more slots can be assigned.');
      }
      const alreadyAssigned = new Set(assignedSlotIds);
      if (normalizedIds.some((id) => alreadyAssigned.has(id))) {
        throw fail(409, 'One or more selected slots are already assigned to this course.');
      }
      const selectedSlots = normalizedIds.map((id) => {
        const slot = offering.slots.id(id);
        if (!slot) throw fail(400, 'A selected slot does not belong to this course’s published offering.');
        return { ...slot.toObject(), courseCode: offering.course.code };
      });

      // A group may meet multiple times in the week, so several sessions are valid;
      // mixing group numbers for the same component is not.
      assertOneGroupPerType(assignedSlotIds, selectedSlots, offering);

      await assertNoSlotOverlaps({
        schedule,
        candidates: selectedSlots.map((slot) => ({ offeringId: offering._id, slot })),
        session
      });

      let refreshedOffering = offering;
      for (const slot of selectedSlots) {
        refreshedOffering = await reserveOfferingSlot({
          offeringId: offering._id,
          termId: schedule.term,
          slot,
          session
        });
      }

      scheduledCourse.slots.push(...selectedSlots.map((slot) => slot._id));
      scheduledCourse.reservedSlots ??= [];
      scheduledCourse.reservedSlots.push(...selectedSlots.map((slot) => slot._id));
      await schedule.save({ session });

      const refreshedSchedule = await StudentSchedule.findById(schedule._id).session(session).populate([
        { path: 'term', select: 'academicYear season' },
        { path: 'courses.course', select: 'code name creditHours courseType' },
        { path: 'courses.offering', select: 'instructors slots' }
      ]);
      const { view, issues } = buildScheduleView(refreshedSchedule, student);
      result = {
        message: 'Course slots assigned successfully.',
        schedule: { ...view, isComplete: issues.length === 0, issues },
        slots: selectedSlots.map((slot) => slotDetails(refreshedOffering.slots.id(slot._id), new Set(normalizedIds)))
      };
    });
    return result;
  } finally {
    await session.endSession();
  }
}
