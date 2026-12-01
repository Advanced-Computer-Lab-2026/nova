/**
 * Nova — database seed script
 * ---------------------------------------------------------------------------
 * Creates test data for development and for the evaluation database:
 *   - all CSEN and DMET courses from the curriculum + 10 electives
 *   - 1 coordinator, 1 administrator, 5 advisors
 *   - 10 advising students + 5 normal students
 *   - the current academic term (Winter 2026/2027), course offerings with slots,
 *     standard schedule templates, student schedules in different statuses
 *   - advisor assignments, academic records (transcripts), notifications,
 *     wallet transactions and scheduling preferences
 *
 * SAFE TO RUN MORE THAN ONCE (the database is shared by the whole team):
 *   - It synchronizes seeded catalogue records to the curriculum definitions,
 *     including names, hours, majors, semesters, seasons and prerequisites.
 *   - It migrates the old elective codes to the current semester-based codes.
 *   - It removes only explicitly listed duplicate/imported course rows, and
 *     only when they have no offering, transcript, schedule or outside
 *     prerequisite references. All other records are preserved.
 *
 * HOW TO RUN (from the server folder):
 *   node src/data/seed.js
 *
 * All seeded accounts use the password in SEED_PASSWORD below.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { requestContext, setCurrentActor } from '../services/requestContext.js';
import { DEMO_ADVISING_STUDENTS, DEMO_ADVISOR_EMAIL, DEMO_NORMAL_STUDENTS } from './demoData.js';
import { EVAL_ADVISOR_EMAIL, EVAL_PREFERENCES, EVAL_STUDENTS } from './evalData.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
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
import { reconcileScheduleCapacity } from '../services/scheduleCapacityService.js';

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
    history: { failed: [{ code: 'CSEN301', retake: 'first_makeup' }], summer: ['DE303'] }
  },
  {
    fullName: 'Laila Adel', email: 'student02.nova@student.guc.edu.eg',
    studentId: '61-1002', major: 'DMET', semester: 5, standing: 'Probation', gpa: 3.9,
    reason: 'Academic probation', advisor: 'adv1', schedule: 'draft', isActive: true,
    history: { failed: [{ code: 'MATH203', retake: null }], unattended: ['ELCT301'] }
  },
  {
    fullName: 'Omar Hany', email: 'student03.nova@student.guc.edu.eg',
    studentId: '61-1003', major: 'CS', semester: 7, standing: 'Good Academic Standing', gpa: 1.9,
    reason: 'Failed a core course', advisor: 'adv2', schedule: 'processed', isActive: true,
    history: { failed: [{ code: 'MATH301', retake: 'second_makeup' }] }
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
    history: { failed: [{ code: 'CSEN602', retake: null }], summer: ['MNGT601'] }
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
    history: { failed: [{ code: 'MATH103', retake: 'first_makeup' }], unattended: ['PHYS202'] }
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
    history: { failed: [{ code: 'CSEN202', retake: 'first_makeup' }] }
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
 *    majors: 'BOTH' = CSEN and DMET. creditHours = "Total Hours" column.
 * ========================================================================== */

const BOTH = ['CSEN', 'DMET'];
const CS = ['CSEN'];
const DMET = ['DMET'];

