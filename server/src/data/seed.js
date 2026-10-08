/**
 * Nova — database seed script
 * ---------------------------------------------------------------------------
 * Creates test data for development and for the evaluation database:
 *   - all CS and DMET courses from the curriculum + 10 electives
 *   - 1 coordinator, 1 administrator, 5 advisors
 *   - 10 advising students + 5 normal students
 *   - the current academic term (Winter 2026/2027), course offerings with slots,
 *     standard schedule templates, student schedules in different statuses
 *   - advisor assignments, academic records (transcripts), notifications,
 *     wallet transactions and scheduling preferences
 *
 * SAFE TO RUN MORE THAN ONCE (the database is shared by the whole team):
 *   - It only CREATES documents that don't exist yet
 *     (matched by email, course code, term, student + term, ...).
 *   - It NEVER deletes, drops or overwrites existing data.
 *
 * HOW TO RUN (from the server folder):
 *   node src/data/seed.js
 *
 * All seeded accounts use the password in SEED_PASSWORD below.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import Role from './enums/role.enum.js';
import {
  AcademicRecord,
  AcademicTerm,
  AdvisorAssignment,
  Course,
  CourseOffering,
  Notification,
  ScheduleTemplate,
  SchedulingPreference,
  StudentSchedule,
  User,
  WalletTransaction
} from '../models/index.js';

/* ==========================================================================
 * 1. SETTINGS — edit emails / names here
 * ========================================================================== */

const SEED_PASSWORD = 'Nova@2026';

const ROLES = {
  NORMAL_STUDENT: Role.NORMAL_STUDENT ?? 'normal_student',
  ADVISING_STUDENT: Role.ADVISING_STUDENT ?? 'advising_student',
  ADVISOR: Role.ADVISOR ?? 'advisor',
  COORDINATOR: Role.COORDINATOR ?? 'coordinator',
  ADMINISTRATOR: Role.ADMINISTRATOR ?? 'administrator'
};

// The term that is "current" today. Evaluations happen inside it.
const CURRENT_TERM = {
  academicYear: '2026/2027',
  season: 'winter',
  startDate: new Date('2026-09-01'),
  endDate: new Date('2027-01-31'),
  teachingStartDate: new Date('2026-09-19'),
  teachingEndDate: new Date('2026-12-31'),
  advisingDeadline: new Date('2026-10-31'),
  wholeScheduleSwapDeadline: new Date('2026-10-24')
};

// Staff. Fake emails use ".nova" so they can never belong to a real GUC person.
const COORDINATOR = { key: 'coordinator', fullName: 'Hany Mostafa', email: 'coordinator.nova@guc.edu.eg' };
const ADMINISTRATOR = { key: 'admin', fullName: 'Salma Fathy', email: 'admin.nova@guc.edu.eg' };
const ADVISORS = [
  { key: 'adv1', fullName: 'Meriam Khalifa', email: 'meriam.khalifa@guc.edu.eg' }, // REAL email
  { key: 'adv2', fullName: 'Karim Adel', email: 'advisor2.nova@guc.edu.eg' },
  { key: 'adv3', fullName: 'Mona Hassan', email: 'advisor3.nova@guc.edu.eg' },
  { key: 'adv4', fullName: 'Tarek Nabil', email: 'advisor4.nova@guc.edu.eg' },
  { key: 'adv5', fullName: 'Rania Youssef', email: 'advisor5.nova@guc.edu.eg' }
];

/*
 * Advising students.
 *  advisor:   key of an advisor above, or null (= no advisor yet)
 *  schedule:  'none' | 'draft' | 'ready_for_student_review' | 'processed'
 *  history:   special cases in the transcript
 *     failed:     [{ code, retake: null | 'first_makeup' | 'second_makeup' }]
 *     unattended: [code]
 *     summer:     [code]  (passed in the summer of that year)
 */
