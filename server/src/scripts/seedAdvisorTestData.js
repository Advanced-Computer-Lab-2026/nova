// Creates test advisors and advising students for trying out Req 50-53 locally.
// Safe to run more than once: users are matched by email and updated.
// Run from the server folder: npm run seed:advisor
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import User from '../models/User.js';

const TEST_PASSWORD = 'Test1234!';

const advisors = [
  { fullName: 'Dr. Mona Adel', email: 'mona.adel@guc.edu.eg' },
  { fullName: 'Dr. Omar Fathy', email: 'omar.fathy@guc.edu.eg' }
];

// [studentId, fullName, major, semester, standing, advisingReason, scheduleStatus, blockingStep, pendingRequestType, advisor index or null]
const students = [
  ['61-1001', 'Ali Hassan', 'CS', 5, 'Probation', 'probation', 'draft', 'advisor_review', 'extra_hours', 0],
  ['61-1002', 'Sara Mahmoud', 'CS', 7, 'Good Academic Standing', 'failed_courses', 'ready_for_student_review', 'student_review', null, 0],
  ['61-1003', 'Youssef Ibrahim', 'DMET', 5, 'Probation', 'probation', 'draft', 'advisor_review', null, 0],
  ['61-1004', 'Nour Samy', 'DMET', 3, 'Good Academic Standing', 'transfer', 'processed', null, null, 1],
  ['61-1005', 'Karim Tarek', 'CS', 8, 'Good Academic Standing', 'bachelor_project', 'draft', 'payment', 'course_removal', 1],
  ['61-1006', 'Laila Hany', 'CS', 6, 'Probation', 'probation', 'draft', 'advisor_review', 'extra_hours', 1],
  ['62-1007', 'Mostafa Ehab', 'DMET', 4, 'Good Academic Standing', 'failed_courses', 'processed', null, null, 0],
  ['62-1008', 'Hana Sherif', 'CS', 4, 'Probation', 'probation', 'ready_for_student_review', 'student_review', null, 1],
  ['62-1009', 'Adham Walid', 'DMET', 2, 'Good Academic Standing', 'transfer', 'draft', 'advisor_assignment', null, null],
  ['62-1010', 'Farida Nabil', 'CS', 6, 'Good Academic Standing', 'failed_courses', 'draft', 'advisor_review', 'exit_exam', null]
];

async function upsertUser(data) {
  const user = (await User.findOne({ email: data.email })) || new User();
  user.set(data);
  return user.save();
}

async function seed() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is missing from server/.env');
  }

  await mongoose.connect(process.env.MONGO_URI);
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

  for (const [studentId, fullName, major, currentSemester, academicStanding, advisingReason, scheduleStatus, blockingStep, pendingRequestType, advisorIndex] of students) {
    const email = `${fullName.toLowerCase().replace(' ', '.')}@student.guc.edu.eg`;
    await upsertUser({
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
        scheduleStatus,
        blockingStep: blockingStep || undefined,
        pendingRequestType: pendingRequestType || undefined
      }
    });
  }

  console.log(`Seeded ${advisors.length} advisors and ${students.length} advising students.`);
  console.log(`Log in as ${advisors[0].email} with password ${TEST_PASSWORD}`);
}

seed()
  .catch(error => {
    console.error('Seeding failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
