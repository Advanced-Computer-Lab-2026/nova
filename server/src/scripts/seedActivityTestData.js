// Adds sample schedule activity history so the Schedule History page (Req 123-126) has entries to
// filter, search and export. It only adds history entries; schedules and users are not changed.
// Safe to run more than once: each entry has a fixed ID and is replaced, never duplicated.
// Run from the server folder: npm run seed:activity
// Remove everything it added with: npm run seed:activity:remove
import 'dotenv/config';
import mongoose from 'mongoose';
import { applyMongoDnsServers } from '../config/db.js';
import Role from '../data/enums/role.enum.js';
import ScheduleActivity from '../models/ScheduleActivity.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { activityTestId, sampleActivities } from './activityTestData.js';

async function seed() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing from server/.env');
  applyMongoDnsServers();
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME || 'nova' });

  const students = await User.find({ role: Role.ADVISING_STUDENT, 'student.studentId': { $exists: true } }).sort({ 'student.studentId': 1 }).lean();
  const coordinator = await User.findOne({ role: Role.COORDINATOR }).lean();
  const advisors = await User.find({ role: Role.ADVISOR }).sort({ fullName: 1 }).lean();
  if (!students.length || !coordinator || !advisors.length) {
    throw new Error('Run the main seed first: the database needs advising students, a coordinator and advisors.');
  }

  const versions = new Map();
  const operations = [];
  for (const [index, sample] of sampleActivities.entries()) {
    const student = students[sample.studentIndex % students.length];
    const staff = sample.staff === 'coordinator' ? coordinator : advisors[sample.staff % advisors.length];
    const schedule = await StudentSchedule.findOne({ student: student._id }).sort({ updatedAt: -1 }).select('_id').lean();
    // Each processing of the same student's schedule is a new version; reopening keeps the version.
    const key = String(student._id);
    const version = (versions.get(key) || 0) + (sample.action === 'processed' ? 1 : 0);
    versions.set(key, Math.max(version, 1));
    const _id = new mongoose.Types.ObjectId(activityTestId(index + 1));
    operations.push({
      replaceOne: {
        filter: { _id },
        upsert: true,
        replacement: {
          _id,
          student: student._id,
          studentId: student.student.studentId,
          schedule: schedule?._id ?? new mongoose.Types.ObjectId(activityTestId(900 + index)),
          action: sample.action,
          scheduleVersion: Math.max(version, 1),
          staffFullName: staff.fullName,
          staffEmail: staff.email,
          staffRole: staff.role,
          occurredAt: new Date(sample.at),
          ...(sample.reason ? { reopeningReason: sample.reason } : {})
        }
      }
    });
  }

  await ScheduleActivity.bulkWrite(operations);
  console.log(`Added ${operations.length} sample schedule activity entries. Open Schedule History as a Coordinator or Administrator to see them.`);
  console.log('Remove them with: npm run seed:activity:remove');
}

seed()
  .catch((error) => { console.error('Seeding schedule activity failed:', error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