const ADVISING_STUDENTS = [
  {
    fullName: 'Ziad Amer', email: 'ziad.amer@student.guc.edu.eg', // REAL email
    studentId: '61-1001', major: 'CS', semester: 5, standing: 'Good Academic Standing', gpa: 2.3,
    reason: 'Failed a core course', advisor: 'adv1', schedule: 'ready_for_student_review', isActive: true,
    history: { failed: [{ code: 'CSEN 301', retake: 'first_makeup' }], summer: ['DE 303'] }
  },
  {
    fullName: 'Laila Adel', email: 'student02.nova@student.guc.edu.eg',
    studentId: '61-1002', major: 'DMET', semester: 5, standing: 'Probation', gpa: 3.9,
    reason: 'Academic probation', advisor: 'adv1', schedule: 'draft', isActive: true,
    history: { failed: [{ code: 'MATH 203', retake: null }], unattended: ['ELCT 301'] }
  },
  {
    fullName: 'Omar Hany', email: 'student03.nova@student.guc.edu.eg',
    studentId: '61-1003', major: 'CS', semester: 7, standing: 'Good Academic Standing', gpa: 1.9,
    reason: 'Failed a core course', advisor: 'adv2', schedule: 'processed', isActive: true,
    history: { failed: [{ code: 'MATH 301', retake: 'second_makeup' }] }
  },
  {
    fullName: 'Nour Ibrahim', email: 'student04.nova@student.guc.edu.eg',
    studentId: '61-1004', major: 'DMET', semester: 3, standing: 'Good Academic Standing', gpa: 2.7,
    reason: 'Transfer student', advisor: 'adv2', schedule: 'none', isActive: true,
    history: {}
  },
  {
    fullName: 'Youssef Khaled', email: 'student05.nova@student.guc.edu.eg',
    studentId: '61-1005', major: 'CS', semester: 9, standing: 'Probation', gpa: 3.8,
    reason: 'Academic probation', advisor: 'adv3', schedule: 'draft', isActive: true,
    history: { failed: [{ code: 'CSEN 602', retake: null }], summer: ['MNGT 601'] }
  },
  {
    fullName: 'Mariam Tamer', email: 'student06.nova@student.guc.edu.eg',
    studentId: '61-1006', major: 'DMET', semester: 7, standing: 'Good Academic Standing', gpa: 1.6,
    reason: 'Returning from leave', advisor: 'adv3', schedule: 'ready_for_student_review', isActive: true,
    history: {}
  },
  {
    fullName: 'Hassan Wael', email: 'student07.nova@student.guc.edu.eg',
    studentId: '61-1007', major: 'CS', semester: 3, standing: 'Probation', gpa: 4.1,
    reason: 'Academic probation', advisor: 'adv4', schedule: 'processed', isActive: true,
    history: { failed: [{ code: 'MATH 103', retake: 'first_makeup' }], unattended: ['PHYS 202'] }
  },
  {
    fullName: 'Farida Sherif', email: 'student08.nova@student.guc.edu.eg',
    studentId: '61-1008', major: 'DMET', semester: 9, standing: 'Good Academic Standing', gpa: 2.1,
    reason: 'Returning from leave', advisor: 'adv5', schedule: 'draft', isActive: false, // INACTIVE
    history: {}
  },
  {
    fullName: 'Ali Mahmoud', email: 'student09.nova@student.guc.edu.eg',
    studentId: '61-1009', major: 'CS', semester: 5, standing: 'Good Academic Standing', gpa: 2.9,
    reason: 'Transfer student', advisor: null, schedule: 'none', isActive: true,
    history: {}
  },
  {
    fullName: 'Habiba Essam', email: 'student10.nova@student.guc.edu.eg',
    studentId: '61-1010', major: 'DMET', semester: 5, standing: 'Probation', gpa: 3.7,
    reason: 'Academic probation', advisor: null, schedule: 'none', isActive: true,
    history: { failed: [{ code: 'CSEN 202', retake: 'first_makeup' }] }
  }
];

// Normal students. schedule: 'processed' (gets the standard group schedule) or 'none'.
const NORMAL_STUDENTS = [
  { fullName: 'Mohamed Khaled', email: 'mohamad.ibrahim@student.guc.edu.eg', studentId: '61-3238', major: 'CS', semester: 7, gpa: 1.7, schedule: 'processed', isActive: true },
  { fullName: 'Mostafa Ayman', email: 'student11.nova@student.guc.edu.eg', studentId: '61-2001', major: 'CS', semester: 3, gpa: 1.7, schedule: 'processed', isActive: true },
  { fullName: 'Salma Hesham', email: 'student12.nova@student.guc.edu.eg', studentId: '61-2002', major: 'CS', semester: 3, gpa: 2.2, schedule: 'processed', isActive: true },
  { fullName: 'Karim Ashraf', email: 'student13.nova@student.guc.edu.eg', studentId: '61-2003', major: 'DMET', semester: 5, gpa: 1.4, schedule: 'processed', isActive: true },
  { fullName: 'Jana Walid', email: 'student14.nova@student.guc.edu.eg', studentId: '61-2004', major: 'DMET', semester: 5, gpa: 2.5, schedule: 'none', isActive: true },
  { fullName: 'Adham Reda', email: 'student15.nova@student.guc.edu.eg', studentId: '61-2005', major: 'CS', semester: 5, gpa: 2.0, schedule: 'processed', isActive: false } // INACTIVE
];

/* ==========================================================================
 * 2. COURSE CATALOGUE (from the "MET and DMET Curriculum" sheet)
 *    [code, name, lectureHours, tutorialHours, labHours, creditHours, semester, majors, prerequisites, type]
 *    majors: 'BOTH' = CS and DMET. creditHours = "Total Hours" column.
 * ========================================================================== */

const BOTH = ['CS', 'DMET'];
const CS = ['CS'];
const DMET = ['DMET'];