const CURRICULUM = [
  // Semester 1
  ['CSEN102', 'Introduction to Computer Science', 2, 2, 2, 6, 1, BOTH, []],
  ['MATH103', 'Maths', 4, 4, 0, 8, 1, BOTH, []],
  ['CHEMp102', 'Chemistry', 0, 0, 2, 2, 1, BOTH, []],
  ['CHEMt102', 'Chemistry', 2, 2, 0, 4, 1, BOTH, []],
  ['PHYS101', 'Physics', 3, 2, 0, 5, 1, BOTH, []],
  ['EDPT201', 'Production Technology', 1, 2, 0, 3, 1, BOTH, []],
  // Semester 2
  ['MATH203', 'Mathematics I', 4, 4, 0, 8, 2, BOTH, ['MATH103']],
  ['PHYS202', 'Physics II', 3, 2, 0, 5, 2, BOTH, ['PHYS101']],
  ['CSEN202', 'Introduction to Computer Programming', 2, 2, 2, 6, 2, BOTH, ['CSEN102']],
  ['ENGD301', 'Engineering Drawing & Design', 1, 2, 0, 3, 2, BOTH, []],
  ['ELCT201', 'Digital Logic Design', 2, 2, 0, 4, 2, BOTH, []],
  // Semester 3
  ['MATH301', 'Mathematics III', 4, 4, 0, 8, 3, BOTH, ['MATH103', 'MATH203']],
  ['PHYSp301', 'Physics III (p)', 0, 0, 2, 2, 3, BOTH, []],
  ['PHYSt301', 'Physics III (t)', 3, 2, 0, 5, 3, BOTH, ['PHYS101', 'PHYS202']],
  ['ELCT301', 'Electric Circuits I', 2, 2, 2, 6, 3, BOTH, []],
  ['CSEN301', 'Data Structures and Algorithms', 2, 2, 2, 6, 3, BOTH, ['CSEN102', 'CSEN202']],
  // Semester 4
  ['MATH401', 'Mathematics IV Probability and Statistics', 2, 2, 0, 4, 4, BOTH, ['MATH103', 'MATH203', 'MATH301']],
  ['CSEN403', 'Concepts of Programming Languages', 2, 2, 0, 4, 4, BOTH, ['CSEN202']],
  ['CSIS402', 'Computer Organization and System Programming', 2, 2, 0, 4, 4, BOTH, ['ELCT201']],
  ['CSEN401', 'Computer Programming Lab', 2, 0, 2, 4, 4, BOTH, ['CSEN202', 'CSEN301']],
  ['ELCT401', 'Electric Circuits II', 2, 2, 2, 6, 4, BOTH, ['ELCT301']],
  ['COMM401', 'Signal and System Theory', 2, 2, 2, 6, 4, BOTH, ['MATH103']],
  // Semester 5
  ['MATH501', 'Mathematics V (Discrete Math)', 2, 2, 0, 4, 5, BOTH, []],
  ['DMET501', 'Introduction to Media Engineering', 2, 2, 0, 4, 5, BOTH, ['CSEN202']],
  ['CSEN501', 'Data Base I', 2, 2, 2, 6, 5, BOTH, []],
  ['CSEN503', 'Introduction to Communication Networks', 2, 2, 0, 4, 5, BOTH, ['CSEN301']],
  ['CSEN605', 'Digital System Design', 2, 2, 0, 4, 5, BOTH, []],
  ['CSEN502', 'Theory of Computation', 4, 2, 0, 6, 5, CS, ['CSEN202']],
  // Computer Graphics: semester 5 for DMET, semester 7 for CSEN (see SEMESTER_BY_MAJOR)
  ['DMET502', 'Computer Graphics', 2, 2, 2, 6, 5, BOTH, ['CSEN202', 'CSEN301']],
  // Semester 6
  ['CSEN601', 'Computer System Architecture', 2, 2, 2, 6, 6, BOTH, ['ELCT201', 'CSIS402']],
  ['CSEN602', 'Operating Systems', 2, 2, 0, 4, 6, BOTH, ['CSEN301']],
  ['MNGT601', 'Introduction to Management', 2, 0, 0, 2, 6, BOTH, []],
  ['DMET602', 'Network and Media lab', 2, 0, 2, 4, 6, BOTH, ['CSEN503']],
  ['CSEN603', 'Software Engineering', 2, 0, 2, 4, 6, CS, []],
  ['CSEN604', 'Data Bases II', 2, 0, 2, 4, 6, CS, ['CSEN501']],
  ['DMET601', 'Web Technologies and Usability', 2, 0, 2, 4, 6, DMET, ['CSEN202']],
  ['DMET603', 'Digital Signal Processing', 2, 2, 0, 4, 6, DMET, ['COMM401']],
  // Semester 7
  ['CSEN701', 'Embedded System Architecture', 3, 2, 0, 5, 7, BOTH, []],
  ['CSEN703', 'Analysis and Design of Algorithms', 2, 2, 0, 4, 7, CS, []],
  ['CSEN702', 'Microprocessors', 3, 2, 0, 5, 7, CS, ['CSEN601']],
  ['CSEN704', 'Advanced Computer Lab', 0, 0, 4, 4, 7, CS, []],
  ['DMET702', 'Visualization and Animation', 3, 2, 2, 7, 7, DMET, ['CSEN202', 'CSEN301', 'DMET502']],
  ['DMET703', 'Video and Audio Technology', 2, 2, 0, 4, 7, DMET, ['DMET603']],
  ['DMET704', 'Multimedia & Networking', 2, 2, 0, 4, 7, DMET, ['CSEN503']],
  ['DMET706', 'Advanced Media Lab', 0, 0, 4, 4, 7, DMET, []],
  // Semester 8 = bachelor project (no courses in the curriculum sheet)
  // Semester 9
  ['DMET901', 'Computer Vision', 2, 2, 0, 4, 9, BOTH, ['DMET502']],
  ['CSEN901', 'Artificial Intelligence', 2, 2, 0, 4, 9, CS, ['CSEN301']],
  ['CSEN903', 'Advanced Computer Lab', 0, 0, 4, 4, 9, CS, []],
  ['DMET902', 'Advanced Video Processing', 2, 2, 0, 4, 9, DMET, ['DMET603', 'DMET703']],
  ['DMET904', 'Advanced Media Lab', 0, 0, 4, 4, 9, DMET, []],
  // Semester 10
  ['HUMA1001', 'Project Management', 2, 2, 0, 4, 10, BOTH, [], 'huma'],
  ['CSEN1001', 'Computer and Network Security', 2, 2, 0, 4, 10, CS, []],
  ['CSEN1002', 'Advanced Computer Lab', 0, 0, 4, 4, 10, CS, []],
  ['CSEN1003', 'Compiler', 2, 2, 0, 4, 10, CS, ['CSEN502']],
  ['DMET1001', 'Image Processing', 2, 2, 0, 4, 10, DMET, ['DMET603']],
  ['DMET1002', 'Advanced Media Lab', 0, 0, 4, 4, 10, DMET, []],
  ['DMET1003', 'Audio and Acoustics', 2, 2, 0, 4, 10, DMET, ['DMET603', 'COMM401']],
  // English and German courses (semesters 1-4), offered every winter and spring
  ['AS102', 'English for Academic Pruposes', 2, 0, 0, 2, 1, BOTH, [], 'huma'],
  ['SM101', 'Scientific Methods', 2, 0, 0, 2, 1, BOTH, [], 'huma'],
  ['CPS402', 'Communication and Presentation Skills', 2, 0, 0, 2, 4, BOTH, [], 'huma'],
  ['RPW401', 'Research Paper Writing', 2, 0, 0, 2, 4, BOTH, [], 'huma'],
  ['DE101', 'German 1', 2, 2, 0, 4, 1, BOTH, [], 'huma'],
  ['DE202', 'German 2', 2, 2, 0, 4, 2, BOTH, [], 'huma'],
  ['DE303', 'German 3', 2, 2, 0, 4, 3, BOTH, [], 'huma'],
  ['DE404', 'German 4', 2, 2, 0, 4, 4, BOTH, [], 'huma']
];

