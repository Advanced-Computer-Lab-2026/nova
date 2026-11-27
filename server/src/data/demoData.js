// Demo accounts for testing Reqs 90-100 (extra-hours payments) and 35-39 / 74-80 (swaps, drafts)
// on the shared database without touching anyone else's data.
//   Create:  node src/data/seed.js --demo        (safe to run again: only missing records are added)
//   Remove:  node src/scripts/removeDemoData.js
// Every demo account uses the seed password (Nova@2026), an email starting with "demo." and a
// 95-XXXX student ID, so it never collides with real, seeded or teammates' test accounts.

// Advising students. "like" copies the academic profile of a seeded student so the hour rules
// behave the same way (CS semester 5 like Ziad: a 4- or 5-hour course fits as extra hours).
// schedule: 'processed' | 'draft' | 'none'. wallet: starting wallet balance (EGP).
export const DEMO_ADVISING_STUDENTS = [
  { fullName: 'Demo Wallet Payer', email: 'demo.wallet@student.guc.edu.eg', studentId: '95-1001', major: 'CS', semester: 5, standing: 'Good Academic Standing', gpa: 2.3, reason: 'Failed a core course', schedule: 'processed', wallet: 10000, history: { failed: [{ code: 'CSEN301', retake: 'first_makeup' }] } },
  { fullName: 'Demo Card Payer', email: 'demo.card@student.guc.edu.eg', studentId: '95-1002', major: 'CS', semester: 5, standing: 'Good Academic Standing', gpa: 2.3, reason: 'Failed a core course', schedule: 'processed', wallet: 0, history: { failed: [{ code: 'CSEN301', retake: 'first_makeup' }] } },
  { fullName: 'Demo Installment', email: 'demo.installment@student.guc.edu.eg', studentId: '95-1003', major: 'CS', semester: 5, standing: 'Good Academic Standing', gpa: 2.3, reason: 'Failed a core course', schedule: 'processed', wallet: 0, history: { failed: [{ code: 'CSEN301', retake: 'first_makeup' }] } },
  { fullName: 'Demo New Draft', email: 'demo.newdraft@student.guc.edu.eg', studentId: '95-1004', major: 'DMET', semester: 3, standing: 'Good Academic Standing', gpa: 2.7, reason: 'Transfer student', schedule: 'none', wallet: 0, history: {} },
  { fullName: 'Demo Draft Issues', email: 'demo.draftissues@student.guc.edu.eg', studentId: '95-1005', major: 'DMET', semester: 5, standing: 'Probation', gpa: 3.9, reason: 'Academic probation', schedule: 'draft', wallet: 0, history: { failed: [{ code: 'MATH203', retake: null }], unattended: ['ELCT301'] } }
];

// Normal students for whole-schedule swaps: two with exactly the same CS semester 3 courses, one in
// group 1 and one in the demo's own group 9 (tutorial and lab group 2, every weekly session, so the
// swap really changes the timetable and does not depend on teammates' templates), and one DMET
// student with different courses (must not see their requests). slotGroup: the tutorial/lab group.
export const DEMO_NORMAL_STUDENTS = [
  { fullName: 'Demo Swap Requester', email: 'demo.swap1@student.guc.edu.eg', studentId: '95-2001', major: 'CS', semester: 3, gpa: 2.0, group: '1' },
  { fullName: 'Demo Swap Partner', email: 'demo.swap2@student.guc.edu.eg', studentId: '95-2002', major: 'CS', semester: 3, gpa: 2.1, group: '9', slotGroup: '2' },
  { fullName: 'Demo Other Courses', email: 'demo.swap3@student.guc.edu.eg', studentId: '95-2003', major: 'DMET', semester: 5, gpa: 2.4, group: '1' }
];

// The seeded advisor who advises every demo advising student.
export const DEMO_ADVISOR_EMAIL = 'meriam.khalifa@guc.edu.eg';

export const demoEmails = [...DEMO_ADVISING_STUDENTS, ...DEMO_NORMAL_STUDENTS].map((student) => student.email);