const CURRICULUM = [
  // Semester 1
  ['CSEN 102', 'Introduction to Computer Science', 2, 2, 2, 6, 1, BOTH, []],
  ['MATH 103', 'Maths', 4, 4, 0, 8, 1, BOTH, []],
  ['CHEMP 102', 'Chemistry (Practical)', 0, 0, 2, 2, 1, BOTH, []],
  ['CHEMT 102', 'Chemistry (Theory)', 2, 2, 0, 4, 1, BOTH, []],
  ['PHYS 101', 'Physics', 3, 2, 0, 5, 1, BOTH, []],
  ['EDPT 201', 'Production Technology', 1, 2, 0, 3, 1, BOTH, []],
  // Semester 2
  ['MATH 203', 'Mathematics I', 4, 4, 0, 8, 2, BOTH, ['MATH 103']],
  ['PHYS 202', 'Physics II', 3, 2, 0, 5, 2, BOTH, ['PHYS 101']],
  ['CSEN 202', 'Introduction to Computer Programming', 2, 2, 2, 6, 2, BOTH, ['CSEN 102']],
  ['ENGD 301', 'Engineering Drawing & Design', 1, 2, 0, 3, 2, BOTH, []],
  ['ELCT 201', 'Digital Logic Design', 2, 2, 0, 4, 2, BOTH, []],
  // Semester 3
  ['MATH 301', 'Mathematics III', 4, 4, 0, 8, 3, BOTH, ['MATH 103', 'MATH 203']],
  ['PHYSP 301', 'Physics III (Practical)', 0, 0, 2, 2, 3, BOTH, []],
  ['PHYST 301', 'Physics III (Theory)', 3, 2, 0, 5, 3, BOTH, ['PHYS 101', 'PHYS 202']],
  ['ELCT 301', 'Electric Circuits I', 2, 2, 2, 6, 3, BOTH, []],
  ['CSEN 301', 'Data Structures and Algorithms', 2, 2, 2, 6, 3, BOTH, ['CSEN 102', 'CSEN 202']],
  // Semester 4
  ['MATH 401', 'Mathematics IV Probability and Statistics', 2, 2, 0, 4, 4, BOTH, ['MATH 103', 'MATH 203', 'MATH 301']],
  ['CSEN 403', 'Concepts of Programming Languages', 2, 2, 0, 4, 4, BOTH, ['CSEN 202']],
  ['CSIS 402', 'Computer Organization and System Programming', 2, 2, 0, 4, 4, BOTH, ['ELCT 201']],
  ['CSEN 401', 'Computer Programming Lab', 2, 0, 2, 4, 4, BOTH, ['CSEN 202', 'CSEN 301']],
  ['ELCT 401', 'Electric Circuits II', 2, 2, 2, 6, 4, BOTH, ['ELCT 301']],
  ['COMM 401', 'Signal and System Theory', 2, 2, 2, 6, 4, BOTH, ['MATH 103']],
  // Semester 5
  ['MATH 501', 'Mathematics V (Discrete Math)', 2, 2, 0, 4, 5, BOTH, []],
  ['DMET 501', 'Introduction to Media Engineering', 2, 2, 0, 4, 5, BOTH, ['CSEN 202']],
  ['CSEN 501', 'Data Base I', 2, 2, 2, 6, 5, BOTH, []],
  ['CSEN 503', 'Introduction to Communication Networks', 2, 2, 0, 4, 5, BOTH, ['CSEN 301']],
  ['CSEN 605', 'Digital System Design', 2, 2, 0, 4, 5, BOTH, []],
  ['CSEN 502', 'Theory of Computation', 4, 2, 0, 6, 5, CS, ['CSEN 202']],
  // Computer Graphics: semester 5 for DMET, semester 7 for CS (see SEMESTER_BY_MAJOR)
  ['DMET 502', 'Computer Graphics', 2, 2, 2, 6, 5, BOTH, ['CSEN 202', 'CSEN 301']],
  // Semester 6
  ['CSEN 601', 'Computer System Architecture', 2, 2, 2, 6, 6, BOTH, ['ELCT 201', 'CSIS 402']],
  ['CSEN 602', 'Operating Systems', 2, 2, 0, 4, 6, BOTH, ['CSEN 301']],
  ['MNGT 601', 'Introduction to Management', 2, 0, 0, 2, 6, BOTH, []],
  ['DMET 602', 'Network and Media Lab', 2, 0, 2, 4, 6, BOTH, ['CSEN 503']],
  ['CSEN 603', 'Software Engineering', 2, 0, 2, 4, 6, CS, []],
  ['CSEN 604', 'Data Bases II', 2, 0, 2, 4, 6, CS, ['CSEN 501']],
  ['DMET 601', 'Web Technologies and Usability', 2, 0, 2, 4, 6, DMET, ['CSEN 202']],
  ['DMET 603', 'Digital Signal Processing', 2, 2, 0, 4, 6, DMET, ['COMM 401']],
  // Semester 7
  ['CSEN 701', 'Embedded System Architecture', 3, 2, 0, 5, 7, BOTH, []],
  ['CSEN 703', 'Analysis and Design of Algorithms', 2, 2, 0, 4, 7, CS, []],
  ['CSEN 702', 'Microprocessors', 3, 2, 0, 5, 7, CS, ['CSEN 601']],
  ['CSEN 704', 'Advanced Computer Lab', 0, 0, 4, 4, 7, CS, []],
  ['DMET 702', 'Visualization and Animation', 3, 2, 2, 7, 7, DMET, ['CSEN 202', 'CSEN 301', 'DMET 502']],
  ['DMET 703', 'Video and Audio Technology', 2, 2, 0, 4, 7, DMET, ['DMET 603']],
  ['DMET 704', 'Multimedia & Networking', 2, 2, 0, 4, 7, DMET, ['CSEN 503']],
  ['DMET 706', 'Advanced Media Lab', 0, 0, 4, 4, 7, DMET, []],
  // Semester 8 = bachelor project (no courses in the curriculum sheet)
  // Semester 9
  ['DMET 901', 'Computer Vision', 2, 2, 0, 4, 9, BOTH, ['DMET 502']],
  ['CSEN 901', 'Artificial Intelligence', 2, 2, 0, 4, 9, CS, ['CSEN 301']],
  ['CSEN 903', 'Advanced Computer Lab', 0, 0, 4, 4, 9, CS, []],
  ['DMET 902', 'Advanced Video Processing', 2, 2, 0, 4, 9, DMET, ['DMET 603', 'DMET 703']],
  ['DMET 904', 'Advanced Media Lab', 0, 0, 4, 4, 9, DMET, []],
  // Semester 10
  ['HUMA 1001', 'Project Management', 2, 2, 0, 4, 10, BOTH, [], 'huma'],
  ['CSEN 1001', 'Computer and Network Security', 2, 2, 0, 4, 10, CS, []],
  ['CSEN 1002', 'Advanced Computer Lab', 0, 0, 4, 4, 10, CS, []],
  ['CSEN 1003', 'Compiler', 2, 2, 0, 4, 10, CS, ['CSEN 502']],
  ['DMET 1001', 'Image Processing', 2, 2, 0, 4, 10, DMET, ['DMET 603']],
  ['DMET 1002', 'Advanced Media Lab', 0, 0, 4, 4, 10, DMET, []],
  ['DMET 1003', 'Audio and Acoustics', 2, 2, 0, 4, 10, DMET, ['DMET 603', 'COMM 401']],
  // English and German courses (semesters 1-4), offered every winter and spring
  ['AS 102', 'English for Academic Purposes', 2, 0, 0, 2, 1, BOTH, [], 'huma'],
  ['SM 101', 'Scientific Methods', 2, 0, 0, 2, 1, BOTH, [], 'huma'],
  ['CPS 402', 'Communication and Presentation Skills', 2, 0, 0, 2, 4, BOTH, [], 'huma'],
  ['RPW 401', 'Research Paper Writing', 2, 0, 0, 2, 4, BOTH, [], 'huma'],
  ['DE 101', 'German 1', 2, 2, 0, 4, 1, BOTH, [], 'huma'],
  ['DE 202', 'German 2', 2, 2, 0, 4, 2, BOTH, ['DE 101'], 'huma'],
  ['DE 303', 'German 3', 2, 2, 0, 4, 3, BOTH, ['DE 202'], 'huma'],
  ['DE 404', 'German 4', 2, 2, 0, 4, 4, BOTH, ['DE 303'], 'huma']
];