// 10 electives: five CSEN and five DMET, split across semesters 9 and 10.
// CSEN electives are open to both majors; DMET electives are DMET-only.
const ELECTIVES = [
  ['CSEN905', 'Machine Learning', ['MATH401', 'CSEN301'], 9, BOTH],
  ['CSEN907', 'Cloud Computing', ['CSEN503'], 9, BOTH],
  ['CSEN909', 'Natural Language Processing', ['CSEN301'], 9, BOTH],
  ['DMET905', 'Game Design and Development', ['DMET502'], 9, DMET],
  ['DMET907', 'Augmented and Virtual Reality', ['DMET502'], 9, DMET],
  ['CSEN1004', 'Distributed Systems', ['CSEN602'], 10, BOTH],
  ['CSEN1005', 'Mobile Application Development', ['CSEN202'], 10, BOTH],
  ['DMET1004', 'Human-Computer Interaction', [], 10, DMET],
  ['DMET1005', '3D Modeling and Rendering', ['DMET502'], 10, DMET],
  ['DMET1006', 'Speech Processing', ['DMET603'], 10, DMET]
].map(([code, name, prereqs, semester, majors]) => [code, name, 2, 2, 0, 4, semester, majors, prereqs, 'elective']);

// Rename the old tenth-semester elective codes in place. Semester-nine codes
// retain their original 90X form.
const LEGACY_ELECTIVE_CODE_BY_CODE = {
  'CSEN1004': 'CSEN911', 'CSEN1005': 'CSEN913',
  'DMET1004': 'DMET909', 'DMET1005': 'DMET911', 'DMET1006': 'DMET913'
};

