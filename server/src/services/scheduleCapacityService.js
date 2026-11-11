import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import StudentSchedule from '../models/StudentSchedule.js';

const capacityError = (message) => Object.assign(new Error(message), { status: 409 });
const countedScheduleStatuses = ['draft', 'ready_for_student_review', 'processed'];

// The slot predicate and increment happen in one MongoDB write. The caller runs
// this inside a transaction so multi-slot reservations roll back together.
export async function reserveOfferingSlot({ offeringId, termId, slot, session }) {
  const updated = await CourseOffering.findOneAndUpdate(
    {
      _id: offeringId,
      term: termId,
      isPublished: true,
      slots: {
        $elemMatch: {
          _id: slot._id,
          assignedStudentCount: { $gte: 0, $lt: slot.maximumCapacity }
        }
      }
    },
    { $inc: { 'slots.$.assignedStudentCount': 1 } },
    { returnDocument: 'after', session }
  );

  if (!updated) {
    throw capacityError(`No seats remain in the ${slot.type} slot of group ${slot.groupNumber}, or the offering changed.`);
  }
  return updated;
}

// A reservation is released only when its ID was recorded on the schedule.
// This prevents legacy, unreserved drafts from decrementing other students' seats.
export async function releaseReservedSlots({ offeringId, slotIds, session }) {
  const uniqueIds = [...new Set((slotIds ?? []).map(String))];
  if (uniqueIds.length !== (slotIds ?? []).length) {
    throw capacityError('Duplicate capacity reservations were found. No changes were saved.');
  }

  for (const slotId of uniqueIds) {
    const updated = await CourseOffering.findOneAndUpdate(
      {
        _id: offeringId,
        slots: {
          $elemMatch: {
            _id: new mongoose.Types.ObjectId(slotId),
            assignedStudentCount: { $gt: 0 }
          }
        }
      },
      { $inc: { 'slots.$.assignedStudentCount': -1 } },
      { returnDocument: 'after', session }
    );

    if (!updated) {
      throw capacityError('A reserved seat could not be released. No changes were saved.');
    }
  }
}

async function buildReconciliationPlan({ session, offeringIds }) {
  const scopedIds = offeringIds?.map((id) => new mongoose.Types.ObjectId(id));
  const offeringFilter = scopedIds ? { _id: { $in: scopedIds } } : {};
  const offerings = await CourseOffering.find(offeringFilter).session(session);
  if (scopedIds && offerings.length !== new Set(scopedIds.map(String)).size) {
    throw capacityError('Capacity reconciliation was stopped because a requested offering does not exist.');
  }
  const offeringMap = new Map(offerings.map((offering) => [String(offering._id), offering]));
  const scheduleFilter = { status: { $in: countedScheduleStatuses } };
  if (scopedIds) scheduleFilter['courses.offering'] = { $in: scopedIds };
  const schedules = await StudentSchedule.find(scheduleFilter).session(session);
  const duplicateStudentTerms = await StudentSchedule.aggregate([
    { $group: { _id: { student: '$student', term: '$term' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 1 }
  ]).session(session);
  if (duplicateStudentTerms.length) {
    throw capacityError('Capacity reconciliation was stopped because a student has multiple schedules for one term.');
  }

  const expectedBySlot = new Map();
  const markerUpdates = [];
  const invalidAssignments = [];
  for (const schedule of schedules) {
    const seen = new Set();
    let scheduleMarkersChanged = false;
    for (const course of schedule.courses) {
      const offeringId = String(course.offering);
      if (scopedIds && !offeringMap.has(offeringId)) continue;
      const offering = offeringMap.get(offeringId);
      if (!offering || String(offering.term) !== String(schedule.term)) {
        invalidAssignments.push(`${schedule._id}:${offeringId}:offering-or-term`);
        continue;
      }
      const slotIds = course.slots.map(String);
      if (new Set(slotIds).size !== slotIds.length) {
        invalidAssignments.push(`${schedule._id}:${offeringId}:duplicate-slot`);
        continue;
      }
      for (const slotId of slotIds) {
        const slot = offering.slots.id(slotId);
        const assignmentKey = `${offeringId}:${slotId}`;
        if (!slot || seen.has(assignmentKey)) {
          invalidAssignments.push(`${schedule._id}:${assignmentKey}:invalid-or-duplicate`);
          continue;
        }
        seen.add(assignmentKey);
        expectedBySlot.set(assignmentKey, (expectedBySlot.get(assignmentKey) ?? 0) + 1);
      }

      const reserved = (course.reservedSlots ?? []).map(String);
      if (reserved.length !== slotIds.length || reserved.some((id) => !slotIds.includes(id))) {
        course.reservedSlots = course.slots.map((id) => new mongoose.Types.ObjectId(id));
        scheduleMarkersChanged = true;
      }
    }
    if (scheduleMarkersChanged) markerUpdates.push(schedule);
  }
  if (invalidAssignments.length) {
    throw capacityError(`Capacity reconciliation was stopped by invalid schedule assignments: ${invalidAssignments.slice(0, 5).join(', ')}.`);
  }

  const counterUpdates = [];
  for (const offering of offerings) {
    for (const slot of offering.slots) {
      const key = `${offering._id}:${slot._id}`;
      const expected = expectedBySlot.get(key) ?? 0;
      if (expected > slot.maximumCapacity) {
        throw capacityError(`Capacity reconciliation was stopped: slot ${slot._id} has ${expected} assigned schedules but maximum capacity is ${slot.maximumCapacity}.`);
      }
      if (slot.assignedStudentCount !== expected) {
        counterUpdates.push({ offeringId: offering._id, slotId: slot._id, previous: slot.assignedStudentCount, assigned: expected });
      }
    }
  }
  return { offerings, markerUpdates, counterUpdates, checkedSchedules: schedules.length, checkedSlots: offerings.reduce((sum, offering) => sum + offering.slots.length, 0) };
}

// Rebuild counts from schedule assignments, including legacy Draft and review-ready
// entries. Applying the same plan repeatedly is safe because it sets exact totals.
export async function reconcileScheduleCapacity({ offeringIds, dryRun = false } = {}) {
  if (offeringIds && !offeringIds.every(mongoose.isValidObjectId)) {
    throw capacityError('Capacity reconciliation received an invalid offering ID.');
  }
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const plan = await buildReconciliationPlan({ session, offeringIds });
      if (!dryRun) {
        for (const update of plan.counterUpdates) {
          const result = await CourseOffering.updateOne(
            { _id: update.offeringId, 'slots._id': update.slotId },
            { $set: { 'slots.$.assignedStudentCount': update.assigned } },
            { session }
          );
          if (result.modifiedCount !== 1) {
            throw capacityError(`Capacity reconciliation could not update slot ${update.slotId}.`);
          }
        }
        for (const schedule of plan.markerUpdates) await schedule.save({ session });
      }
      result = {
        dryRun,
        checkedSchedules: plan.checkedSchedules,
        checkedSlots: plan.checkedSlots,
        counterUpdates: plan.counterUpdates,
        markerSchedulesUpdated: plan.markerUpdates.length
      };
    });
    return result;
  } finally {
    await session.endSession();
  }
}