// 10 electives (semester 9-10, open to CS and DMET, offered every winter and spring)
const ELECTIVES = [
  ['CSEN 905', 'Machine Learning', ['MATH 401', 'CSEN 301']],
  ['CSEN 907', 'Cloud Computing', ['CSEN 503']],
  ['CSEN 909', 'Natural Language Processing', ['CSEN 301']],
  ['CSEN 911', 'Distributed Systems', ['CSEN 602']],
  ['CSEN 913', 'Mobile Application Development', ['CSEN 202']],
  ['DMET 905', 'Game Design and Development', ['DMET 502']],
  ['DMET 907', 'Augmented and Virtual Reality', ['DMET 502']],
  ['DMET 909', 'Human-Computer Interaction', []],
  ['DMET 911', '3D Modeling and Rendering', ['DMET 502']],
  ['DMET 913', 'Speech Processing', ['DMET 603']]
].map(([code, name, prereqs]) => [code, name, 2, 2, 0, 4, 9, BOTH, prereqs, 'elective']);

const SEMESTER_BY_MAJOR = { 'DMET 502': { DMET: 5, CS: 7 } };

const COURSE_DEFS = [...CURRICULUM, ...ELECTIVES].map(
  ([code, name, lec, tut, lab, creditHours, semester, majors, prerequisites, type = 'core']) => ({
    code, name, lec, tut, lab, creditHours, semester, majors, prerequisites, type
  })
);
const DEF_BY_CODE = new Map(COURSE_DEFS.map((d) => [d.code, d]));

