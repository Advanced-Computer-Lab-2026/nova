import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import CourseOffering from '../models/CourseOffering.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { handleError, httpError } from '../services/scheduleTemplateService.js';

// delta = +1 takes a seat, -1 gives one back. Runs inside the caller's transaction,
// so if any slot is full the whole assignment (including earlier seats) is rolled back.
async function adjustSeats(entries, delta, session) {
  for (const { offering, slots } of entries) {
    for (const slotId of slots) {
      const filter =
        delta > 0
          ? { _id: offering, isPublished: true, 'slots._id': slotId }
          : { _id: offering, slots: { $elemMatch: { _id: slotId, assignedStudentCount: { $gt: 0 } } } };

      const updated = await CourseOffering.findOneAndUpdate(
        filter,
        { $inc: { 'slots.$.assignedStudentCount': delta } },
        { returnDocument: 'after', session }
      );

      if (!updated) {
        if (delta > 0) throw httpError(409, 'A course in this group is no longer published, or a slot was removed.');
        continue; // old slot no longer exists: nothing to give back
      }

      const slot = updated.slots.id(slotId);
      if (delta > 0 && slot.assignedStudentCount > slot.maximumCapacity) {
        throw httpError(409, `No seats left in the ${slot.type} slot of group ${slot.groupNumber}.`);
      }
    }
  }
}

// Req 30: assign or reassign a normal student to a standard group (template)
export async function assignStudentToTemplate(req, res, next) {
  const session = await mongoose.startSession();
  try {
    const { templateId } = req.body ?? {};
    if (!templateId) return res.status(400).json({ message: 'templateId is required.' });

    const student = await User.findOne({
      'student.studentId': req.params.studentId,
      role: Role.NORMAL_STUDENT,
      isActive: true
    });
    if (!student) return res.status(404).json({ message: 'No active normal student with that student ID.' });

    const template = await ScheduleTemplate.findById(templateId);
    if (!template) return res.status(404).json({ message: 'Schedule template not found.' });

    let schedule;
    await session.withTransaction(async () => {
      const existing = await StudentSchedule.findOne({ student: student._id, term: template.term }).session(session);
      if (existing && String(existing.sourceTemplate) === String(template._id)) {
        throw httpError(409, 'Student is already in this group.');
      }
      if (existing) await adjustSeats(existing.courses, -1, session);

      await adjustSeats(
        template.courses.map((c) => ({ offering: c.offering, slots: c.selectedSlots })),
        1,
        session
      );

      const offerings = await CourseOffering.find({ _id: { $in: template.courses.map((c) => c.offering) } })
        .select('course')
        .session(session);

      schedule = await StudentSchedule.findOneAndUpdate(
        { student: student._id, term: template.term },
        {
          sourceTemplate: template._id,
          groupNumber: template.groupNumber,
          status: 'processed',
          processedAt: new Date(),
          courses: template.courses.map((c) => ({
            course: offerings.find((o) => o.id === String(c.offering)).course,
            offering: c.offering,
            slots: c.selectedSlots
          }))
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, session }
      );

      await User.updateOne(
        { _id: student._id },
        { 'student.standardScheduleTemplate': template._id },
        { session }
      );
    });

    return res.status(200).json({ message: 'Student assigned to the group.', schedule });
  } catch (error) {
    return handleError(error, res, next);
  } finally {
    await session.endSession();
  }
}
