import mongoose from 'mongoose';
import StudyGroup from '../models/StudyGroup.js';
import '../models/Course.js';
import { findCurrentSchedule } from '../services/scheduleViewService.js';
import { findClashes } from '../services/personalCalendarService.js';
import { campusNowTime, campusToday, dayOf, isValidDate, isValidTime, toMinutes } from '../utils/campusTime.js';

const isId = (value) => mongoose.Types.ObjectId.isValid(value) && String(new mongoose.Types.ObjectId(value)) === String(value);
const sameId = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);

// The courses the student takes this semester: the courses on their current schedule.
async function currentEnrollment(studentId) {
  const schedule = await findCurrentSchedule(studentId);
  if (!schedule) return { term: null, courses: [] };
  const courses = schedule.courses.filter((entry) => entry.course).map((entry) => ({
    id: entry.course._id, code: entry.course.code, name: entry.course.name, creditHours: entry.course.creditHours
  }));
  return { term: schedule.term, courses };
}

const hasStarted = (group) => {
  const today = campusToday();
  return group.date < today || (group.date === today && group.startTime <= campusNowTime());
};

function shapeGroup(group, viewerId) {
  const membership = group.members.find((member) => sameId(member.user, viewerId));
  return {
    id: group._id,
    title: group.title,
    course: group.course ? { id: group.course._id, code: group.course.code, name: group.course.name } : null,
    location: group.location,
    date: group.date,
    startTime: group.startTime,
    endTime: group.endTime,
    organizer: group.organizer ? { id: group.organizer._id, fullName: group.organizer.fullName } : null,
    isOrganizer: sameId(group.organizer, viewerId),
    memberCount: group.members.length,
    attendingCount: group.members.filter((member) => member.attending).length,
    membership: membership ? { attending: membership.attending, joinedAt: membership.joinedAt } : null,
    started: hasStarted(group)
  };
}

function validateMeeting({ location, date, startTime, endTime }) {
  const errors = {};
  if (!String(location ?? '').trim()) errors.location = 'Enter where the group meets.';
  else if (String(location).trim().length > 120) errors.location = 'Keep the location under 120 characters.';
  if (!isValidDate(date)) errors.date = 'Choose a valid date.';
  else if (date < campusToday()) errors.date = 'The meeting cannot be in the past.';
  if (!isValidTime(startTime)) errors.startTime = 'Choose a start time.';
  if (!isValidTime(endTime)) errors.endTime = 'Choose an end time.';
  if (!errors.startTime && !errors.endTime && toMinutes(endTime) <= toMinutes(startTime)) errors.endTime = 'The end time must be after the start time.';
  if (!errors.date && !errors.startTime && date === campusToday() && startTime <= campusNowTime()) errors.startTime = 'This time has already passed today.';
  return errors;
}

const populateGroup = (query) => query.populate('course', 'code name').populate('organizer', 'fullName');

// Courses the student can create or browse groups for.
export async function getMyStudyCourses(req, res) {
  const { term, courses } = await currentEnrollment(req.user._id);
  return res.json({ term: term ? { id: term._id, season: term.season, academicYear: term.academicYear } : null, courses });
}

// 3.2 Upcoming groups for the student's current courses.
export async function listStudyGroups(req, res) {
  const { term, courses } = await currentEnrollment(req.user._id);
  if (!term || courses.length === 0) return res.json({ groups: [], courses });
  const courseIds = courses.map((course) => course.id);
  const filterCourse = req.query.courseId && isId(req.query.courseId) ? [req.query.courseId] : courseIds;
  const groups = await populateGroup(StudyGroup.find({
    term: term._id,
    course: { $in: filterCourse.filter((id) => courseIds.some((own) => sameId(own, id))) },
    date: { $gte: campusToday() }
  }).sort({ date: 1, startTime: 1 })).lean();
  return res.json({ groups: groups.map((group) => shapeGroup(group, req.user._id)), courses });
}

// The sessions on my personal schedule (groups I attend), upcoming first.
export async function listMySessions(req, res) {
  const groups = await populateGroup(StudyGroup.find({ 'members.user': req.user._id, date: { $gte: campusToday() } }).sort({ date: 1, startTime: 1 })).lean();
  const shaped = groups.map((group) => shapeGroup(group, req.user._id));
  return res.json({ planned: shaped.filter((group) => group.membership?.attending), skipped: shaped.filter((group) => group.membership && !group.membership.attending) });
}