/* ==========================================================================
 * 3. HELPERS
 * ========================================================================== */

const stats = {};
function count(name, created) {
  stats[name] ??= { created: 0, skipped: 0 };
  stats[name][created ? 'created' : 'skipped'] += 1;
}

function semesterFor(def, major) {
  return SEMESTER_BY_MAJOR[def.code]?.[major] ?? def.semester;
}

function offeringSeasonsFor(def) {
  if (def.type !== 'core') return ['winter', 'spring'];
  const semesters = def.majors.map((m) => semesterFor(def, m));
  const seasons = new Set(semesters.map((s) => (s % 2 === 1 ? 'winter' : 'spring')));
  return [...seasons];
}

function normalizeMajor(major = '') {
  const m = major.toUpperCase();
  if (m.startsWith('CS')) return 'CS';
  if (m.startsWith('DMET')) return 'DMET';
  return m;
}

/** Core + huma courses a student of this major takes in semester k (no electives). */
function coursesForSemester(major, k) {
  return COURSE_DEFS.filter(
    (d) => d.type !== 'elective' && d.majors.includes(major) && semesterFor(d, major) === k
  );
}

/** "2024/2025" style label for semester k of a student currently in semester s (current = 2026/2027). */
function yearLabel(k, s) {
  const currentStart = Number(CURRENT_TERM.academicYear.slice(0, 4));
  const firstYearStart = currentStart - Math.floor((s - 1) / 2);
  const start = firstYearStart + Math.floor((k - 1) / 2);
  return `${start}/${start + 1}`;
}

const GOOD_GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+'];
const WEAK_GRADES = ['B-', 'C+', 'C', 'C-', 'D+', 'D'];
function gradeFor(studentIndex, courseIndex, onProbation) {
  const pool = onProbation ? WEAK_GRADES : GOOD_GRADES;
  return pool[(studentIndex * 7 + courseIndex * 3) % pool.length];
}

// Weekly time grid used to place offering slots (GUC week: Saturday-Thursday).
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const PERIODS = [['08:15', '09:45'], ['10:00', '11:30'], ['11:45', '13:15'], ['13:45', '15:15'], ['15:45', '17:15']];
const gridPosition = {};
function nextCell(cohortKey) {
  const i = (gridPosition[cohortKey] ?? 0) % (DAYS.length * PERIODS.length);
  gridPosition[cohortKey] = i + 1;
  const [startTime, endTime] = PERIODS[i % PERIODS.length];
  return { day: DAYS[Math.floor(i / PERIODS.length)], startTime, endTime };
}

let roomCounter = 0;
function buildSlots(def) {
  const cohortKey = `${def.majors[0]}-${semesterFor(def, def.majors[0])}`;
  const sessions = (hours) => Math.ceil(hours / 2);
  const slots = [];
  const add = (type, groupNumber, room, maximumCapacity) => {
    slots.push({ type, groupNumber, room, maximumCapacity, assignedStudentCount: 0, ...nextCell(cohortKey) });
  };
  roomCounter += 1;
  for (let i = 0; i < sessions(def.lec); i += 1) add('lecture', '1', `H${(roomCounter % 19) + 1}`, 250);
  for (const group of ['1', '2']) {
    for (let i = 0; i < sessions(def.tut); i += 1) add('tutorial', group, `C3.${200 + ((roomCounter + Number(group)) % 30)}`, 30);
    for (let i = 0; i < sessions(def.lab); i += 1) add('lab', group, `C6.${300 + ((roomCounter + Number(group)) % 20)}`, 25);
  }
  return slots;
}

/** Slot ids a student in this group attends: all lectures + their tutorial/lab group. */
function slotIdsForGroup(offering, group) {
  return offering.slots
    .filter((slot) => slot.type === 'lecture' || slot.groupNumber === group)
    .map((slot) => slot._id);
}

/* ==========================================================================
 * 4. SEED STEPS
 * ========================================================================== */

async function seedCourses() {
  const createdCodes = [];
  for (const def of COURSE_DEFS) {
    const existing = await Course.findOne({ code: def.code.toUpperCase() });
    if (existing) {
      count('Course', false);
      continue;
    }
    await Course.create({
      code: def.code,
      name: def.name,
      creditHours: def.creditHours,
      courseType: def.type,
      facultyOrMajor: def.majors,
      recommendedSemester: def.semester,
      offeringSeasons: offeringSeasonsFor(def),
      prerequisites: []
    });
    createdCodes.push(def.code);
    count('Course', true);
  }

  // Link prerequisites only on the courses this run created (never touches existing courses).
  const allCourses = await Course.find({ code: { $in: COURSE_DEFS.map((d) => d.code.toUpperCase()) } });
  const idByCode = new Map(allCourses.map((c) => [c.code, c._id]));
  for (const code of createdCodes) {
    const prereqIds = DEF_BY_CODE.get(code).prerequisites.map((p) => idByCode.get(p)).filter(Boolean);
    if (prereqIds.length) {
      await Course.updateOne({ code: code.toUpperCase() }, { $set: { prerequisites: prereqIds } });
    }
  }
  return idByCode;
}

