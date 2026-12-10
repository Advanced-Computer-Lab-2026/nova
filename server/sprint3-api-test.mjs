// Sprint 3 end-to-end API test: boots the real Express app on an in-memory MongoDB, seeds users,
// a running term, courses, schedules and records, then exercises every user story over HTTP.
// Run from server/:  node sprint3-api-test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'sprint3-test-secret';
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-uploads-'));
const mongod = await MongoMemoryServer.create();
await mongoose.connect(mongod.getUri());

const { default: app } = await import('./src/app.js');
const { default: User } = await import('./src/models/User.js');
const { default: AcademicTerm } = await import('./src/models/AcademicTerm.js');
const { default: Course } = await import('./src/models/Course.js');
const { default: CourseOffering } = await import('./src/models/CourseOffering.js');
const { default: AcademicRecord } = await import('./src/models/AcademicRecord.js');
const { default: StudentSchedule } = await import('./src/models/StudentSchedule.js');
const { default: AdvisingAppointment } = await import('./src/models/AdvisingAppointment.js');
const { default: AdvisingSlot } = await import('./src/models/AdvisingSlot.js');
const { default: LostFoundItem } = await import('./src/models/LostFoundItem.js');
const { default: Notification } = await import('./src/models/Notification.js');
const { sendAppointmentReminders } = await import('./src/controllers/appointmentController.js');
const { addDays, campusToday, weekdayOf } = await import('./src/utils/campusTime.js');

