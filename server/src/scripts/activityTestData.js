// Sample schedule activity history (processing and reopening entries) for trying out Req 123-126 locally.
// Every entry has a fixed ID starting with "acacacacacac", so the remove script deletes exactly these and nothing else.

export const ACTIVITY_TEST_ID_PREFIX = 'acacacacacac';

export function activityTestId(index) {
  return `${ACTIVITY_TEST_ID_PREFIX}${String(index).padStart(12, '0')}`;
}

// studentIndex picks one of the existing advising students; staff is 'coordinator' or an advisor index.
export const sampleActivities = [
  { studentIndex: 0, action: 'processed', staff: 'coordinator', at: '2026-09-14T09:15:00Z' },
  { studentIndex: 1, action: 'processed', staff: 0, at: '2026-09-15T11:40:00Z' },
  { studentIndex: 0, action: 'reopened', staff: 'coordinator', at: '2026-09-20T08:05:00Z', reason: 'Student failed MATH 203 in the summer makeup, so the schedule needs a repeated course.' },
  { studentIndex: 0, action: 'processed', staff: 'coordinator', at: '2026-09-22T13:30:00Z' },
  { studentIndex: 2, action: 'processed', staff: 1, at: '2026-09-28T10:00:00Z' },
  { studentIndex: 3, action: 'processed', staff: 2, at: '2026-10-02T12:20:00Z' },
  { studentIndex: 1, action: 'reopened', staff: 0, at: '2026-10-05T09:45:00Z', reason: 'Lab clash with CSEN 401, tutorial group 3 moved to Sunday.' },
  { studentIndex: 1, action: 'processed', staff: 0, at: '2026-10-07T14:10:00Z' },
  { studentIndex: 4, action: 'processed', staff: 'coordinator', at: '2026-10-12T08:30:00Z' },
  { studentIndex: 5, action: 'processed', staff: 3, at: '2026-10-19T15:00:00Z' },
  { studentIndex: 3, action: 'reopened', staff: 'coordinator', at: '2026-10-26T10:25:00Z', reason: 'Approved extra credit hours were added after processing.' },
  { studentIndex: 6, action: 'processed', staff: 1, at: '2026-11-02T09:00:00Z' },
  { studentIndex: 2, action: 'reopened', staff: 1, at: '2026-11-08T11:15:00Z', reason: 'Student asked to "drop" an elective, approved by the coordinator.' },
  { studentIndex: 7, action: 'processed', staff: 'coordinator', at: '2026-11-12T16:45:00Z' }
];
