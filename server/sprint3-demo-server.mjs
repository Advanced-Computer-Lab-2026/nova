// Local demo server for testing the Sprint 3 features in the browser.
// In-memory MongoDB (nothing touches the team database), seeded with a running term around today.
// Run from server/:  node sprint3-demo-server.mjs   → API on http://localhost:5001
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

process.env.JWT_SECRET = 'sprint3-local-demo-secret';
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-demo-uploads-'));
const PORT = Number(process.env.DEMO_PORT || 5001);

const mongod = await MongoMemoryServer.create();
process.env.MONGO_URI = mongod.getUri();
await mongoose.connect(process.env.MONGO_URI);

const { default: app } = await import('./src/app.js');
const { default: User } = await import('./src/models/User.js');
const { default: AcademicTerm } = await import('./src/models/AcademicTerm.js');
const { default: Course } = await import('./src/models/Course.js');
const { default: CourseOffering } = await import('./src/models/CourseOffering.js');
const { default: AcademicRecord } = await import('./src/models/AcademicRecord.js');
const { default: StudentSchedule } = await import('./src/models/StudentSchedule.js');
const { default: AdvisingAppointment } = await import('./src/models/AdvisingAppointment.js');
const { addDays, campusToday, weekdayOf } = await import('./src/utils/campusTime.js');
await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));

// ---------- users (password for everyone: Nova@2026) ----------
const passwordHash = await bcrypt.hash('Nova@2026', 10);
const mk = (data) => User.create({ passwordHash, isActive: true, ...data });
const admin = await mk({ fullName: 'Amr Admin', email: 'admin@guc.edu.eg', role: 'administrator' });
const mona = await mk({ fullName: 'Mona Hassan', email: 'mona@guc.edu.eg', role: 'advisor', isInAdvisingSystem: true });
const karim = await mk({ fullName: 'Karim Fathy', email: 'karim@guc.edu.eg', role: 'advisor', isInAdvisingSystem: true });
await mk({ fullName: 'Hala Coordinator', email: 'coordinator@guc.edu.eg', role: 'coordinator', isInAdvisingSystem: true });
const youssef = await mk({ fullName: 'Youssef Omar', email: 'youssef@student.guc.edu.eg', role: 'advising_student', isInAdvisingSystem: true, student: { studentId: '61-1001', major: 'CSEN', currentSemester: 5, academicStanding: 'good', completedHours: 12, assignedAdvisor: mona._id } });
const sara = await mk({ fullName: 'Sara Ali', email: 'sara@student.guc.edu.eg', role: 'advising_student', isInAdvisingSystem: true, profile: { bio: 'CSEN junior. Into databases and good coffee.' }, student: { studentId: '61-1002', major: 'CSEN', currentSemester: 5, academicStanding: 'good', assignedAdvisor: mona._id } });
const nour = await mk({ fullName: 'Nour Adel', email: 'nour@student.guc.edu.eg', role: 'normal_student', student: { studentId: '61-1003', major: 'CSEN', currentSemester: 5 } });
const omar = await mk({ fullName: 'Omar Said', email: 'omar@student.guc.edu.eg', role: 'advising_student', isInAdvisingSystem: true, student: { studentId: '61-1004', major: 'DMET', currentSemester: 3, assignedAdvisor: karim._id } });

// ---------- a term running today, courses, offerings ----------
const today = campusToday();
const term = await AcademicTerm.create({
  academicYear: '2026/2027', season: 'winter',
  startDate: addDays(today, -80), endDate: addDays(today, 60),
  teachingStartDate: addDays(today, -70), teachingEndDate: addDays(today, 45),
  advisingDeadline: addDays(today, -75), wholeScheduleSwapDeadline: addDays(today, -50)
});
const course = (code, name, creditHours, majors, semester = 5) => Course.create({ code, name, creditHours, courseType: 'core', facultyOrMajor: majors, recommendedSemester: semester, offeringSeasons: ['winter', 'spring'] });
const csen102 = await course('CSEN102', 'Introduction to Computer Science', 6, ['CSEN', 'DMET'], 1);
const math103 = await course('MATH103', 'Mathematics I', 6, ['CSEN', 'DMET'], 1);
const csen501 = await course('CSEN501', 'Databases I', 4, ['CSEN']);
const csen502 = await course('CSEN502', 'Theory of Computation', 4, ['CSEN']);
const csen503 = await course('CSEN503', 'Software Engineering', 4, ['CSEN']);
const dmet301 = await course('DMET301', 'Computer Graphics', 4, ['DMET'], 3);

