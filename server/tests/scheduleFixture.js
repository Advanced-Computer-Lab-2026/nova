import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { AcademicRecord, AcademicTerm, Course, CourseOffering, MandatoryCourseRemoval, Notification,
  ScheduleTemplate, StudentSchedule, User } from '../src/models/index.js';

// Each suite owns its student, courses and seats. Shared seed accounts supply staff logins only.
export async function createScheduleFixture(role, password) {
  const term = await AcademicTerm.findOne({ season: 'winter' }).sort({ endDate: -1 });
  if (!term) throw new Error('Seed a winter academic term before running the integration tests.');
  const normal = role === 'normal_student';
  const semester = normal ? 3 : 5;
  const advisor = await User.findOne({ email: 'advisor2.nova@guc.edu.eg' }).orFail();
  const studentId = '99-' + randomInt(10000, 100000);
  const student = new User({ fullName: 'Schedule integration test', email: `schedule.${new mongoose.Types.ObjectId()}@student.guc.edu.eg`,
    role, passwordHash: await bcrypt.hash(password, 10), student: { studentId, major: 'CS', currentSemester: semester,
      gpa: 2, assignedAdvisor: normal ? undefined : advisor._id } });
  const courses = [], offerings = [];
  let template;
  await mongoose.connection.transaction(async session => {
    courses.length = 0;
    offerings.length = 0;
    await student.save({ session });
    for (const day of ['sunday', 'monday']) {
      const course = new Course({ code: 'TEST' + new mongoose.Types.ObjectId(), name: 'Schedule test ' + day,
        courseType: 'core', creditHours: 3, recommendedSemester: semester, offeringSeasons: ['winter'], facultyOrMajor: ['CSEN'] });
      await course.save({ session });
      courses.push(course);
      const offering = new CourseOffering({ course: course._id, term: term._id, isPublished: true,
        eligibleGroups: [{ major: 'CSEN', semester }], slots: [{ type: 'lecture', groupNumber: '1', day,
          startTime: '10:00', endTime: '11:00', room: 'Test lab', maximumCapacity: 20,
          assignedStudentCount: normal || day === 'sunday' ? 1 : 0 }] });
      await offering.save({ session });
      offerings.push(offering);
    }
    const entries = offerings.map(o => ({ course: o.course, offering: o._id, slots: [o.slots[0]._id], reservedSlots: [o.slots[0]._id] }));
    if (normal) {
      template = new ScheduleTemplate({ term: term._id, major: 'CS', semester, groupNumber: 'Original' + student._id,
        courses: entries.map(e => ({ offering: e.offering, selectedSlots: e.slots })) });
      await template.save({ session });
      student.student.standardScheduleTemplate = template._id;
      await student.save({ session });
    }
    await StudentSchedule.insertMany([{ student: student._id, term: term._id, status: normal ? 'processed' : 'draft',
      courses: normal ? entries : entries.slice(0, 1), sourceTemplate: template?._id, groupNumber: template?.groupNumber }], { session });
  });
  return { student, studentId, term, courses, offerings, template, async cleanup() {
    const requests = await MandatoryCourseRemoval.distinct('_id', { student: student._id });
    const schedules = await StudentSchedule.distinct('_id', { student: student._id });
    await Notification.deleteMany({ $or: [{ recipient: student._id }, { 'relatedEntity.id': { $in: [...requests, ...schedules] } }] });
    await MandatoryCourseRemoval.deleteMany({ student: student._id });
    await AcademicRecord.deleteMany({ student: student._id });
    await StudentSchedule.deleteMany({ student: student._id });
    await ScheduleTemplate.deleteMany({ 'courses.offering': { $in: offerings.map(o => o._id) } });
    await CourseOffering.deleteMany({ _id: { $in: offerings.map(o => o._id) } });
    await Course.deleteMany({ _id: { $in: courses.map(c => c._id) } });
    await User.deleteOne({ _id: student._id });
  } };
}