// 3.1 Create a group for one of my courses this semester. The organizer joins it; the session is
// added to their schedule when free, otherwise they stay a member with the session skipped.
export async function createStudyGroup(req, res) {
  const { courseId, title, location, date, startTime, endTime } = req.body ?? {};
  const errors = validateMeeting({ location, date, startTime, endTime });
  if (!isId(courseId)) errors.courseId = 'Choose one of your courses.';
  if (title && String(title).trim().length > 80) errors.title = 'Keep the title under 80 characters.';
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Check the highlighted fields.', fields: errors });

  const { term, courses } = await currentEnrollment(req.user._id);
  if (!term || !courses.some((course) => sameId(course.id, courseId))) {
    return res.status(403).json({ message: 'You can only create study groups for courses you are taking this semester.' });
  }
  if (term.endDate && date > dayOf(term.endDate)) return res.status(400).json({ message: 'The meeting must be before the semester ends.', fields: { date: 'The meeting must be before the semester ends.' } });

  const clashes = await findClashes(req.user._id, { date, startTime, endTime });
  const group = await StudyGroup.create({
    course: courseId, term: term._id, organizer: req.user._id,
    title: String(title ?? '').trim(), location: String(location).trim(), date, startTime, endTime,
    members: [{ user: req.user._id, attending: clashes.length === 0, skippedAt: clashes.length ? new Date() : undefined }]
  });
  const saved = await populateGroup(StudyGroup.findById(group._id)).lean();
  return res.status(201).json({
    message: clashes.length ? 'Study group created. The session clashes with your schedule, so it was not added to it.' : 'Study group created and added to your schedule.',
    group: shapeGroup(saved, req.user._id),
    clashes
  });
}

// 3.3 / 3.4 / 3.5 Join: only current classmates; free time adds the session to my schedule;
// a clash is reported (409) unless I choose to join and skip the session.
export async function joinStudyGroup(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid study group id.' });
  const group = await StudyGroup.findById(req.params.id);
  if (!group) return res.status(404).json({ message: 'Study group not found.' });
  if (group.members.some((member) => sameId(member.user, req.user._id))) return res.status(409).json({ message: 'You are already in this group.' });
  if (hasStarted(group)) return res.status(409).json({ message: 'This session has already started.' });

  const { term, courses } = await currentEnrollment(req.user._id);
  if (!term || !sameId(term._id, group.term) || !courses.some((course) => sameId(course.id, group.course))) {
    return res.status(403).json({ message: 'Only students enrolled in this course this semester can join the group.' });
  }

  const clashes = await findClashes(req.user._id, { date: group.date, startTime: group.startTime, endTime: group.endTime });
  const skip = req.body?.skipSession === true;
  if (clashes.length && !skip) {
    return res.status(409).json({ message: 'This session overlaps with something on your schedule.', clashes, code: 'SCHEDULE_CLASH' });
  }
  const attending = clashes.length === 0 && !skip;
  group.members.push({ user: req.user._id, attending, skippedAt: attending ? undefined : new Date() });
  await group.save();
  const saved = await populateGroup(StudyGroup.findById(group._id)).lean();
  return res.json({
    message: attending ? 'You joined the group. The session was added to your schedule.' : 'You joined the group and skipped this session. Your existing commitment stays.',
    group: shapeGroup(saved, req.user._id),
    clashes
  });
}

// 3.6 Skip a session I planned to attend: off my schedule, still in the group.
export async function skipStudySession(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid study group id.' });
  const group = await StudyGroup.findOne({ _id: req.params.id, 'members.user': req.user._id });
  if (!group) return res.status(404).json({ message: 'You are not in this study group.' });
  const member = group.members.find((item) => sameId(item.user, req.user._id));
  if (!member.attending) return res.status(409).json({ message: 'You already skipped this session.' });
  member.attending = false;
  member.skippedAt = new Date();
  await group.save();
  const saved = await populateGroup(StudyGroup.findById(group._id)).lean();
  return res.json({ message: 'Session skipped. It was removed from your schedule and you stay in the group.', group: shapeGroup(saved, req.user._id) });
}

// Put a skipped session back on my schedule (only when the time is free).
export async function attendStudySession(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid study group id.' });
  const group = await StudyGroup.findOne({ _id: req.params.id, 'members.user': req.user._id });
  if (!group) return res.status(404).json({ message: 'You are not in this study group.' });
  if (hasStarted(group)) return res.status(409).json({ message: 'This session has already started.' });
  const member = group.members.find((item) => sameId(item.user, req.user._id));
  if (member.attending) return res.status(409).json({ message: 'This session is already on your schedule.' });
  const clashes = await findClashes(req.user._id, { date: group.date, startTime: group.startTime, endTime: group.endTime, excludeStudyGroup: group._id });
  if (clashes.length) return res.status(409).json({ message: 'This session still overlaps with something on your schedule.', clashes, code: 'SCHEDULE_CLASH' });
  member.attending = true;
  member.skippedAt = undefined;
  await group.save();
  const saved = await populateGroup(StudyGroup.findById(group._id)).lean();
  return res.json({ message: 'Session added back to your schedule.', group: shapeGroup(saved, req.user._id) });
}