async function seedTerm() {
  const existing = await AcademicTerm.findOne({ academicYear: CURRENT_TERM.academicYear, season: CURRENT_TERM.season });
  count('AcademicTerm', !existing);
  return existing ?? AcademicTerm.create(CURRENT_TERM);
}

async function seedOfferings(term, idByCode) {
  const offeringByCode = new Map();
  for (const def of COURSE_DEFS) {
    if (!offeringSeasonsFor(def).includes(CURRENT_TERM.season)) continue;
    const courseId = idByCode.get(def.code);
    if (!courseId) continue;

    let offering = await CourseOffering.findOne({ course: courseId, term: term._id });
    count('CourseOffering', !offering);
    if (!offering) {
      offering = await CourseOffering.create({
        course: courseId,
        term: term._id,
        instructors: [],
        eligibleGroups: def.majors.map((major) => ({ major, semester: semesterFor(def, major) })),
        isPublished: true,
        slots: buildSlots(def)
      });
    }
    offeringByCode.set(def.code, offering);
  }
  return offeringByCode;
}

/** Offerings this term for a given major + semester. */
function offeringsFor(offeringByCode, major, semester) {
  return coursesForSemester(major, semester)
    .map((def) => offeringByCode.get(def.code))
    .filter(Boolean);
}

async function seedTemplates(term, offeringByCode) {
  const templateByKey = new Map();
  const cohorts = new Set(NORMAL_STUDENTS.map((s) => `${s.major}|${s.semester}`));
  for (const cohort of cohorts) {
    const [major, semesterText] = cohort.split('|');
    const semester = Number(semesterText);
    const query = { term: term._id, major, semester, groupNumber: '1' };
    let template = await ScheduleTemplate.findOne(query);
    count('ScheduleTemplate', !template);
    if (!template) {
      template = await ScheduleTemplate.create({
        ...query,
        courses: offeringsFor(offeringByCode, major, semester).map((offering) => ({
          offering: offering._id,
          selectedSlots: slotIdsForGroup(offering, '1')
        }))
      });
    }
    templateByKey.set(cohort, template);
  }
  return templateByKey;
}

async function findOrCreateUser(data) {
  const existing = await User.findOne({ email: data.email.toLowerCase() });
  if (existing) {
    count('User', false);
    return existing;
  }
  try {
    const user = await User.create(data);
    count('User', true);
    return user;
  } catch (error) {
    console.warn(`  ! Could not create ${data.email}: ${error.message}`);
    return null;
  }
}

/** Builds the academic-record rows (one per academic year) for a student in semester s. */
function buildAcademicHistory(studentIndex, major, s, onProbation, history, idByCode) {
  const failed = new Map((history.failed ?? []).map((f) => [f.code, f.retake]));
  const unattended = new Set(history.unattended ?? []);
  const summer = new Set(history.summer ?? []);
  const years = new Map();
  const push = (year, row) => {
    if (!years.has(year)) years.set(year, []);
    years.get(year).push(row);
  };
  let completedHours = 0;
  let courseIndex = 0;

  for (let k = 1; k <= s; k += 1) {
    const year = yearLabel(k, s);
    const season = k % 2 === 1 ? 'winter' : 'spring';
    for (const def of coursesForSemester(major, k)) {
      const course = idByCode.get(def.code);
      if (!course) continue;
      courseIndex += 1;
      const base = { course, creditHours: def.creditHours };

      if (k === s) {
        push(year, { ...base, status: 'current', season: CURRENT_TERM.season });
      } else if (unattended.has(def.code)) {
        push(year, { ...base, status: 'unattended', season });
      } else if (failed.has(def.code)) {
        const retake = failed.get(def.code);
        push(year, { ...base, status: 'failed', grade: 'F', season });
        if (retake === 'first_makeup') {
          push(year, { ...base, status: 'completed', grade: 'C+', season: 'first_makeup' });
          completedHours += def.creditHours;
        } else if (retake === 'second_makeup') {
          push(year, { ...base, status: 'failed', grade: 'F', season: 'first_makeup' });
          push(year, { ...base, status: 'completed', grade: 'D', season: 'second_makeup' });
          completedHours += def.creditHours;
        }
      } else {
        const grade = gradeFor(studentIndex, courseIndex, onProbation);
        push(year, { ...base, status: 'completed', grade, season: summer.has(def.code) ? 'summer' : season });
        completedHours += def.creditHours;
      }
    }
  }

  // Remaining courses (later semesters) go in the current year's record.
  const currentYear = yearLabel(s, s);
  for (let k = s + 1; k <= 10; k += 1) {
    for (const def of coursesForSemester(major, k)) {
      const course = idByCode.get(def.code);
      if (course) push(currentYear, { course, creditHours: def.creditHours, status: 'remaining' });
    }
  }
  return { years, completedHours };
}