const server = app.listen(0);
const BASE = `http://127.0.0.1:${server.address().port}/api`;
let passed = 0; let failed = 0; const failures = [];
function check(name, condition, detail = '') {
  if (condition) { passed += 1; console.log(`  ✓ ${name}`); }
  else { failed += 1; failures.push(name); console.log(`  ✗ ${name} ${detail}`); }
}
async function call(method, url, { token, body, form } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(BASE + url, { method, headers, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  const type = response.headers.get('content-type') || '';
  const data = type.includes('json') ? await response.json() : await response.arrayBuffer();
  return { status: response.status, data, type };
}
const png = () => new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' });
const pdf = () => new Blob(['%PDF-1.4 test'], { type: 'application/pdf' });

// ---------- seed ----------
const passwordHash = await bcrypt.hash('Nova@2026', 4);
const mk = (data) => User.create({ passwordHash, isActive: true, ...data });
const admin = await mk({ fullName: 'Admin Amr', email: 'admin@guc.edu.eg', role: 'administrator' });
const advisor = await mk({ fullName: 'Mona Advisor', email: 'mona@guc.edu.eg', role: 'advisor', isInAdvisingSystem: true });
const advisor2 = await mk({ fullName: 'Karim Advisor', email: 'karim@guc.edu.eg', role: 'advisor', isInAdvisingSystem: true });
const coordinator = await mk({ fullName: 'Coord Hala', email: 'hala@guc.edu.eg', role: 'coordinator', isInAdvisingSystem: true });
const sara = await mk({ fullName: 'Sara Ali', email: 'sara@student.guc.edu.eg', role: 'advising_student', isInAdvisingSystem: true, student: { studentId: '61-1', major: 'CSEN', currentSemester: 5, assignedAdvisor: advisor._id } });
const youssef = await mk({ fullName: 'Youssef Omar', email: 'youssef@student.guc.edu.eg', role: 'advising_student', isInAdvisingSystem: true, student: { studentId: '61-2', major: 'CSEN', currentSemester: 5, assignedAdvisor: advisor._id } });
const nour = await mk({ fullName: 'Nour Adel', email: 'nour@student.guc.edu.eg', role: 'normal_student', student: { studentId: '61-3', major: 'DMET', currentSemester: 3 } });
const token = (user) => jwt.sign({ userId: String(user._id) }, process.env.JWT_SECRET, { expiresIn: '1h' });
const T = { admin: token(admin), mona: token(advisor), karim: token(advisor2), hala: token(coordinator), sara: token(sara), youssef: token(youssef), nour: token(nour) };

const today = campusToday();
const term = await AcademicTerm.create({ academicYear: '2026/2027', season: 'winter', startDate: addDays(today, -90), endDate: addDays(today, 60), teachingStartDate: addDays(today, -80), teachingEndDate: addDays(today, 50), advisingDeadline: addDays(today, -85), wholeScheduleSwapDeadline: addDays(today, -60) });
const course = (code, name, hours, majors) => Course.create({ code, name, creditHours: hours, courseType: 'core', facultyOrMajor: majors, recommendedSemester: 5, offeringSeasons: ['winter'] });
const csen401 = await course('CSEN401', 'Computer Programming Lab', 4, ['CSEN']);
const csen501 = await course('CSEN501', 'Databases', 4, ['CSEN']);
const dmet301 = await course('DMET301', 'Graphics', 3, ['DMET']);
const csen102 = await course('CSEN102', 'Intro to CS', 6, ['CSEN']);

// Next week's day used for the clash test: the weekday of `clashDate` hosts Sara's lecture.
const clashDate = addDays(today, 7);
const clashDay = weekdayOf(clashDate);
const offering401 = await CourseOffering.create({ course: csen401._id, term: term._id, isPublished: true, slots: [{ type: 'lecture', groupNumber: '1', day: clashDay, startTime: '10:00', endTime: '11:30', room: 'C7.01', maximumCapacity: 50 }] });
const offering501 = await CourseOffering.create({ course: csen501._id, term: term._id, isPublished: true, slots: [{ type: 'lecture', groupNumber: '1', day: clashDay, startTime: '14:00', endTime: '15:30', room: 'C7.02', maximumCapacity: 50 }] });
const offeringDmet = await CourseOffering.create({ course: dmet301._id, term: term._id, isPublished: true, slots: [{ type: 'lecture', groupNumber: '1', day: clashDay, startTime: '08:30', endTime: '10:00', room: 'D1', maximumCapacity: 50 }] });
const scheduleOf = (student, entries) => StudentSchedule.collection.insertOne({ student: student._id, term: term._id, status: 'processed', scheduleVersion: 1, courses: entries.map(([c, o]) => ({ course: c._id, offering: o._id, slots: [o.slots[0]._id], reservedSlots: [] })), createdAt: new Date(), updatedAt: new Date() });
await scheduleOf(sara, [[csen401, offering401], [csen501, offering501]]);
await scheduleOf(youssef, [[csen401, offering401]]);
await scheduleOf(nour, [[dmet301, offeringDmet]]);
await AcademicRecord.create({ student: sara._id, academicYear: '2025/2026', courses: [
  { course: csen102._id, status: 'completed', grade: 'B', creditHours: 6, season: 'winter' }, // 2.0 x 6
  { course: csen401._id, status: 'current', creditHours: 4 },
  { course: csen501._id, status: 'current', creditHours: 4 }
] });

try {
  // ================= Feature 2 =================
  console.log('\nFeature 2 — Profiles, connections, schedule sharing');
  let r = await call('PATCH', '/people/me/profile', { token: T.sara, body: { bio: 'CSEN junior, into databases.' } });
  check('2.1 save bio', r.status === 200 && r.data.profile.bio === 'CSEN junior, into databases.');
  r = await call('PATCH', '/people/me/profile', { token: T.sara, body: { bio: 'x'.repeat(301) } });
  check('2.1 bio over 300 chars rejected (400)', r.status === 400);
  let form = new FormData(); form.append('photo', png(), 'me.png');
  r = await call('PUT', '/people/me/photo', { token: T.sara, form });
  check('2.1 upload profile picture', r.status === 200 && r.data.profile.hasPhoto === true);
  form = new FormData(); form.append('photo', pdf(), 'cv.pdf');
  r = await call('PUT', '/people/me/photo', { token: T.sara, form });
  check('2.1 non-image picture rejected (400)', r.status === 400);
  r = await call('GET', `/people/users/${sara._id}/photo`, { token: T.youssef });
  check('2.1 others can load the picture', r.status === 200 && r.type.startsWith('image/png'));
  r = await call('GET', '/people/users?search=sar', { token: T.youssef });
  check('2.2 find a user by name', r.status === 200 && r.data.users.some((u) => u.fullName === 'Sara Ali'));
  r = await call('GET', `/people/users/${sara._id}`, { token: T.youssef });
  check('2.2 view profile shows bio', r.status === 200 && r.data.user.bio.includes('databases') && r.data.user.relation.status === 'none');
  r = await call('POST', '/people/connections', { token: T.youssef, body: { userId: String(sara._id) } });
  check('2.2 send connection request', r.status === 201);
  const requestId = r.data.connectionId;
  r = await call('POST', '/people/connections', { token: T.youssef, body: { userId: String(sara._id) } });
  check('2.2 duplicate request rejected (409)', r.status === 409);
  r = await call('POST', '/messages/conversations', { token: T.youssef, body: { userId: String(sara._id) } });
  check('1.1 cannot message before connecting (403)', r.status === 403);
  r = await call('GET', '/people/connections', { token: T.sara });
  check('2.3 recipient sees incoming request', r.data.incoming.length === 1 && r.data.incoming[0].user.fullName === 'Youssef Omar');
  r = await call('PATCH', `/people/connections/${requestId}/respond`, { token: T.youssef, body: { decision: 'accept' } });
  check('2.3 sender cannot accept own request (404)', r.status === 404);
  r = await call('PATCH', `/people/connections/${requestId}/respond`, { token: T.sara, body: { decision: 'accept' } });
  check('2.3 accept request', r.status === 200);
  r = await call('GET', `/people/users/${sara._id}/availability`, { token: T.youssef });
  check('2.5 availability hidden until access is granted (403)', r.status === 403);
  r = await call('PUT', `/people/connections/${requestId}/schedule-access`, { token: T.sara, body: { grant: true } });
  check('2.4 grant schedule access', r.status === 200);
  r = await call('GET', `/people/users/${sara._id}/availability`, { token: T.youssef });
  const clashDayEntry = r.data.availability?.days.find((d) => d.day === clashDay);
  const json = JSON.stringify(r.data);
  check('2.5 see free/busy times', r.status === 200 && r.data.availability.days.length === 7);
  check('2.5 busy block from lecture shown', clashDayEntry?.busy.some((b) => b.startTime === '10:00' && b.endTime === '11:30'), JSON.stringify(clashDayEntry));
  check('2.5 course details stay private', !json.includes('CSEN401') && !json.includes('C7.01'));
  r = await call('PUT', `/people/connections/${requestId}/schedule-access`, { token: T.sara, body: { grant: false } });
  r = await call('GET', `/people/users/${sara._id}/availability`, { token: T.youssef });
  check('2.6 revoke blocks the old link (403)', r.status === 403);
  await call('PUT', `/people/connections/${requestId}/schedule-access`, { token: T.sara, body: { grant: true } });

  // ================= Feature 1 =================
  console.log('\nFeature 1 — Private messaging');
  r = await call('POST', '/messages/conversations', { token: T.youssef, body: { userId: String(sara._id) } });
  check('1.1 open conversation with connection', r.status === 201);
  const convId = r.data.conversationId;
  form = new FormData(); form.append('text', 'Here is my timetable'); form.append('attachments', png(), 'timetable.png'); form.append('attachments', pdf(), 'notes.pdf');
  r = await call('POST', `/messages/conversations/${convId}/messages`, { token: T.youssef, form });
  check('1.2 send text with picture and document', r.status === 201 && r.data.message.attachments.length === 2);
  const firstMsg = r.data.message;
  r = await call('POST', `/messages/conversations/${convId}/messages`, { token: T.youssef, body: {} });
  check('1.1 empty message rejected (400)', r.status === 400);
  let notif = await Notification.findOne({ recipient: sara._id, type: 'message' }).lean();
  check('1.4 recipient notified, linked to conversation', notif && String(notif.relatedEntity.id) === String(convId) && notif.relatedEntity.model === 'Conversation');
  r = await call('GET', `/messages/conversations/${convId}/messages/${firstMsg.id}/attachments/${firstMsg.attachments[0].id}`, { token: T.sara });
  check('1.3 recipient opens attachment', r.status === 200 && r.type.startsWith('image/png'));
  r = await call('GET', `/messages/conversations/${convId}/messages/${firstMsg.id}/attachments/${firstMsg.attachments[0].id}`, { token: T.nour });
  check('1.3 outsider cannot open attachment (404)', r.status === 404);
  r = await call('GET', '/messages/conversations', { token: T.sara });
  check('1.5 conversation list shows unread', r.data.conversations[0]?.unreadCount === 1);
  r = await call('GET', `/messages/conversations/${convId}`, { token: T.sara });
  check('1.5 history and attachments on reopen', r.status === 200 && r.data.messages.length === 1 && r.data.messages[0].attachments.length === 2);
  r = await call('GET', '/messages/conversations', { token: T.sara });
  check('1.5 opening marks it read', r.data.conversations[0]?.unreadCount === 0);
  await call('PUT', `/messages/conversations/${convId}/mute`, { token: T.sara, body: { muted: true } });
  const before = await Notification.countDocuments({ recipient: sara._id, type: 'message' });
  r = await call('POST', `/messages/conversations/${convId}/messages`, { token: T.youssef, body: { text: 'muted ping' } });
  const after = await Notification.countDocuments({ recipient: sara._id, type: 'message' });
  check('1.6 muted: message arrives, no notification', r.status === 201 && before === after);
  await call('PUT', `/messages/conversations/${convId}/mute`, { token: T.sara, body: { muted: false } });
  await call('POST', `/messages/conversations/${convId}/messages`, { token: T.youssef, body: { text: 'unmuted ping' } });
  check('1.6 unmuted: notifications resume', await Notification.countDocuments({ recipient: sara._id, type: 'message' }) === after + 1);
  r = await call('DELETE', `/messages/conversations/${convId}/messages/${firstMsg.id}`, { token: T.sara });
  check('1.7 cannot delete someone else\'s message (403)', r.status === 403);
  r = await call('DELETE', `/messages/conversations/${convId}/messages/${firstMsg.id}`, { token: T.youssef });
  check('1.7 sender deletes message', r.status === 200 && r.data.message.deleted);
  r = await call('GET', `/messages/conversations/${convId}`, { token: T.sara });
  const deleted = r.data.messages.find((m) => m.id === firstMsg.id);
  check('1.7 text and attachments removed for both', deleted.deleted && deleted.text === '' && deleted.attachments.length === 0);
  check('1.8 notice has who deleted and when', deleted.deletedBy.fullName === 'Youssef Omar' && Boolean(deleted.deletedAt));
  r = await call('GET', `/messages/conversations/${convId}/messages/${firstMsg.id}/attachments/${firstMsg.attachments[0].id}`, { token: T.sara });
  check('1.7 deleted attachment no longer opens (404)', r.status === 404);
  r = await call('PUT', `/messages/conversations/${convId}/block`, { token: T.sara, body: { blocked: true } });
  check('1.9 block', r.status === 200);
  r = await call('POST', `/messages/conversations/${convId}/messages`, { token: T.youssef, body: { text: 'hello?' } });
  check('1.9 blocked user cannot send (403)', r.status === 403);
  check('1.10 blocked user told who blocked them', r.data.message === 'Sara Ali has blocked you.', r.data.message);
  r = await call('POST', `/messages/conversations/${convId}/messages`, { token: T.sara, body: { text: 'hi' } });
  check('1.9 blocker cannot send either (403)', r.status === 403);
  r = await call('GET', `/messages/conversations/${convId}`, { token: T.youssef });
  check('1.10 blocked notice in conversation', r.data.conversation.canSend === false && r.data.conversation.reason === 'Sara Ali has blocked you.');
  r = await call('PUT', `/messages/conversations/${convId}/block`, { token: T.youssef, body: { blocked: false } });
  check('1.9 only blocker can unblock (403)', r.status === 403);
  await call('PUT', `/messages/conversations/${convId}/block`, { token: T.sara, body: { blocked: false } });
  r = await call('POST', `/messages/conversations/${convId}/messages`, { token: T.youssef, body: { text: 'back!' } });
  check('1.9 unblocked: sending works again', r.status === 201);

  // ================= Feature 3 =================
  console.log('\nFeature 3 — Study groups');
  r = await call('GET', '/study-groups/courses', { token: T.sara });
  check('3.1 my current courses listed', r.data.courses.length === 2);
  r = await call('POST', '/study-groups', { token: T.sara, body: { courseId: String(dmet301._id), location: 'Library', date: clashDate, startTime: '16:00', endTime: '17:00' } });
  check('3.1 cannot create for a course not taken (403)', r.status === 403);
  r = await call('POST', '/study-groups', { token: T.sara, body: { courseId: String(csen401._id), location: 'Library', date: addDays(today, -1), startTime: '16:00', endTime: '17:00' } });
  check('3.1 past date rejected (400)', r.status === 400);
  r = await call('POST', '/study-groups', { token: T.sara, body: { courseId: String(csen401._id), title: 'Lab prep', location: 'Library B2', date: clashDate, startTime: '16:00', endTime: '17:30' } });
  check('3.1 create group (added to organizer schedule)', r.status === 201 && r.data.group.membership.attending === true);
  const freeGroup = r.data.group.id;
  r = await call('POST', '/study-groups', { token: T.sara, body: { courseId: String(csen401._id), location: 'C3 hall', date: clashDate, startTime: '10:30', endTime: '11:30' } });
  check('3.1 organizer with clash stays member, session skipped', r.status === 201 && r.data.group.membership.attending === false && r.data.clashes.length === 1);
  const clashGroup = r.data.group.id;
  r = await call('GET', '/study-groups', { token: T.youssef });
  check('3.2 browse groups for my courses with time and place', r.data.groups.length === 2 && r.data.groups[0].course.code === 'CSEN401' && r.data.groups.every((g) => g.location && g.startTime));
  r = await call('GET', '/study-groups', { token: T.nour });
  check('3.2 other courses\' groups not shown', r.data.groups.length === 0);
  r = await call('POST', `/study-groups/${freeGroup}/join`, { token: T.nour, body: {} });
  check('3.3 non-enrolled student cannot join (403)', r.status === 403);
  r = await call('POST', `/study-groups/${freeGroup}/join`, { token: T.youssef, body: {} });
  check('3.4 join with free time adds session', r.status === 200 && r.data.group.membership.attending === true);
  r = await call('POST', `/study-groups/${clashGroup}/join`, { token: T.youssef, body: {} });
  check('3.5 clash reported with the overlapping activity (409)', r.status === 409 && r.data.clashes[0].label.includes('CSEN401 Lecture'), JSON.stringify(r.data));
  r = await call('POST', `/study-groups/${clashGroup}/join`, { token: T.youssef, body: { skipSession: true } });
  check('3.5 join anyway and skip the session', r.status === 200 && r.data.group.membership.attending === false);
  r = await call('POST', `/study-groups/${freeGroup}/skip`, { token: T.youssef });
  check('3.6 skip a planned session, stay in group', r.status === 200 && r.data.group.membership.attending === false && r.data.group.memberCount === 2);
  r = await call('GET', '/study-groups/my-sessions', { token: T.youssef });
  check('3.6 session off my schedule', r.data.planned.length === 0 && r.data.skipped.length === 2);
  r = await call('POST', `/study-groups/${freeGroup}/attend`, { token: T.youssef });
  check('3.6 put it back when free', r.status === 200 && r.data.group.membership.attending === true);
  r = await call('GET', '/study-groups', { token: T.mona });
  check('Study groups are student-only (403)', r.status === 403);

  // ================= Feature 4 =================
  console.log('\nFeature 4 — Lost and Found');
  form = new FormData(); form.append('description', 'Black Casio calculator'); form.append('location', 'C7 lecture hall');
  r = await call('POST', '/lost-found', { token: T.nour, form });
  check('4.1 photo required (400)', r.status === 400 && r.data.fields.photo);
  form = new FormData(); form.append('photo', png(), 'calc.png'); form.append('description', 'Black Casio calculator'); form.append('location', 'C7 lecture hall');
  r = await call('POST', '/lost-found', { token: T.nour, form });
  check('4.1 submit found item (pending)', r.status === 201 && r.data.item.status === 'pending');
  const itemId = r.data.item.id;
  check('4.2 admins notified', await Notification.exists({ recipient: admin._id, type: 'lost_found_pending' }));
  r = await call('GET', '/lost-found', { token: T.sara });
  check('4.4 pending item not public', r.data.items.length === 0);
  r = await call('GET', `/lost-found/${itemId}/photo`, { token: T.sara });
  check('4.4 pending photo hidden from others (404)', r.status === 404);
  r = await call('GET', '/lost-found/review', { token: T.nour });
  check('4.2 review queue admin-only (403)', r.status === 403);
  r = await call('GET', '/lost-found/review', { token: T.admin });
  check('4.2 admin sees pending submission', r.data.items.length === 1 && r.data.items[0].finder.fullName === 'Nour Adel');
  r = await call('PATCH', `/lost-found/${itemId}/review`, { token: T.admin, body: { decision: 'reject' } });
  check('4.2 reject needs a reason (400)', r.status === 400);
  form = new FormData(); form.append('photo', png(), 'id.png'); form.append('description', 'Blurry thing'); form.append('location', 'Somewhere');
  const second = (await call('POST', '/lost-found', { token: T.nour, form })).data.item.id;
  r = await call('PATCH', `/lost-found/${second}/review`, { token: T.admin, body: { decision: 'reject', reason: 'Photo is too blurry to identify the item.' } });
  check('4.2 reject with reason', r.status === 200);
  r = await call('PATCH', `/lost-found/${itemId}/review`, { token: T.admin, body: { decision: 'approve' } });
  check('4.2 approve', r.status === 200 && r.data.item.status === 'approved');
  r = await call('GET', '/lost-found/mine', { token: T.nour });
  const mine = Object.fromEntries(r.data.items.map((i) => [i.id, i]));
  check('4.3 finder sees approved and rejected with reason', mine[itemId].status === 'approved' && mine[second].status === 'rejected' && mine[second].rejectionReason.includes('blurry'));
  r = await call('GET', '/lost-found', { token: T.sara });
  check('4.4 approved item public with photo, description, location', r.data.items.length === 1 && r.data.items[0].location === 'C7 lecture hall');
  check('4.9 expiry one month after approval', Math.round((new Date(r.data.items[0].expiresAt) - new Date(r.data.items[0].approvedAt)) / 86400000) === 30);
  r = await call('GET', `/lost-found/${itemId}/photo`, { token: T.sara });
  check('4.4 approved photo loads', r.status === 200);
  r = await call('POST', `/lost-found/${itemId}/claim`, { token: T.sara });
  check('4.5 "This might be mine" opens chat without connection', r.status === 201);
  const claim1 = r.data.conversationId;
  r = await call('POST', `/messages/conversations/${claim1}/messages`, { token: T.sara, body: { text: 'It has my initials S.A. scratched on the back.' } });
  check('4.5 claimant can message the finder', r.status === 201);
  r = await call('POST', `/messages/conversations/${claim1}/messages`, { token: T.nour, body: { text: 'Yes it does! Meet at C7?' } });
  check('4.5 finder can reply', r.status === 201);
  r = await call('POST', `/lost-found/chats/${claim1}/finish`, { token: T.sara, body: { returned: false } });
  check('4.6/4.7 finish chat: not returned closes only this chat', r.status === 200 && r.data.itemStatus === 'approved');
  r = await call('POST', `/messages/conversations/${claim1}/messages`, { token: T.sara, body: { text: 'wait' } });
  check('4.7 finished chat is read-only (403)', r.status === 403);
  r = await call('GET', '/lost-found', { token: T.youssef });
  check('4.7 listing still available to others', r.data.items.length === 1);
  r = await call('POST', `/lost-found/${itemId}/claim`, { token: T.sara });
  check('4.5 claiming again reopens the same chat (no duplicate)', r.status === 201 && String(r.data.conversationId) === String(claim1));
  r = await call('POST', `/lost-found/${itemId}/claim`, { token: T.youssef });
  const claim2 = r.data.conversationId;
  r = await call('POST', `/lost-found/chats/${claim2}/finish`, { token: T.youssef, body: { returned: true } });
  check('4.8 claimant "returned" does not take listing down', r.status === 200 && r.data.itemStatus === 'approved');
  r = await call('GET', '/lost-found/mine', { token: T.nour });
  check('4.8 finder asked to confirm', r.data.items.find((i) => i.id === itemId).claimantReportedReturned === true);
  r = await call('POST', `/lost-found/${itemId}/confirm-returned`, { token: T.youssef });
  check('4.8 claimant cannot confirm return (404)', r.status === 404);
  r = await call('POST', `/lost-found/${itemId}/confirm-returned`, { token: T.nour });
  check('4.8 finder confirms: Returned', r.status === 200 && r.data.item.status === 'returned');
  r = await call('GET', '/lost-found', { token: T.sara });
  check('4.8 returned item removed from public page', r.data.items.length === 0);
  // 4.9 expiry
  form = new FormData(); form.append('photo', png(), 'umb.png'); form.append('description', 'Blue umbrella'); form.append('location', 'Gate 3');
  const third = (await call('POST', '/lost-found', { token: T.nour, form })).data.item.id;
  await call('PATCH', `/lost-found/${third}/review`, { token: T.admin, body: { decision: 'approve' } });
  await LostFoundItem.updateOne({ _id: third }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  r = await call('GET', '/lost-found', { token: T.sara });
  check('4.9 expired listing hidden', r.data.items.length === 0);
  r = await call('GET', '/lost-found/mine', { token: T.nour });
  check('4.9 finder sees it as expired', r.data.items.find((i) => i.id === third).status === 'expired');

  // ================= Feature 5 =================
  console.log('\nFeature 5 — GPA target planner');
  r = await call('GET', '/gpa-planner', { token: T.sara });
  check('5.1 current GPA, counted credits, current courses', r.status === 200 && r.data.current.cumulativeGpa === 2 && r.data.current.countedHours === 6 && r.data.courses.length === 2, JSON.stringify(r.data.current));
  const [c1, c2] = r.data.courses;
  r = await call('POST', '/gpa-planner/project', { token: T.sara, body: { target: 1.7 } });
  // (1.7*14 - 2.0*6)/8 = 1.475 -> 1.48
  check('5.2 required semester GPA for target', r.data.projection.requiredSemesterGpa === 1.48 && r.data.projection.targetReachable === true, JSON.stringify(r.data.projection));
  r = await call('POST', '/gpa-planner/project', { token: T.sara, body: { target: 1.7, grades: { [c1.id]: 'A', [c2.id]: 'B+' } } });
  // semester (1.0*4+1.7*4)/8 = 1.35; cumulative (12+4+6.8)/14 = 1.6286 -> 1.63
  check('5.3 projected semester and cumulative GPA', r.data.projection.projectedSemesterGpa === 1.35 && r.data.projection.projectedCumulativeGpa === 1.63, JSON.stringify(r.data.projection));
  check('5.4 meets target and gap shown', r.data.projection.meetsTarget === true && r.data.projection.gap === -0.07);
  r = await call('POST', '/gpa-planner/project', { token: T.sara, body: { target: 1.7, grades: { [c1.id]: 'C', [c2.id]: 'C' } } });
  check('5.4 misses target, distance shown', r.data.projection.meetsTarget === false && r.data.projection.gap > 0);
  r = await call('POST', '/gpa-planner/project', { token: T.sara, body: { grades: { [c1.id]: 'Z' } } });
  check('5.3 invalid grade rejected (400)', r.status === 400);
  r = await call('POST', '/gpa-planner/project', { token: T.sara, body: { target: 0.8 } });
  // best: (12 + 0.7*8)/14 = 1.2571 -> 1.26
  check('5.6 unreachable target shows best possible GPA', r.data.projection.targetReachable === false && r.data.projection.bestCumulativeGpa === 1.26, JSON.stringify(r.data.projection));
  r = await call('POST', '/gpa-planner/scenarios', { token: T.sara, body: { name: 'Push Lab', target: 1.7, grades: { [c1.id]: 'A+', [c2.id]: 'B' } } });
  check('5.5 save scenario', r.status === 201);
  const s1 = r.data.scenario;
  r = await call('POST', '/gpa-planner/scenarios', { token: T.sara, body: { name: 'Push Databases', target: 1.7, grades: { [c1.id]: 'B', [c2.id]: 'A+' } } });
  r = await call('GET', '/gpa-planner', { token: T.sara });
  check('5.5 compare scenarios side by side', r.data.scenarios.length === 2 && r.data.scenarios.every((s) => typeof s.projection.projectedCumulativeGpa === 'number'));
  r = await call('PUT', `/gpa-planner/scenarios/${s1.id}`, { token: T.sara, body: { name: 'Push Lab v2', grades: { [c1.id]: 'A' } } });
  check('5.5 update scenario', r.status === 200 && r.data.scenario.name === 'Push Lab v2');
  r = await call('DELETE', `/gpa-planner/scenarios/${s1.id}`, { token: T.youssef });
  check('5.5 cannot delete another student\'s scenario (404)', r.status === 404);
  r = await call('DELETE', `/gpa-planner/scenarios/${s1.id}`, { token: T.sara });
  check('5.5 delete scenario', r.status === 200);
  const record = await AcademicRecord.findOne({ student: sara._id }).lean();
  check('5.3 official record unchanged', record.courses.filter((c) => c.status === 'current').every((c) => !c.grade));

  // ================= Extra: appointments =================
  console.log('\nExtra — Advising appointment booking');
  const day = addDays(today, 3);
  r = await call('POST', '/appointments/slots', { token: T.mona, body: { date: day, startTime: '10:00', endTime: '11:00', durationMinutes: 15, mode: 'in_person', location: 'C3.204' } });
  check('E1 publish 10:00-11:00 as four 15-min slots', r.status === 201 && r.data.slots.length === 4);
  r = await call('POST', '/appointments/slots', { token: T.mona, body: { date: day, startTime: '10:30', endTime: '11:30', durationMinutes: 30, mode: 'in_person', location: 'C3.204' } });
  check('E1 overlapping slots rejected (409)', r.status === 409);
  r = await call('POST', '/appointments/slots', { token: T.mona, body: { date: addDays(today, -1), startTime: '10:00', endTime: '11:00', durationMinutes: 15, mode: 'in_person', location: 'C3.204' } });
  check('E1 past date rejected (400)', r.status === 400);
  r = await call('POST', '/appointments/slots', { token: T.mona, body: { date: addDays(today, 4), startTime: '12:00', endTime: '12:30', durationMinutes: 30, mode: 'online', onlineLink: 'https://meet.google.com/abc' } });
  check('E1 online slot with link', r.status === 201 && r.data.slots[0].onlineLink.startsWith('https://'));
  await call('POST', '/appointments/slots', { token: T.karim, body: { date: day, startTime: '09:00', endTime: '09:30', durationMinutes: 30, mode: 'in_person', location: 'K1' } });
  await call('POST', '/appointments/slots', { token: T.mona, body: { date: addDays(today, 20), startTime: '09:00', endTime: '09:30', durationMinutes: 30, mode: 'in_person', location: 'C3' } });
  r = await call('GET', '/appointments/booking', { token: T.youssef });
  check('E3 only my advisor\'s free slots within two weeks', r.status === 200 && r.data.slots.length === 5 && r.data.advisor.fullName === 'Mona Advisor', `got ${r.data.slots?.length}`);
  const [slotA, slotB] = r.data.slots;
  r = await call('POST', '/appointments/book', { token: T.youssef, body: { slotId: slotA.id, reason: 'other' } });
  check('E4 "other" needs a note (400)', r.status === 400);
  r = await call('POST', '/appointments/book', { token: T.youssef, body: { slotId: slotA.id, reason: 'exit_exam' } });
  check('E4 book a slot with a reason', r.status === 201 && r.data.appointment.reasonLabel === 'Exit exam');
  const meetingId = r.data.appointment.id;
  check('E7 both notified of booking', await Notification.exists({ recipient: youssef._id, type: 'appointment_booked' }) && await Notification.exists({ recipient: advisor._id, type: 'appointment_booked' }));
  r = await call('POST', '/appointments/book', { token: T.youssef, body: { slotId: slotB.id, reason: 'extra_hours' } });
  check('E4 max one upcoming booking (409)', r.status === 409);
  r = await call('POST', '/appointments/book', { token: T.sara, body: { slotId: slotA.id, reason: 'schedule_help' } });
  check('E4 no double booking (409)', r.status === 409);
  r = await call('DELETE', `/appointments/slots/${slotA.id}`, { token: T.mona });
  check('E2 booked slot cannot be deleted (409)', r.status === 409);
  r = await call('PATCH', `/appointments/slots/${slotB.id}`, { token: T.mona, body: { location: 'C3.210' } });
  check('E2 edit a free slot', r.status === 200 && r.data.slot.location === 'C3.210');
  r = await call('POST', `/appointments/meetings/${meetingId}/reschedule`, { token: T.youssef, body: { slotId: slotB.id } });
  check('E5 reschedule to another slot', r.status === 200);
  const newMeetingId = r.data.appointment.id;
  r = await call('GET', '/appointments/booking', { token: T.sara });
  check('E5 rescheduling frees the old slot', r.data.slots.some((s) => s.id === slotA.id) && !r.data.slots.some((s) => s.id === slotB.id));
  check('E7 reschedule notifications', await Notification.exists({ recipient: advisor._id, type: 'appointment_rescheduled' }));
  r = await call('GET', '/appointments/meetings/advisor', { token: T.mona });
  check('E6 advisor sees upcoming meetings', r.data.meetings.length === 1 && r.data.meetings[0].student.fullName === 'Youssef Omar');
  r = await call('POST', `/appointments/meetings/${newMeetingId}/cancel`, { token: T.mona, body: {} });
  check('E6 advisor cancel needs a reason (400)', r.status === 400);
  r = await call('POST', `/appointments/meetings/${newMeetingId}/cancel`, { token: T.mona, body: { reason: 'Faculty meeting moved to this time.' } });
  check('E6 advisor cancels with reason', r.status === 200);
  notif = await Notification.findOne({ recipient: youssef._id, type: 'appointment_cancelled' }).lean();
  check('E6/E7 student notified with the reason', notif?.message.includes('Faculty meeting moved'));
  check('E6 slot free again', !(await AdvisingSlot.findById(slotB.id)).isBooked);
  // 2-hour rule
  const soon = new Date(Date.now() + 60 * 60 * 1000);
  const soonParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(soon);
  const p = Object.fromEntries(soonParts.map((x) => [x.type, x.value]));
  const soonMeeting = await AdvisingAppointment.create({ advisor: advisor._id, student: sara._id, date: `${p.year}-${p.month}-${p.day}`, startTime: `${p.hour}:${p.minute}`, endTime: '23:59', reason: 'schedule_help' });
  r = await call('POST', `/appointments/meetings/${soonMeeting._id}/cancel`, { token: T.sara, body: {} });
  check('E5 cannot cancel within 2 hours (409)', r.status === 409);
  await AdvisingAppointment.deleteOne({ _id: soonMeeting._id });
  // E8 outcome + notes on a past meeting
  const past = await AdvisingAppointment.create({ advisor: advisor._id, student: sara._id, date: addDays(today, -2), startTime: '10:00', endTime: '10:15', reason: 'exit_exam' });
  r = await call('PATCH', `/appointments/meetings/${past._id}/outcome`, { token: T.mona, body: { status: 'attended' } });
  check('E8 mark attended', r.status === 200 && r.data.appointment.status === 'attended');
  r = await call('PUT', `/appointments/meetings/${past._id}/notes`, { token: T.mona, body: { notes: 'Discussed exit exam eligibility; send form by Sunday.' } });
  check('E8 private notes saved', r.status === 200);
  r = await call('GET', '/appointments/meetings/mine', { token: T.sara });
  check('E8 student cannot see notes', r.data.meetings.length >= 1 && r.data.meetings.every((m) => m.meetingNotes === undefined));
  r = await call('GET', `/appointments/students/61-1/history`, { token: T.hala });
  check('E9 coordinator sees history with notes, newest first', r.status === 200 && r.data.meetings[0].meetingNotes.includes('exit exam'));
  r = await call('GET', `/appointments/students/61-1/history`, { token: T.sara });
  check('E9 students cannot read history (403)', r.status === 403);
  const future = await AdvisingAppointment.create({ advisor: advisor._id, student: sara._id, date: addDays(today, 5), startTime: '10:00', endTime: '10:15', reason: 'other', note: 'x' });
  r = await call('PATCH', `/appointments/meetings/${future._id}/outcome`, { token: T.mona, body: { status: 'attended' } });
  check('E8 cannot mark a future meeting (409)', r.status === 409);
  await AdvisingAppointment.deleteOne({ _id: future._id });
  for (let i = 0; i < 3; i += 1) {
    const missed = await AdvisingAppointment.create({ advisor: advisor._id, student: youssef._id, date: addDays(today, -3 - i), startTime: '09:00', endTime: '09:15', reason: 'extra_hours' });
    r = await call('PATCH', `/appointments/meetings/${missed._id}/outcome`, { token: T.mona, body: { status: 'no_show' } });
  }
  check('E8 third no-show blocks the student', r.data.message.includes('cannot book for two weeks'));
  r = await call('POST', '/appointments/book', { token: T.youssef, body: { slotId: slotA.id, reason: 'extra_hours' } });
  check('E8 blocked student cannot book (403)', r.status === 403);
  // E7 reminder
  const tomorrowSlot = (await call('POST', '/appointments/slots', { token: T.mona, body: { date: addDays(today, 1), startTime: '13:00', endTime: '13:15', durationMinutes: 15, mode: 'in_person', location: 'C3' } })).data.slots[0];
  await call('POST', '/appointments/book', { token: T.sara, body: { slotId: tomorrowSlot.id, reason: 'graduation_plan' } });
  const sent = await sendAppointmentReminders();
  const again = await sendAppointmentReminders();
  check('E7 day-before reminder sent once', sent === 1 && again === 0 && await Notification.exists({ recipient: sara._id, type: 'appointment_reminder' }));
  // E10
  r = await call('GET', '/appointments/meetings', { token: T.hala });
  const monaStats = r.data.statistics.perAdvisor.find((a) => a.advisor.fullName === 'Mona Advisor');
  check('E10 coordinator sees all meetings + stats', r.status === 200 && monaStats.noShow === 3 && monaStats.attended === 1 && monaStats.noShowRate === 75, JSON.stringify(monaStats));
  check('E10 most common reasons', r.data.statistics.reasons[0].reason === 'extra_hours');
  r = await call('GET', `/appointments/meetings?status=no_show&advisor=${advisor._id}`, { token: T.hala });
  check('E10 filters (advisor + status)', r.data.meetings.length === 3 && r.data.meetings.every((m) => m.status === 'no_show'));
  r = await call('GET', '/appointments/meetings', { token: T.mona });
  check('E10 coordinator-only (403)', r.status === 403);
} catch (error) {
  failed += 1; failures.push(`crash: ${error.stack}`); console.error(error);
} finally {
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failures.length) console.log('Failed:\n - ' + failures.join('\n - '));
  server.close();
  await mongoose.disconnect();
  await mongod.stop();
  fs.rmSync(process.env.UPLOAD_DIR, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
}
