import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { buildScheduleView } from './scheduleViewService.js';
import { releaseReservedSlots, reserveOfferingSlot } from './scheduleCapacityService.js';
import { loadAssignableCourse } from './scheduleSlotAssignmentService.js';
import { assertNoSlotOverlaps } from './scheduleSlotValidationService.js';

const fail = (status, message) => Object.assign(new Error(message), { status });

function validateReservationMarkers(schedule) {
  for (const entry of schedule.courses) {
    const assigned = entry.slots.map(String);
    const reserved = (entry.reservedSlots ?? []).map(String);
    if (new Set(assigned).size !== assigned.length
      || new Set(reserved).size !== reserved.length
      || assigned.length !== reserved.length
      || assigned.some((id) => !reserved.includes(id))) {
      throw fail(409, 'This schedule’s capacity records need reconciliation before slots can be changed.');
    }
  }
}

function describeSlot(slot, offering) {
  return {
    slotId: String(slot._id),
    type: slot.type,
    groupNumber: slot.groupNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room,
    maximumCapacity: slot.maximumCapacity,
    assignedStudentCount: slot.assignedStudentCount,
    remainingCapacity: slot.maximumCapacity - slot.assignedStudentCount,
    courseCode: offering.course?.code
  };
}

export async function changeAssignedCourseSlot({ studentId, scheduleId, courseId, slotId, replacementSlotId }) {
  if (![scheduleId, courseId, slotId, replacementSlotId].every(mongoose.isValidObjectId)) {
    throw fail(400, 'Invalid schedule, course or slot ID.');
  }
  if (String(slotId) === String(replacementSlotId)) {
    throw fail(409, 'Choose a different slot to change this assignment.');
  }

  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const { student, schedule, scheduledCourse, offering } = await loadAssignableCourse({
        studentId, scheduleId, courseId, session
      });
      validateReservationMarkers(schedule);

      const currentMatches = scheduledCourse.slots
        .map((id, index) => ({ id: String(id), index }))
        .filter((item) => item.id === String(slotId));
      if (currentMatches.length !== 1) {
        throw fail(409, 'The selected slot is no longer assigned to this course. Refresh the schedule and try again.');
      }
      const oldSlot = offering.slots.id(slotId);
      const replacementSlot = offering.slots.id(replacementSlotId);
      if (!oldSlot) throw fail(409, 'The assigned slot no longer exists in its offering.');
      if (!replacementSlot) throw fail(400, 'The replacement slot must belong to the same published course offering.');
      if (replacementSlot.type !== oldSlot.type) {
        throw fail(400, `Choose a replacement ${oldSlot.type} slot.`);
      }

      const existingAssignment = schedule.courses.some((entry) =>
        entry.slots.some((id) => String(id) === String(replacementSlotId))
      );
      if (existingAssignment) throw fail(409, 'The replacement slot is already assigned to this schedule.');

      await assertNoSlotOverlaps({
        schedule,
        candidates: [{ offeringId: offering._id, slot: replacementSlot }],
        excludedSlots: [{ offeringId: offering._id, slotId }],
        session
      });

      await reserveOfferingSlot({ offeringId: offering._id, termId: schedule.term, slot: replacementSlot, session });
      await releaseReservedSlots({ offeringId: offering._id, slotIds: [slotId], session });

      scheduledCourse.slots[currentMatches[0].index] = replacementSlot._id;
      const markerIndex = scheduledCourse.reservedSlots.findIndex((id) => String(id) === String(slotId));
      if (markerIndex < 0) throw fail(409, 'The original slot has no recorded capacity reservation. Reconcile schedule capacity and try again.');
      scheduledCourse.reservedSlots[markerIndex] = replacementSlot._id;
      await schedule.save({ session });

      const updatedOffering = await CourseOffering.findById(offering._id).populate('course', 'code').session(session);
      const updatedSchedule = await StudentSchedule.findById(schedule._id).session(session).populate([
        { path: 'term', select: 'academicYear season' },
        { path: 'courses.course', select: 'code name creditHours courseType' },
        { path: 'courses.offering', select: 'instructors slots' }
      ]);
      const { view, issues } = buildScheduleView(updatedSchedule, student);
      result = {
        message: 'Assigned slot changed successfully.',
        schedule: { ...view, isComplete: issues.length === 0, issues },
        changed: {
          from: describeSlot(updatedOffering.slots.id(slotId), updatedOffering),
          to: describeSlot(updatedOffering.slots.id(replacementSlotId), updatedOffering)
        }
      };
    });
    return result;
  } finally {
    await session.endSession();
  }
}
