// The test accounts used by seedAdvisorTestData.js and removed by removeAdvisorTestData.js.
// Every test email starts with "test." so it never collides with real or teammates' accounts.

export const TEST_PASSWORD = 'Test1234!';

export const advisors = [
  { fullName: 'Dr. Mona Adel', email: 'test.mona.adel@guc.edu.eg' },
  { fullName: 'Dr. Omar Fathy', email: 'test.omar.fathy@guc.edu.eg' }
];

// Test students use the 98-XXXX ID range so they do not clash with real students.
// The workflow status and blocking step are calculated from the student's schedule and advisor
// (see services/workflowStatusService.js), so each test student gets a schedule in that status,
// or none (null) to show "Not Started".
// [studentId, fullName, major, semester, standing, advisingReason, schedule status, pendingRequestType, advisor index or null]
export const students = [
  ['98-1001', 'Ali Hassan', 'CS', 5, 'Probation', 'probation', 'draft', 'extra_hours', 0],
  ['98-1002', 'Sara Mahmoud', 'CS', 7, 'Good Academic Standing', 'failed_courses', 'ready_for_student_review', null, 0],
  ['98-1003', 'Youssef Ibrahim', 'DMET', 5, 'Probation', 'probation', null, null, 0],
  ['98-1004', 'Nour Samy', 'DMET', 3, 'Good Academic Standing', 'transfer', 'processed', null, 1],
  ['98-1005', 'Karim Tarek', 'CS', 8, 'Good Academic Standing', 'bachelor_project', 'draft', 'course_removal', 1],
  ['98-1006', 'Laila Hany', 'CS', 6, 'Probation', 'probation', null, 'extra_hours', 1],
  ['98-2007', 'Mostafa Ehab', 'DMET', 4, 'Good Academic Standing', 'failed_courses', 'processed', null, 0],
  ['98-2008', 'Hana Sherif', 'CS', 4, 'Probation', 'probation', 'ready_for_student_review', null, 1],
  ['98-2009', 'Adham Walid', 'DMET', 2, 'Good Academic Standing', 'transfer', null, null, null],
  ['98-2010', 'Farida Nabil', 'CS', 6, 'Good Academic Standing', 'failed_courses', null, 'exit_exam', null]
];

export const coordinator = { fullName: 'Test Coordinator', email: 'test.coordinator@guc.edu.eg' };

// Sample preferences for the first two students; the rest have none so the "not submitted" case can be seen.
export const samplePreferences = {
  '98-1001': {
    preferences: [
      { kind: 'day_off', value: 'thursday', priority: 1 },
      { kind: 'avoided_time', value: '08:15-10:00', priority: 2 },
      { kind: 'preferred_group', value: 'T12', priority: 3 }
    ],
    note: 'I work part-time on Thursdays.'
  },
  '98-1002': {
    preferences: [
      { kind: 'preferred_day', value: 'sunday', priority: 1 },
      { kind: 'preferred_time', value: '10:00-14:00', priority: 2 }
    ],
    note: ''
  }
};

export function studentEmail(fullName) {
  return `test.${fullName.toLowerCase().replace(' ', '.')}@student.guc.edu.eg`;
}

export const testEmails = [
  ...advisors.map(advisor => advisor.email),
  coordinator.email,
  ...students.map(([, fullName]) => studentEmail(fullName))
];