// Exact no-space rows from an older imported catalogue that are not in the
// curriculum workbook. Keep this list narrow so legitimate additions survive.
const OBSOLETE_IMPORTED_COURSES = [
  ['CSEN201', 'Programming II'], ['CSEN202', 'Data Structures'],
  ['CSEN301', 'Artificial Intelligence'], ['CSEN302', 'Machine Learning'],
  ['CSEN401', 'Advanced AI'], ['DMET210', 'Digital Media Fundamentals'],
  ['DMET320', 'Digital Media Systems'], ['CSEN410', 'Web Engineering'],
  ['DMET420', 'Interactive Media Design'], ['HUMA201', 'German Language II'],
  ['HUMA202', 'English Communication'], ['CSEN601', 'Cloud Computing'],
  ['CSEN602', 'Software Testing'], ['CSEN603', 'Distributed Systems'],
  ['DMET501', 'Digital Media Production'], ['DMET502', 'Interactive Design'],
  ['HUMA301', 'German Language III'], ['HUMA302', 'Academic English']
];

const SEMESTER_BY_MAJOR = { 'DMET502': { DMET: 5, CSEN: 7 } };

const COURSE_DEFS = [...CURRICULUM, ...ELECTIVES].map(
  ([code, name, lec, tut, lab, creditHours, semester, majors, prerequisites, type = 'core']) => ({
    code, name, lec, tut, lab, creditHours, semester, majors, prerequisites, type
  })
);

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
  if (m.startsWith('CS') || m === 'MET') return 'CSEN';
  if (m.startsWith('DMET')) return 'DMET';
  return m;
}

const courseCodeKey = (code) => String(code).replace(/\s+/g, '').toUpperCase();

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
  const existingByCode = new Map(
    (await Course.find({})).map((course) => [courseCodeKey(course.code), course])
  );
  for (const def of COURSE_DEFS) {
    const codeKey = courseCodeKey(def.code);
    const legacyCodeKey = LEGACY_ELECTIVE_CODE_BY_CODE[def.code]
      ? courseCodeKey(LEGACY_ELECTIVE_CODE_BY_CODE[def.code])
      : null;
    const existing = existingByCode.get(codeKey) || (legacyCodeKey && existingByCode.get(legacyCodeKey));
    if (existing) {
      existing.code = def.code;
      existing.name = def.name;
      existing.creditHours = def.creditHours;
      existing.courseType = def.type;
      existing.facultyOrMajor = def.majors;
      existing.recommendedSemester = def.semester;
      existing.offeringSeasons = offeringSeasonsFor(def);
      await existing.save();
      if (legacyCodeKey) existingByCode.delete(legacyCodeKey);
      existingByCode.set(codeKey, existing);
      count('Course', false);
      continue;
    }
    const created = await Course.create({
      code: def.code,
      name: def.name,
      creditHours: def.creditHours,
      courseType: def.type,
      facultyOrMajor: def.majors,
      recommendedSemester: def.semester,
      offeringSeasons: offeringSeasonsFor(def),
      prerequisites: []
    });
    existingByCode.set(codeKey, created);
    count('Course', true);
  }

  // Resolve seed course codes case-insensitively so existing records can adopt the workbook's casing.
  const allCourses = await Course.find({}).select('_id code');
  const seedCodeKeys = new Set(COURSE_DEFS.map((def) => courseCodeKey(def.code)));
  const idByCode = new Map(allCourses
    .filter((course) => seedCodeKeys.has(courseCodeKey(course.code)))
    .map((course) => [courseCodeKey(course.code), course._id]));
  for (const def of COURSE_DEFS) {
    const courseId = idByCode.get(courseCodeKey(def.code));
    const prereqIds = def.prerequisites.map((p) => idByCode.get(courseCodeKey(p))).filter(Boolean);
    if (courseId) await Course.updateOne({ _id: courseId }, { $set: { prerequisites: prereqIds } });
  }
  return idByCode;
}

