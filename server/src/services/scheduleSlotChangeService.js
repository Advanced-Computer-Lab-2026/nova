import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { buildScheduleView } from './scheduleViewService.js';
import { releaseReservedSlots, reserveOfferingSlot } from './scheduleCapacityService.js';
import { assertOneGroupPerType, loadAssignableCourse } from './scheduleSlotAssignmentService.js';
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

      const currentIndex = scheduledCourse.slots.findIndex((id) => String(id) === String(slotId));
      if (currentIndex < 0 || scheduledCourse.slots.filter((id) => String(id) === String(slotId)).length !== 1) {
        throw fail(409, 'The selected slot is no longer assigned to this course. Refresh the schedule and try again.');
      }
      const oldSlot = offering.slots.id(slotId);
      const selectedReplacement = offering.slots.id(replacementSlotId);
      if (!oldSlot) throw fail(409, 'The assigned slot no longer exists in its offering.');
      if (!selectedReplacement) throw fail(400, 'The replacement slot must belong to the same published course offering.');
      if (selectedReplacement.type !== oldSlot.type) {
        throw fail(400, `Choose a replacement ${oldSlot.type} slot.`);
      }
      const replacedSlots = scheduledCourse.slots
        .map((id) => offering.slots.id(id))
        .filter((candidate) => candidate?.type === oldSlot.type);
      const replacementSlots = offering.slots.filter((candidate) =>
        candidate.type === oldSlot.type
        && String(candidate.groupNumber).trim().toLocaleLowerCase() === String(selectedReplacement.groupNumber).trim().toLocaleLowerCase()
      );
      if (!replacementSlots.length) throw fail(409, 'The replacement group has no sessions in this offering.');
      if (replacedSlots.some((candidate) => String(candidate.groupNumber).trim().toLocaleLowerCase() === String(selectedReplacement.groupNumber).trim().toLocaleLowerCase())) {
        throw fail(409, 'Choose a different group from the one already assigned.');
      }
      if (replacementSlots.some((candidate) => schedule.courses.some((entry) =>
        entry.slots.some((id) => String(id) === String(candidate._id))
      ))) throw fail(409, 'One or more sessions in the replacement group are already assigned to this schedule.');
      assertOneGroupPerType(
        scheduledCourse.slots.map(String).filter(id => !replacedSlots.some((candidate) => String(candidate._id) === id)),
        replacementSlots,
        offering
      );

      await assertNoSlotOverlaps({
        schedule,
        candidates: replacementSlots.map((candidate) => ({ offeringId: offering._id, slot: candidate })),
        excludedSlots: replacedSlots.map((candidate) => ({ offeringId: offering._id, slotId: candidate._id })),
        session
      });

      let updatedOffering = offering;
      for (const replacementSlot of replacementSlots) {
        updatedOffering = await reserveOfferingSlot({ offeringId: offering._id, termId: schedule.term, slot: replacementSlot, session });
      }
      await releaseReservedSlots({ offeringId: offering._id, slotIds: replacedSlots.map((candidate) => candidate._id), session });

      const replacedIds = new Set(replacedSlots.map((candidate) => String(candidate._id)));
      scheduledCourse.slots = scheduledCourse.slots.filter((id) => !replacedIds.has(String(id)));
      scheduledCourse.slots.push(...replacementSlots.map((candidate) => candidate._id));
      scheduledCourse.reservedSlots = (scheduledCourse.reservedSlots ?? []).filter((id) => !replacedIds.has(String(id)));
      scheduledCourse.reservedSlots.push(...replacementSlots.map((candidate) => candidate._id));
      await schedule.save({ session });

      updatedOffering = await CourseOffering.findById(offering._id).populate('course', 'code').session(session);
      const updatedSchedule = await StudentSchedule.findById(schedule._id).session(session).populate([
        { path: 'term', select: 'academicYear season' },
        { path: 'courses.course', select: 'code name creditHours courseType' },
        { path: 'courses.offering', select: 'instructors slots' }
      ]);
      const { view, issues } = buildScheduleView(updatedSchedule, student);
      result = {
        message: `Assigned ${oldSlot.type} group changed successfully.`,
        schedule: { ...view, isComplete: issues.length === 0, issues },
        changed: {
          from: describeSlot(updatedOffering.slots.id(slotId), updatedOffering),
          to: describeSlot(updatedOffering.slots.id(replacementSlotId), updatedOffering),
          fromSlots: replacedSlots.map((candidate) => describeSlot(updatedOffering.slots.id(candidate._id), updatedOffering)),
          toSlots: replacementSlots.map((candidate) => describeSlot(updatedOffering.slots.id(candidate._id), updatedOffering))
        }
      };
    });
    return result;
  } finally {
    await session.endSession();
  }
}
