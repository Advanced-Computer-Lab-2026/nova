import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import AcademicRecord from '../models/AcademicRecord.js';
import StudentSchedule from '../models/StudentSchedule.js';
import SchedulingPreference from '../models/SchedulingPreference.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import { applyMongoDnsServers } from '../config/db.js';

// Additive fixtures: reruns leave existing accounts, schedules and requests unchanged.
async function seed() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
  applyMongoDnsServers();
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME || 'nova', serverSelectionTimeoutMS: 10000 });
  const advisor = await User.findOne({ email: 'advisor2.nova@guc.edu.eg', role: 'advisor' });
  if (!advisor) throw new Error('Run the main seed first: advisor2.nova@guc.edu.eg is required.');
  const terms = await AcademicTerm.find({ season: 'winter' }).sort({ startDate: -1 });
  const courses = await Course.find({ code: { $in: ['CSEN301', 'ELCT301', 'MATH301'] } });
  if (courses.length !== 3) throw new Error('Main-seed courses CSEN301, ELCT301 and MATH301 are required.');
  let term;
  for (const candidate of terms) {
    const count = await CourseOffering.countDocuments({ term: candidate._id, course: { $in: courses.map(c => c._id) }, isPublished: true });
    if (count === 3) { term = candidate; break; }
  }
  if (!term) throw new Error('No Winter term has all three test courses published.');
  console.log(`Using Winter ${term.academicYear}, which has the required published offerings.`);
  const passwordHash = await bcrypt.hash('Test1234!', 10);
  const fixtures = [
    ['97-6301', 'Salma Hassan', 5, 2.2, true, 'salma.hassan', true],
    ['97-6302', 'Adam Mahmoud', 8, 3.9, false, 'adam.mahmoud', true],
    ['97-6303', 'Nour Ahmed', 5, 2.4, false, 'nour.ahmed', true],
    ['97-6304', 'Omar Mostafa', 5, 2.5, true, 'omar.mostafa', false]
  ];
  await MandatoryCourseRemoval.createIndexes();
  for (const [studentId, fullName, currentSemester, gpa, preferences, emailName, withDraft] of fixtures) {
    const email = `${emailName}.nova@student.guc.edu.eg`;
    let student = await User.findOne({ 'student.studentId': studentId });
    if (student && ![email, `test.req63.${studentId}@student.guc.edu.eg`].includes(student.email)) throw new Error(`Student ID ${studentId} is already in use.`);
    if (!student) student = await User.create({ fullName, email, passwordHash, role: 'advising_student', isActive: true, student: { studentId, major: 'CS', currentSemester, gpa, completedHours: 160, assignedAdvisor: advisor._id, advisingReason: 'failed_courses' } });
    else { student.fullName = fullName; student.email = email; student.student.assignedAdvisor = advisor._id; await student.save(); }
    await AcademicRecord.updateOne({ student: student._id, academicYear: '2025/2026' }, { $setOnInsert: { courses: courses.map((course, index) => ({ course: course._id, creditHours: course.creditHours, status: index === 1 ? 'unattended' : 'failed', season: 'winter', grade: 'F' })) } }, { upsert: true });
    // Complete the prerequisite chain without changing any existing results or schedule edits.
    const allCourses = await Course.find({}).select('prerequisites creditHours').lean();
    const byId = new Map(allCourses.map(c => [String(c._id), c]));
    const prerequisites = new Set();
    function visit(id) {
      for (const prerequisite of byId.get(String(id))?.prerequisites || []) {
        const key = String(prerequisite);
        if (!prerequisites.has(key)) { prerequisites.add(key); visit(key); }
      }
    }
    courses.forEach(c => visit(c._id));
    const record = await AcademicRecord.findOne({ student: student._id, academicYear: '2025/2026' });
    for (const id of prerequisites) if (!record.courses.some(c => String(c.course) === id)) record.courses.push({ course: id, creditHours: byId.get(id)?.creditHours, status: 'completed', grade: 'B', season: 'winter' });
    await record.save();
    if (withDraft) await StudentSchedule.updateOne({ student: student._id, term: term._id }, { $setOnInsert: { status: 'draft', courses: [] } }, { upsert: true });
    if (preferences) await SchedulingPreference.updateOne({ student: student._id, term: term._id }, { $setOnInsert: { preferences: [{ kind: 'day_off', value: 'thursday', priority: 1 }], note: 'Prefer Thursday off.' } }, { upsert: true });
    await SchedulingPreference.updateOne({ student: student._id, term: term._id, note: 'Prefer Thursday off for testing the advising workflow.' }, { $set: { note: 'Prefer Thursday off.' } });
    console.log(`${studentId}: ${fullName} — ${email} — assigned to advisor2`);
  }
  console.log('New student password: Test1234! Existing data was preserved.');
}
seed().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
