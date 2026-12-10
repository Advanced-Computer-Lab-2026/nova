import AdvisingAppointment from '../models/AdvisingAppointment.js';
import StudyGroup from '../models/StudyGroup.js';
import '../models/Course.js';
import { findCurrentSchedule } from './scheduleViewService.js';
import { addDays, campusToday, dayOf, fromMinutes, rangesOverlap, toMinutes, weekdayOf } from '../utils/campusTime.js';

const DAY_START = '08:00';
const DAY_END = '20:00';
const slotTypeLabel = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

// The weekly class sessions on the user's current schedule (empty for users without one).
export async function weeklyClassBlocks(userId) {
  const schedule = await findCurrentSchedule(userId);
  if (!schedule) return { schedule: null, term: null, blocks: [] };
  const blocks = [];
  schedule.courses.forEach((entry) => {
    const assigned = new Set((entry.slots ?? []).map(String));
    (entry.offering?.slots ?? []).forEach((slot) => {
      if (!assigned.has(String(slot._id))) return;
      blocks.push({
        kind: 'class',
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        label: `${entry.course?.code ?? 'Course'} ${slotTypeLabel[slot.type] ?? slot.type} (group ${slot.groupNumber})`
      });
    });
  });
  return { schedule, term: schedule.term, blocks };
}

// Study sessions the user attends and advising meetings they are booked into, between two dates.
export async function datedCommitments(userId, fromDate, toDate, { excludeStudyGroup } = {}) {
  const [groups, meetings] = await Promise.all([
    StudyGroup.find({
      date: { $gte: fromDate, $lte: toDate },
      members: { $elemMatch: { user: userId, attending: true } },
      ...(excludeStudyGroup ? { _id: { $ne: excludeStudyGroup } } : {})
    }).populate('course', 'code').lean(),
    AdvisingAppointment.find({
      status: 'booked',
      date: { $gte: fromDate, $lte: toDate },
      $or: [{ student: userId }, { advisor: userId }]
    }).populate('advisor student', 'fullName').lean()
  ]);
  return [
    ...groups.map((group) => ({
      kind: 'study_session', date: group.date, startTime: group.startTime, endTime: group.endTime,
      label: `Study session: ${group.course?.code ?? 'course'} at ${group.location}`, studyGroupId: group._id
    })),
    ...meetings.map((meeting) => ({
      kind: 'advising_meeting', date: meeting.date, startTime: meeting.startTime, endTime: meeting.endTime,
      label: String(meeting.student?._id) === String(userId)
        ? `Advising meeting with ${meeting.advisor?.fullName ?? 'your advisor'}`
        : `Advising meeting with ${meeting.student?.fullName ?? 'a student'}`
    }))
  ];
}

const termCovers = (term, date) => {
  if (!term?.startDate || !term?.endDate) return true;
  return dayOf(term.startDate) <= date && date <= dayOf(term.endDate);
};

// Everything on the user's personal schedule that overlaps a date and time range.
export async function findClashes(userId, { date, startTime, endTime, excludeStudyGroup }) {
  const [{ term, blocks }, commitments] = await Promise.all([
    weeklyClassBlocks(userId),
    datedCommitments(userId, date, date, { excludeStudyGroup })
  ]);
  const weekday = weekdayOf(date);
  const classClashes = termCovers(term, date)
    ? blocks.filter((block) => block.day.toLowerCase() === weekday.toLowerCase() && rangesOverlap(block.startTime, block.endTime, startTime, endTime))
    : [];
  const datedClashes = commitments.filter((item) => rangesOverlap(item.startTime, item.endTime, startTime, endTime));
  return [...classClashes, ...datedClashes].map((item) => ({
    kind: item.kind, label: item.label, startTime: item.startTime, endTime: item.endTime
  }));
}

function mergeRanges(ranges) {
  const sorted = ranges
    .map(([start, end]) => [Math.max(start, toMinutes(DAY_START)), Math.min(end, toMinutes(DAY_END))])
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0]);
  const merged = [];
  sorted.forEach((range) => {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  });
  return merged;
}

// Feature 2.5: the next seven days as busy and free times between 08:00 and 20:00, with no
// course, appointment or study-group details (only the times).
export async function weeklyAvailability(userId) {
  const today = campusToday();
  const lastDay = addDays(today, 6);
  const [{ term, blocks }, commitments] = await Promise.all([
    weeklyClassBlocks(userId),
    datedCommitments(userId, today, lastDay)
  ]);
  const days = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(today, offset);
    const weekday = weekdayOf(date);
    const ranges = [
      ...(termCovers(term, date) ? blocks.filter((block) => block.day.toLowerCase() === weekday.toLowerCase()) : []),
      ...commitments.filter((item) => item.date === date)
    ].map((item) => [toMinutes(item.startTime), toMinutes(item.endTime)]);
    const busy = mergeRanges(ranges);
    const free = [];
    let cursor = toMinutes(DAY_START);
    busy.forEach(([start, end]) => { if (start > cursor) free.push([cursor, start]); cursor = Math.max(cursor, end); });
    if (cursor < toMinutes(DAY_END)) free.push([cursor, toMinutes(DAY_END)]);
    const asTimes = ([start, end]) => ({ startTime: fromMinutes(start), endTime: fromMinutes(end) });
    days.push({ date, day: weekday, busy: busy.map(asTimes), free: free.map(asTimes) });
  }
  return { from: today, to: lastDay, dayStart: DAY_START, dayEnd: DAY_END, days };
}