function completedHoursUpTo(major, s) {
  let total = 0;
  for (let k = 1; k < s; k += 1) {
    for (const def of coursesForSemester(major, k)) total += def.creditHours;
  }
  return total;
}

async function seedSchedule({ student, term, status, courses, sourceTemplate, groupNumber }) {
  const existing = await StudentSchedule.findOne({ student: student._id, term: term._id });
  count('StudentSchedule', !existing);
  if (existing) return;

  await StudentSchedule.create({
    student: student._id,
    term: term._id,
    sourceTemplate,
    groupNumber,
    status,
    courses,
    processedAt: status === 'processed' ? new Date() : undefined
  });

  // A processed schedule takes a seat in every slot it uses.
  if (status === 'processed') {
    for (const entry of courses) {
      for (const slotId of entry.slots) {
        await CourseOffering.updateOne(
          { _id: entry.offering },
          { $inc: { 'slots.$[slot].assignedStudentCount': 1 } },
          { arrayFilters: [{ 'slot._id': slotId }] }
        );
      }
    }
  }
}

async function seedUsersAndWorkflow(term, idByCode, offeringByCode, templateByKey) {
  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);

  const coordinator = await findOrCreateUser({ ...COORDINATOR, passwordHash, role: ROLES.COORDINATOR });
  await findOrCreateUser({ ...ADMINISTRATOR, passwordHash, role: ROLES.ADMINISTRATOR });

  const advisorByKey = new Map();
  for (const advisor of ADVISORS) {
    const user = await findOrCreateUser({
      fullName: advisor.fullName, email: advisor.email, passwordHash, role: ROLES.ADVISOR, isInAdvisingSystem: true
    });
    if (user) advisorByKey.set(advisor.key, user);
  }

  // ----- Advising students -----
  for (const [index, def] of ADVISING_STUDENTS.entries()) {
    const onProbation = def.standing === 'Probation';
    const advisor = def.advisor ? advisorByKey.get(def.advisor) : null;
    const { years, completedHours } = buildAcademicHistory(index + 1, def.major, def.semester, onProbation, def.history, idByCode);

    const student = await findOrCreateUser({
      fullName: def.fullName,
      email: def.email,
      passwordHash,
      role: ROLES.ADVISING_STUDENT,
      isActive: def.isActive,
      student: {
        studentId: def.studentId,
        major: def.major,
        currentSemester: def.semester,
        academicStanding: def.standing,
        advisingReason: def.reason,
        gpa: def.gpa,
        completedHours,
        assignedAdvisor: advisor?._id
      }
    });
    if (!student || student.role !== ROLES.ADVISING_STUDENT) continue;

    // Use the stored profile (in case the account already existed with different values).
    const major = normalizeMajor(student.student?.major) || def.major;
    const semester = student.student?.currentSemester ?? def.semester;
    const advisorId = student.student?.assignedAdvisor ?? advisor?._id;

    if (advisorId && coordinator) {
      const active = await AdvisorAssignment.findOne({ student: student._id, unassignedAt: null });
      count('AdvisorAssignment', !active);
      if (!active) {
        await AdvisorAssignment.create({
          student: student._id, advisor: advisorId, assignedBy: coordinator._id, assignedAt: new Date('2026-09-15')
        });
      }
    }

    if (def.schedule !== 'none') {
      const group = index % 2 === 0 ? '1' : '2';
      await seedSchedule({
        student,
        term,
        status: def.schedule,
        groupNumber: group,
        courses: offeringsFor(offeringByCode, major, semester).map((offering) => ({
          course: offering.course,
          offering: offering._id,
          slots: slotIdsForGroup(offering, group)
        }))
      });
    }

    const history = (major === def.major && semester === def.semester)
      ? years
      : buildAcademicHistory(index + 1, major, semester, onProbation, def.history, idByCode).years;
    for (const [academicYear, courses] of history) {
      const existing = await AcademicRecord.findOne({ student: student._id, academicYear });
      count('AcademicRecord', !existing);
      if (!existing) await AcademicRecord.create({ student: student._id, academicYear, courses });
    }
  }

  // ----- Normal students -----
  for (const def of NORMAL_STUDENTS) {
    const template = templateByKey.get(`${def.major}|${def.semester}`);
    const student = await findOrCreateUser({
      fullName: def.fullName,
      email: def.email,
      passwordHash,
      role: ROLES.NORMAL_STUDENT,
      isActive: def.isActive,
      student: {
        studentId: def.studentId,
        major: def.major,
        currentSemester: def.semester,
        academicStanding: 'Good Academic Standing',
        gpa: def.gpa,
        completedHours: completedHoursUpTo(def.major, def.semester),
        standardScheduleTemplate: def.schedule === 'processed' ? template?._id : undefined
      }
    });
    if (!student || student.role !== ROLES.NORMAL_STUDENT) continue;

    if (def.schedule === 'processed' && template) {
      await seedSchedule({
        student,
        term,
        status: 'processed',
        sourceTemplate: template._id,
        groupNumber: template.groupNumber,
        courses: template.courses.map((entry) => ({
          course: offeringByCodeById(offeringByCode, entry.offering)?.course,
          offering: entry.offering,
          slots: entry.selectedSlots
        })).filter((entry) => entry.course)
      });
    }
  }

  return { advisorByKey };
}