async function removeObsoleteImportedCourses() {
  const candidateCodes = OBSOLETE_IMPORTED_COURSES.map(([code]) => code);
  const found = await Course.find({ code: { $in: candidateCodes } }).select('_id code name');
  const expectedNames = new Map(OBSOLETE_IMPORTED_COURSES);
  const matches = found.filter((course) => expectedNames.get(course.code) === course.name);
  const ids = matches.map((course) => course._id);
  if (!ids.length) return;

  const [offerings, academicRecords, studentSchedules, outsidePrerequisites] = await Promise.all([
    CourseOffering.countDocuments({ course: { $in: ids } }),
    AcademicRecord.countDocuments({ 'courses.course': { $in: ids } }),
    StudentSchedule.countDocuments({ 'courses.course': { $in: ids } }),
    Course.countDocuments({ prerequisites: { $in: ids }, _id: { $nin: ids } })
  ]);
  if (offerings || academicRecords || studentSchedules || outsidePrerequisites) {
    throw new Error(
      `Refusing to remove obsolete imported courses: references found `
      + `(offerings=${offerings}, academicRecords=${academicRecords}, `
      + `studentSchedules=${studentSchedules}, outsidePrerequisites=${outsidePrerequisites}).`
    );
  }

  await Course.deleteMany({ _id: { $in: ids } });
  count('Obsolete imported course', true);
  console.log(`Removed ${ids.length} verified, unreferenced obsolete imported course rows.`);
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
    const courseId = idByCode.get(courseCodeKey(def.code));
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
    } else if (def.type === 'elective') {
      // Keep existing offering records attached to their courses, and align
      // elective eligibility with the current semester and major set.
      offering.eligibleGroups = def.majors.map((major) => ({ major, semester: semesterFor(def, major) }));
      await offering.save();
    }
    offeringByCode.set(def.code, offering);
  }
  return offeringByCode;
}

