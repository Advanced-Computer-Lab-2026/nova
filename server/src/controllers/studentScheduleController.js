import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import CourseOffering from '../models/CourseOffering.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { handleError, httpError, majorKey } from '../services/scheduleTemplateService.js';
import { notifyStudentEvent } from '../services/notificationService.js';

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const STUDENT_LIST_LIMIT = 100;

// Normal students a coordinator can assign, with the group they are in for a term (req 30).
// Optional query: term, search (student ID, name or email), major, semester.
export async function listAssignableStudents(req, res, next) {
  try {
    const { term } = req.query;
    if (term && !mongoose.isValidObjectId(term)) throw httpError(400, 'Invalid term.');

    const filter = { role: Role.NORMAL_STUDENT, isActive: true };
    const search = String(req.query.search ?? '').trim().slice(0, 100);
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ fullName: pattern }, { email: pattern }, { 'student.studentId': pattern }];
    }
    if (req.query.major) filter['student.major'] = String(req.query.major).trim();
    if (req.query.semester) filter['student.currentSemester'] = Number(req.query.semester);

    // At most 100 rows; `total` tells the page how many matched, so it can say the list was cut.
    const [students, total] = await Promise.all([
      User.find(filter).sort({ 'student.studentId': 1 }).limit(STUDENT_LIST_LIMIT).lean(),
      User.countDocuments(filter)
    ]);
    const schedules = term
      ? await StudentSchedule.find({ term, student: { $in: students.map((s) => s._id) } }).lean()
      : [];
    const scheduleByStudent = new Map(schedules.map((s) => [String(s.student), s]));

    return res.status(200).json({
      total,
      limit: STUDENT_LIST_LIMIT,
      students: students.map((student) => {
        const schedule = scheduleByStudent.get(String(student._id));
        return {
          id: String(student._id),
          studentId: student.student?.studentId ?? null,
          fullName: student.fullName,
          email: student.email,
          major: student.student?.major ?? null,
          currentSemester: student.student?.currentSemester ?? null,
          currentTemplateId: schedule?.sourceTemplate ? String(schedule.sourceTemplate) : null,
          currentGroupNumber: schedule?.groupNumber ?? null
        };
      })
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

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
    if (!mongoose.isValidObjectId(templateId)) return res.status(400).json({ message: 'Invalid templateId.' });

    const student = await User.findOne({
      'student.studentId': req.params.studentId,
      role: Role.NORMAL_STUDENT,
      isActive: true
    });
    if (!student) return res.status(404).json({ message: 'No active normal student with that student ID.' });

    const template = await ScheduleTemplate.findById(templateId);
    if (!template) return res.status(404).json({ message: 'Schedule template not found.' });

    const studentMajor = student.student?.major;
    if (
      // Same major comparison as the template pages: "CS" and "CSEN" are one major, "DMET" is another.
      majorKey(studentMajor ?? '') !== majorKey(template.major) ||
      student.student?.currentSemester !== template.semester
    ) {
      return res.status(400).json({
        message: `This group is for ${template.major} semester ${template.semester}, but the student is in ${studentMajor ?? 'no major'} semester ${student.student?.currentSemester ?? '?'}.`
      });
    }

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

    try {
      await notifyStudentEvent({ studentId: student._id, event: 'schedule_processed', relatedEntity: { model: 'StudentSchedule', id: schedule._id } });
    } catch (notificationError) {
      console.error('Schedule assignment notification failed:', notificationError.message);
    }

    return res.status(200).json({
      message: `${student.fullName} is now in group ${schedule.groupNumber}.`,
      schedule: { id: schedule.id, groupNumber: schedule.groupNumber, status: schedule.status, term: String(schedule.term) }
    });
  } catch (error) {
    return handleError(error, res, next);
  } finally {
    await session.endSession();
  }
}