// Lectures on tomorrow's and the day after's weekdays so free/busy and clashes are visible.
const d1 = weekdayOf(addDays(today, 1));
const d2 = weekdayOf(addDays(today, 2));
const offering = (c, slots) => CourseOffering.create({ course: c._id, term: term._id, instructors: ['Dr. Staff'], isPublished: true, eligibleGroups: [{ major: 'CSEN', semester: 5 }], slots: slots.map(([type, day, startTime, endTime, room]) => ({ type, groupNumber: '01', day, startTime, endTime, room, maximumCapacity: 60, assignedStudentCount: 3 })) });
const o501 = await offering(csen501, [['lecture', d1, '10:00', '11:30', 'C7.201']]);
const o502 = await offering(csen502, [['lecture', d1, '13:45', '15:15', 'C7.202']]);
const o503 = await offering(csen503, [['lecture', d2, '08:30', '10:00', 'H14']]);
const oDmet = await offering(dmet301, [['lecture', d2, '11:45', '13:15', 'D4.01']]);

const scheduleOf = (student, entries) => StudentSchedule.collection.insertOne({
  student: student._id, term: term._id, status: 'processed', scheduleVersion: 1,
  courses: entries.map(([c, o]) => ({ course: c._id, offering: o._id, slots: o.slots.map((slot) => slot._id), reservedSlots: [] })),
  createdAt: new Date(), updatedAt: new Date()
});
await scheduleOf(youssef, [[csen501, o501], [csen502, o502], [csen503, o503]]);
await scheduleOf(sara, [[csen501, o501], [csen503, o503]]);
await scheduleOf(nour, [[csen501, o501], [csen502, o502]]);
await scheduleOf(omar, [[dmet301, oDmet]]);

// Youssef: 12 graded hours (B and B+) and three current courses, for the GPA planner.
await AcademicRecord.create({ student: youssef._id, academicYear: '2025/2026', courses: [
  { course: csen102._id, status: 'completed', grade: 'B', creditHours: 6, season: 'winter' },
  { course: math103._id, status: 'completed', grade: 'B+', creditHours: 6, season: 'winter' },
  { course: csen501._id, status: 'current', creditHours: 4 },
  { course: csen502._id, status: 'current', creditHours: 4 },
  { course: csen503._id, status: 'current', creditHours: 4 }
] });

// A little advising history so the coordinator statistics are not empty.
const past = (advisor, student, daysAgo, reason, status, notes = '') => AdvisingAppointment.create({
  advisor: advisor._id, student: student._id, date: addDays(today, -daysAgo), startTime: '11:00', endTime: '11:30',
  mode: 'in_person', location: 'C3.204', reason, status, outcomeMarkedAt: new Date(), meetingNotes: notes, ...(notes ? { notesUpdatedAt: new Date() } : {})
});
await past(mona, sara, 20, 'schedule_help', 'attended', 'Moved Sara to tutorial group 03 to free her Wednesdays.');
await past(mona, sara, 9, 'graduation_plan', 'attended', 'Graduation on track for spring 2028.');
await past(karim, omar, 12, 'academic_standing', 'no_show');
await past(karim, omar, 5, 'extra_hours', 'attended', 'Approved 3 extra hours.');

// ---------- sample files for uploads ----------
function png(width, height, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  const rows = [];
  for (let y = 0; y < height; y += 1) { rows.push(0); for (let x = 0; x < width; x += 1) { const shade = (x + y) % 40 < 20 ? 1 : 0.8; rows.push(r * shade, g * shade, b * shade); } }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0))]);
}
const assets = path.resolve('demo-assets');
fs.mkdirSync(assets, { recursive: true });
fs.writeFileSync(path.join(assets, 'profile-photo.png'), png(160, 160, [47, 99, 184]));
fs.writeFileSync(path.join(assets, 'found-calculator.png'), png(320, 240, [30, 30, 30]));
fs.writeFileSync(path.join(assets, 'timetable.png'), png(320, 200, [242, 193, 78]));
fs.writeFileSync(path.join(assets, 'lecture-notes.pdf'), '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

app.listen(PORT, () => {
  console.log(`\n=========== NOVA SPRINT 3 DEMO API READY on http://localhost:${PORT} ===========`);
  console.log(' Password for every account: Nova@2026');
  console.log('   admin@guc.edu.eg                Administrator (Lost & Found review)');
  console.log('   mona@guc.edu.eg                 Advisor of Youssef and Sara');
  console.log('   karim@guc.edu.eg                Advisor of Omar');
  console.log('   coordinator@guc.edu.eg          Coordinator');
  console.log('   youssef@student.guc.edu.eg      Advising student 61-1001 (GPA record, 3 courses)');
  console.log('   sara@student.guc.edu.eg         Advising student 61-1002');
  console.log('   nour@student.guc.edu.eg         Normal student 61-1003');
  console.log('   omar@student.guc.edu.eg         Advising student 61-1004 (DMET)');
  console.log(` Upload samples: ${assets}`);
  console.log('==========================================================================\n');
});
process.on('SIGINT', async () => { await mongoose.disconnect(); await mongod.stop(); process.exit(0); });
