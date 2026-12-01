// Evaluation accounts for Shahd's requirements (Reqs 50-53, 57, 58, 81, 82, 101, 102, 124-127),
// so every case can be shown live without touching anyone else's data.
//   Create:  npm run seed:eval          (adds missing accounts, schedules and requests; safe to run again)
//   Then:    npm run seed:eval:flows    (server running: makes the extra-hours payments through the real API)
//   Remove:  npm run seed:eval:remove
// Every account uses the seed password (Nova@2026), an email starting with "eval." and a 94-XXXX
// student ID, so it never collides with real, seeded, demo or teammates' test accounts.

// All of them are advised by this seeded Advisor, so "My assigned students" shows them.
export const EVAL_ADVISOR_EMAIL = 'advisor2.nova@guc.edu.eg';

// Same academic profile as the payment demo (CS semester 5): a 4- or 5-hour course fits as extra hours.
const profile = { major: 'CS', semester: 5, standing: 'Good Academic Standing', gpa: 2.3, history: { failed: [{ code: 'CSEN301', retake: 'first_makeup' }] } };

// schedule: 'ready_for_student_review' | 'processed' | 'draft' | 'none'
// case: what the account is for (shown in the seed's summary table).
export const EVAL_STUDENTS = [
  { ...profile, fullName: 'Eval Ready Valid', email: 'eval.ready@student.guc.edu.eg', studentId: '94-1001', reason: 'Failed a core course', schedule: 'ready_for_student_review', preferences: true,
    case: 'Req 81: process live (no blockers). Req 82: then reopen it. Req 58: has preferences.' },
  { ...profile, fullName: 'Eval Slot Change', email: 'eval.slotchange@student.guc.edu.eg', studentId: '94-1002', reason: 'Academic probation', schedule: 'ready_for_student_review', slotChange: true,
    case: 'Req 81: blocked by a Pending slot-change request. Req 52: "Slot change".' },
  { ...profile, fullName: 'Eval Unpaid Extra Hours', email: 'eval.unpaid@student.guc.edu.eg', studentId: '94-1003', reason: 'Transfer student', schedule: 'ready_for_student_review',
    case: 'Req 81: blocked until the student pays or defers extra hours. Req 52: "Extra hours". (flows)' },
  { ...profile, fullName: 'Eval Processed', email: 'eval.processed@student.guc.edu.eg', studentId: '94-1004', reason: 'Returning from leave', schedule: 'processed',
    case: 'Req 82: reopen live with a reason; the student no longer sees it.' },
  { ...profile, fullName: 'Eval Wallet Refund', email: 'eval.refund@student.guc.edu.eg', studentId: '94-1005', reason: 'Failed a core course', schedule: 'draft', wallet: 10000,
    case: 'Req 102: Paid by wallet, refund live (draft schedule). (flows)' },
  { ...profile, fullName: 'Eval Deferred Charge', email: 'eval.deferred@student.guc.edu.eg', studentId: '94-1006', reason: 'Academic probation', schedule: 'draft',
    case: 'Req 102: Outstanding deferred charge, cancel live (wallet not credited). (flows)' },
  { ...profile, fullName: 'Eval Card Payer', email: 'eval.card@student.guc.edu.eg', studentId: '94-1007', reason: 'Transfer student', schedule: 'processed',
    case: 'Req 101: Failed + Paid card attempts. Req 102: processed schedule says "Reopen it first". (flows)' },
  { ...profile, fullName: 'Eval Already Refunded', email: 'eval.refunded@student.guc.edu.eg', studentId: '94-1008', reason: 'Returning from leave', schedule: 'draft', wallet: 10000,
    case: 'Req 102: already Refunded, cannot be refunded twice. (flows)' },
  { ...profile, fullName: 'Eval Course Removal', email: 'eval.removal@student.guc.edu.eg', studentId: '94-1009', reason: 'Academic probation', schedule: 'draft', removal: true,
    case: 'Req 52: "Mandatory-course removal" pending.' },
  { ...profile, fullName: 'Eval No Schedule', email: 'eval.noschedule@student.guc.edu.eg', studentId: '94-1010', reason: 'Transfer student', schedule: 'none',
    case: 'Req 50/52: "Not Started" status. Req 58: no preferences submitted.' }
];

// Preferences for the accounts marked preferences: true (Req 58 view; Req 57 needs an open advising deadline).
export const EVAL_PREFERENCES = {
  preferences: [
    { kind: 'day_off', value: 'thursday', priority: 1 },
    { kind: 'preferred_time', value: '08:15-13:15', priority: 2 },
    { kind: 'avoided_day', value: 'saturday', priority: 3 },
    { kind: 'preferred_group', value: 'T12', priority: 4 }
  ],
  note: 'I work part-time on Thursdays.'
};

export const evalEmails = EVAL_STUDENTS.map((student) => student.email);
