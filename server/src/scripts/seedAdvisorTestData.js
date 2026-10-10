// Creates test advisors, a coordinator, advising students, an open advising term, test
// schedules and sample scheduling preferences for trying out Req 50-53, 57 and 58 locally.
// Safe to run more than once: users are matched by email and updated.
// Every test email starts with "test." so it never collides with real or teammates' accounts.
// Run from the server folder: npm run seed:advisor
// Remove everything it created with: npm run seed:advisor:remove
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { applyMongoDnsServers } from '../config/db.js';
import Role from '../data/enums/role.enum.js';
import AcademicTerm from '../models/AcademicTerm.js';
import SchedulingPreference from '../models/SchedulingPreference.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import {
  advisors,
  coordinator,
  samplePreferences,
  studentEmail,
  students,
  TEST_PASSWORD
} from './advisorTestData.js';

// Reuse a term whose advising deadline has not passed, otherwise create a test one.
async function getOpenTerm() {
  const openTerm = await AcademicTerm.findOne({ advisingDeadline: { $gte: new Date() } }).sort({ advisingDeadline: 1 });
  if (openTerm) {
    return openTerm;
  }

  const nextYear = new Date().getFullYear() + 1;
  return AcademicTerm.findOneAndUpdate(
    { academicYear: `${nextYear - 1}/${nextYear}`, season: 'spring' },
    {
      $setOnInsert: {
        startDate: new Date(`${nextYear}-02-01`),
        endDate: new Date(`${nextYear}-06-30`),
        teachingStartDate: new Date(`${nextYear}-02-08`),
        teachingEndDate: new Date(`${nextYear}-05-28`),
        wholeScheduleSwapDeadline: new Date(`${nextYear}-02-20`)
      },
      $set: { advisingDeadline: new Date(`${nextYear}-01-25`) }
    },
    { upsert: true, returnDocument: 'after' }
  );
}

// Never overwrite an account that is not one of these test users.
async function upsertUser(data) {
  const existing = await User.findOne({ email: data.email });
  const isSomeoneElse = existing
    && (existing.role !== data.role || (data.student && existing.student?.studentId !== data.student.studentId));

  if (isSomeoneElse) {
    throw new Error(`${data.email} already belongs to another account, so it was not changed.`);
  }

  const user = existing || new User();
  user.set(data);
  return user.save();
}

async function seed() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is missing from server/.env');
  }

  applyMongoDnsServers();
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME || 'nova' });
  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 10);

  const advisorDocs = [];
  for (const advisor of advisors) {
    advisorDocs.push(await upsertUser({
      ...advisor,
      passwordHash,
      role: Role.ADVISOR,
      isActive: true,
      isInAdvisingSystem: true
    }));
  }

  await upsertUser({ ...coordinator, passwordHash, role: Role.COORDINATOR, isActive: true });

  const term = await getOpenTerm();

  for (const [studentId, fullName, major, currentSemester, academicStanding, advisingReason, scheduleStatus, pendingRequestType, advisorIndex] of students) {
    const email = studentEmail(fullName);
    const studentDoc = await upsertUser({
      fullName,
      email,
      passwordHash,
      role: Role.ADVISING_STUDENT,
      isActive: true,
      isInAdvisingSystem: true,
      student: {
        studentId,
        major,
        currentSemester,
        academicStanding,
        advisingReason,
        gpa: Number((1.5 + Math.random() * 2).toFixed(2)),
        completedHours: (currentSemester - 1) * 30,
        assignedAdvisor: advisorIndex === null ? undefined : advisorDocs[advisorIndex]._id,
        // Calculated from the schedule instead, so clear anything stored by older versions.
        scheduleStatus: undefined,
        blockingStep: undefined,
        pendingRequestType: pendingRequestType || undefined
      }
    });

    if (scheduleStatus) {
      await StudentSchedule.findOneAndUpdate(
        { student: studentDoc._id, term: term._id },
        { $set: { status: scheduleStatus } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
    } else {
      await StudentSchedule.deleteOne({ student: studentDoc._id, term: term._id });
    }

    if (samplePreferences[studentId]) {
      await SchedulingPreference.findOneAndUpdate(
        { student: studentDoc._id, term: term._id },
        { $set: samplePreferences[studentId] },
        { upsert: true, returnDocument: 'after' }
      );
    }
  }

  console.log(`Seeded ${advisors.length} advisors, 1 coordinator and ${students.length} advising students.`);
  console.log(`Advising term: ${term.season} ${term.academicYear} (deadline ${term.advisingDeadline.toDateString()})`);
  console.log(`Password for every test user: ${TEST_PASSWORD}`);
  console.log(`  Advisor:          ${advisors[0].email}`);
  console.log(`  Coordinator:      ${coordinator.email}`);
  console.log('  Advising student: test.ali.hassan@student.guc.edu.eg (ID 98-1001)');
}

seed()
  .catch(error => {
    console.error('Seeding failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