function offeringByCodeById(offeringByCode, offeringId) {
  for (const offering of offeringByCode.values()) {
    if (offering._id.equals(offeringId)) return offering;
  }
  return null;
}

async function seedExtras(term) {
  const ziad = await User.findOne({ email: ADVISING_STUDENTS[0].email });
  const laila = await User.findOne({ email: ADVISING_STUDENTS[1].email });
  const meriam = await User.findOne({ email: ADVISORS[0].email });

  // Notifications (Req 5)
  const notifications = [
    [ziad, 'Your draft schedule is ready', 'Your advisor marked your schedule as Ready for Student Review. Please review it before the advising deadline.', 'schedule'],
    [ziad, 'Advising season has started', 'Submit your scheduling preferences before 31 October 2026.', 'system'],
    [meriam, 'New advising student assigned', 'Ziad Amer has been assigned to you as an advising student.', 'advising'],
    [meriam, 'New advising student assigned', 'Laila Adel has been assigned to you as an advising student.', 'advising']
  ];
  for (const [recipient, title, message, type] of notifications) {
    if (!recipient) continue;
    const existing = await Notification.findOne({ recipient: recipient._id, title, message });
    count('Notification', !existing);
    if (!existing) await Notification.create({ recipient: recipient._id, title, message, type });
  }

  // Wallet transactions (Req 89)
  const wallet = [
    [ziad, 'credit', 10000, 10000, 'Wallet top-up'],
    [ziad, 'debit', 2500, 7500, 'Extra credit hours fee'],
    [laila, 'credit', 5000, 5000, 'Wallet top-up']
  ];
  for (const [student, type, amount, balanceAfter, description] of wallet) {
    if (!student) continue;
    const existing = await WalletTransaction.findOne({ student: student._id, description, amount });
    count('WalletTransaction', !existing);
    if (!existing) await WalletTransaction.create({ student: student._id, type, amount, balanceAfter, description });
  }

  // Scheduling preferences (Req 57/58)
  if (ziad) {
    const existing = await SchedulingPreference.findOne({ student: ziad._id, term: term._id });
    count('SchedulingPreference', !existing);
    if (!existing) {
      await SchedulingPreference.create({
        student: ziad._id,
        term: term._id,
        preferences: [
          { kind: 'day_off', value: 'Saturday', priority: 1 },
          { kind: 'preferred_time', value: 'Morning', priority: 2 },
          { kind: 'preferred_group', value: '1', priority: 3 }
        ],
        note: 'I prefer to keep Saturday free for my part-time job.'
      });
    }
  }
}

/* ==========================================================================
 * 5. RUN
 * ========================================================================== */

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is missing. Run this from the server folder so server/.env is loaded.');
  }
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || 'nova' });
  console.log(`Connected to database "${mongoose.connection.name}". Seeding (existing data is never changed)...\n`);

  const idByCode = await seedCourses();
  const term = await seedTerm();
  const offeringByCode = await seedOfferings(term, idByCode);
  const templateByKey = await seedTemplates(term, offeringByCode);
  await seedUsersAndWorkflow(term, idByCode, offeringByCode, templateByKey);
  await seedExtras(term);

  console.log('Summary (created / already existed):');
  console.table(stats);

  console.log(`\nAll seeded accounts use the password: ${SEED_PASSWORD}`);
  console.table([
    { role: 'coordinator', name: COORDINATOR.fullName, email: COORDINATOR.email },
    { role: 'administrator', name: ADMINISTRATOR.fullName, email: ADMINISTRATOR.email },
    ...ADVISORS.map((a) => ({ role: 'advisor', name: a.fullName, email: a.email })),
    ...ADVISING_STUDENTS.map((s) => ({ role: `advising student${s.isActive ? '' : ' (inactive)'}`, name: s.fullName, email: s.email })),
    ...NORMAL_STUDENTS.map((s) => ({ role: `normal student${s.isActive ? '' : ' (inactive)'}`, name: s.fullName, email: s.email }))
  ]);
}

main()
  .catch((error) => {
    console.error('\nSeed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