/** Offerings this term for a given major + semester. */
function offeringsFor(offeringByCode, major, semester) {
  return coursesForSemester(normalizeMajor(major), semester)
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
    const templateCourses = offeringsFor(offeringByCode, normalizeMajor(major), semester).map((offering) => ({
      offering: offering._id,
      selectedSlots: slotIdsForGroup(offering, '1')
    }));
    let template = await ScheduleTemplate.findOne(query);
    count('ScheduleTemplate', !template);
    if (!template) {
      template = await ScheduleTemplate.create({
        ...query,
        courses: templateCourses
      });
    } else if (!template.courses.length && templateCourses.length) {
      // Backfill only empty templates; keep existing user/custom schedules intact.
      template.courses = templateCourses;
      await template.save();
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
  const failed = new Map((history.failed ?? []).map((f) => [courseCodeKey(f.code), f.retake]));
  const unattended = new Set((history.unattended ?? []).map(courseCodeKey));
  const summer = new Set((history.summer ?? []).map(courseCodeKey));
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
      const course = idByCode.get(courseCodeKey(def.code));
      if (!course) continue;
      courseIndex += 1;
      const base = { course, creditHours: def.creditHours };

      if (k === s) {
        push(year, { ...base, status: 'current', season: CURRENT_TERM.season });
      } else if (unattended.has(courseCodeKey(def.code))) {
        push(year, { ...base, status: 'unattended', season });
      } else if (failed.has(courseCodeKey(def.code))) {
        const retake = failed.get(courseCodeKey(def.code));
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
        push(year, { ...base, status: 'completed', grade, season: summer.has(courseCodeKey(def.code)) ? 'summer' : season });
        completedHours += def.creditHours;
      }
    }
  }

  // Remaining courses (later semesters) go in the current year's record.
  const currentYear = yearLabel(s, s);
  for (let k = s + 1; k <= 10; k += 1) {
    for (const def of coursesForSemester(major, k)) {
      const course = idByCode.get(courseCodeKey(def.code));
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
  if (existing) {
    if (status !== 'processed' || existing.courses.length || !courses.length) return;
    existing.sourceTemplate = sourceTemplate ?? existing.sourceTemplate;
    existing.groupNumber = groupNumber;
    existing.status = status;
    existing.courses = courses;
    existing.processedAt = new Date();
    await existing.save();
  } else {
    await StudentSchedule.create({
      student: student._id,
      term: term._id,
      sourceTemplate,
      groupNumber,
      status,
      courses,
      processedAt: status === 'processed' ? new Date() : undefined
    });
  }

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
  // Processing a schedule must be done by staff (StudentSchedule rule), so the seeded processed
  // schedules are recorded as processed by the seeded Coordinator.
  setCurrentActor(coordinator);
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

/* Optional demo accounts (only with --demo); see demoData.js. Built with the same steps as the
 * seeded students above, so every rule (hours, schedules, seats) applies to them in the same way. */
async function seedDemo(term, idByCode, offeringByCode, templateByKey) {
  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);
  const coordinator = await User.findOne({ email: COORDINATOR.email });
  const advisor = await User.findOne({ email: DEMO_ADVISOR_EMAIL });
  if (!coordinator || !advisor) throw new Error('Run the normal seed first: the Coordinator and the demo advisor are missing.');
  setCurrentActor(coordinator);

  for (const [index, def] of DEMO_ADVISING_STUDENTS.entries()) {
    const onProbation = def.standing === 'Probation';
    const { years, completedHours } = buildAcademicHistory(50 + index, def.major, def.semester, onProbation, def.history, idByCode);
    const student = await findOrCreateUser({
      fullName: def.fullName, email: def.email, passwordHash, role: ROLES.ADVISING_STUDENT, isActive: true,
      student: {
        studentId: def.studentId, major: def.major, currentSemester: def.semester, academicStanding: def.standing,
        advisingReason: def.reason, gpa: def.gpa, completedHours, assignedAdvisor: advisor._id
      }
    });
    if (!student || student.role !== ROLES.ADVISING_STUDENT) continue;
    const active = await AdvisorAssignment.findOne({ student: student._id, unassignedAt: null });
    count('AdvisorAssignment', !active);
    if (!active) await AdvisorAssignment.create({ student: student._id, advisor: advisor._id, assignedBy: coordinator._id, assignedAt: new Date() });
    if (def.schedule !== 'none') {
      const group = index % 2 === 0 ? '1' : '2';
      await seedSchedule({
        student, term, status: def.schedule, groupNumber: group,
        courses: offeringsFor(offeringByCode, def.major, def.semester).map((offering) => ({ course: offering.course, offering: offering._id, slots: slotIdsForGroup(offering, group) }))
      });
    }
    for (const [academicYear, courses] of years) {
      const existing = await AcademicRecord.findOne({ student: student._id, academicYear });
      count('AcademicRecord', !existing);
      if (!existing) await AcademicRecord.create({ student: student._id, academicYear, courses });
    }
    if (def.wallet > 0) {
      const existing = await WalletTransaction.findOne({ student: student._id, description: 'Demo wallet top-up' });
      count('WalletTransaction', !existing);
      if (!existing) await WalletTransaction.create({ student: student._id, type: 'credit', amount: def.wallet, balanceAfter: def.wallet, description: 'Demo wallet top-up' });
    }
  }

  for (const def of DEMO_NORMAL_STUDENTS) {
    // Group 1 is the cohort's seeded template; the demo's own group is created (once) the same way.
    const query = { term: term._id, major: def.major, semester: def.semester, groupNumber: def.group };
    let template = def.group === '1' ? templateByKey.get(`${def.major}|${def.semester}`) ?? await ScheduleTemplate.findOne(query) : await ScheduleTemplate.findOne(query);
    count('ScheduleTemplate', !template);
    if (!template) {
      template = await ScheduleTemplate.create({
        ...query,
        courses: offeringsFor(offeringByCode, def.major, def.semester).map((offering) => ({ offering: offering._id, selectedSlots: slotIdsForGroup(offering, def.slotGroup ?? def.group) }))
      });
    }
    const student = await findOrCreateUser({
      fullName: def.fullName, email: def.email, passwordHash, role: ROLES.NORMAL_STUDENT, isActive: true,
      student: {
        studentId: def.studentId, major: def.major, currentSemester: def.semester, academicStanding: 'Good Academic Standing',
        gpa: def.gpa, completedHours: completedHoursUpTo(def.major, def.semester), standardScheduleTemplate: template._id
      }
    });
    if (!student || student.role !== ROLES.NORMAL_STUDENT) continue;
    await seedSchedule({
      student, term, status: 'processed', sourceTemplate: template._id, groupNumber: template.groupNumber,
      courses: template.courses.map((entry) => ({ course: offeringByCodeById(offeringByCode, entry.offering)?.course, offering: entry.offering, slots: entry.selectedSlots })).filter((entry) => entry.course)
    });
  }
}

/* Optional evaluation accounts for Shahd's requirements (only with --eval); see evalData.js.
   Built like the demo accounts above. Only accounts listed in evalData.js are created or changed. */
async function seedEval(term, idByCode, offeringByCode) {
  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);
  const coordinator = await User.findOne({ email: COORDINATOR.email });
  const advisor = await User.findOne({ email: EVAL_ADVISOR_EMAIL });
  if (!coordinator || !advisor) throw new Error('Run the normal seed first: the Coordinator and the evaluation advisor are missing.');
  setCurrentActor(coordinator);

  for (const [index, def] of EVAL_STUDENTS.entries()) {
    const onProbation = def.standing === 'Probation';
    // The catalogue uses the major code (CSEN), like the main seed's academic records.
    const { years, completedHours } = buildAcademicHistory(70 + index, normalizeMajor(def.major), def.semester, onProbation, def.history, idByCode);
    const student = await findOrCreateUser({
      fullName: def.fullName, email: def.email, passwordHash, role: ROLES.ADVISING_STUDENT, isActive: true,
      student: {
        studentId: def.studentId, major: def.major, currentSemester: def.semester, academicStanding: def.standing,
        advisingReason: def.reason, gpa: def.gpa, completedHours, assignedAdvisor: advisor._id
      }
    });
    if (!student || student.role !== ROLES.ADVISING_STUDENT) continue;
    const active = await AdvisorAssignment.findOne({ student: student._id, unassignedAt: null });
    count('AdvisorAssignment', !active);
    if (!active) await AdvisorAssignment.create({ student: student._id, advisor: advisor._id, assignedBy: coordinator._id, assignedAt: new Date() });
    for (const [academicYear, courses] of years) {
      const existing = await AcademicRecord.findOne({ student: student._id, academicYear });
      count('AcademicRecord', !existing);
      if (!existing) await AcademicRecord.create({ student: student._id, academicYear, courses });
    }
    if (def.wallet > 0) {
      const existing = await WalletTransaction.findOne({ student: student._id, description: 'Evaluation wallet top-up' });
      count('WalletTransaction', !existing);
      if (!existing) await WalletTransaction.create({ student: student._id, type: 'credit', amount: def.wallet, balanceAfter: def.wallet, description: 'Evaluation wallet top-up' });
    }
    if (def.schedule === 'none') continue;
    const courses = offeringsFor(offeringByCode, def.major, def.semester)
      .map((offering) => ({ course: offering.course, offering: offering._id, slots: slotIdsForGroup(offering, '1') }));
    await seedSchedule({ student, term, status: def.schedule, groupNumber: '1', courses });
    const schedule = await StudentSchedule.findOne({ student: student._id, term: term._id });

    if (def.preferences) {
      const existing = await SchedulingPreference.findOne({ student: student._id, term: term._id });
      count('SchedulingPreference', !existing);
      if (!existing) await SchedulingPreference.create({ student: student._id, term: term._id, ...EVAL_PREFERENCES });
    }
    // A Pending slot-change request for the first slot of the first course (the student's
    // request window may be closed, so it is added here instead of through the form).
    if (def.slotChange && schedule?.courses.length) {
      const existing = await SlotChangeRequest.findOne({ student: student._id, status: 'pending' });
      count('SlotChangeRequest', !existing);
      if (!existing) {
        const entry = schedule.courses[0];
        const offering = await CourseOffering.findById(entry.offering).lean();
        const slot = offering?.slots.find((item) => String(item._id) === String(entry.slots[0]));
        if (slot) {
          await SlotChangeRequest.create({
            student: student._id, schedule: schedule._id, term: term._id, course: entry.course, offering: entry.offering,
            componentType: slot.type,
            currentSlot: { slotId: slot._id, type: slot.type, groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room },
            preferenceNote: 'Could I move to a Wednesday group? I work on Sundays.'
          });
        }
      }
    }
    // A pending mandatory-course removal request from the Advisor, waiting for the Coordinator.
    if (def.removal) {
      const course = await Course.findOne({ code: 'CSEN301' }).select('_id').lean();
      const existing = course && await MandatoryCourseRemoval.findOne({ student: student._id, status: 'pending' });
      count('MandatoryCourseRemoval', Boolean(course) && !existing);
      if (course && !existing) {
        await MandatoryCourseRemoval.create({ student: student._id, course: course._id, requestedBy: advisor._id, reason: 'The student has more than 157 completed hours, so this course can be deferred.' });
      }
    }
  }
}

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is missing. Run this from the server folder so server/.env is loaded.');
  }
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || process.env.DB_NAME || 'nova' });
  console.log(`Connected to database "${mongoose.connection.name}". Synchronizing seeded catalogue data...\n`);

  await removeObsoleteImportedCourses();
  const idByCode = await seedCourses();
  const term = await seedTerm();
  const offeringByCode = await seedOfferings(term, idByCode);
  const templateByKey = await seedTemplates(term, offeringByCode);
  // Run inside a request context so the Coordinator can be set as the acting staff member.
  await new Promise((resolve, reject) => {
    requestContext(null, null, () => seedUsersAndWorkflow(term, idByCode, offeringByCode, templateByKey)
      .then(() => (process.argv.includes('--demo') ? seedDemo(term, idByCode, offeringByCode, templateByKey) : null))
      .then(() => (process.argv.includes('--eval') ? seedEval(term, idByCode, offeringByCode) : null))
      .then(resolve, reject));
  });
  await seedExtras(term);

  const capacityReconciliation = await reconcileScheduleCapacity();
  console.log(`Reconciled capacity for ${capacityReconciliation.checkedSlots} slots across ${capacityReconciliation.checkedSchedules} schedules.`);

  console.log('Summary (created / already existed):');
  console.table(stats);

  console.log(`\nAll seeded accounts use the password: ${SEED_PASSWORD}`);
  if (process.argv.includes('--demo')) {
    console.log('Demo accounts (same password):');
    console.table([...DEMO_ADVISING_STUDENTS, ...DEMO_NORMAL_STUDENTS].map((s) => ({ name: s.fullName, email: s.email, id: s.studentId })));
  }
  if (process.argv.includes('--eval')) {
    console.log('Evaluation accounts (same password). Next, with the server running: npm run seed:eval:flows');
    console.table(EVAL_STUDENTS.map((s) => ({ id: s.studentId, email: s.email, case: s.case })));
  }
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
