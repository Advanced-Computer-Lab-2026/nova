import mongoose from 'mongoose';
import AdvisingAppointment, { MEETING_REASONS } from '../models/AdvisingAppointment.js';
import AdvisingSlot from '../models/AdvisingSlot.js';
import User from '../models/User.js';
import Role from '../data/enums/role.enum.js';
import { createNotification } from '../services/notificationService.js';
import {
  addDays, campusInstant, campusNowTime, campusToday, fromMinutes, isValidDate, isValidTime, rangesOverlap, toMinutes
} from '../utils/campusTime.js';

const isId = (value) => mongoose.Types.ObjectId.isValid(value) && String(new mongoose.Types.ObjectId(value)) === String(value);
const sameId = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);
const DURATIONS = [10, 15, 20, 30, 45, 60];
const BOOKING_WINDOW_DAYS = 14;
const CHANGE_CUTOFF_MS = 2 * 60 * 60 * 1000;
const NO_SHOW_LIMIT = 3;
const NO_SHOW_BLOCK_DAYS = 14;
export const REASON_LABELS = {
  schedule_help: 'Schedule help', extra_hours: 'Extra hours', graduation_plan: 'Graduation plan',
  exit_exam: 'Exit exam', academic_standing: 'Academic standing', other: 'Other'
};

const startsAt = (item) => campusInstant(item.date, item.startTime);
const isFuture = (item) => startsAt(item).getTime() > Date.now();
const whenText = (item) => `${new Date(`${item.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })} at ${item.startTime}`;
const placeText = (item) => (item.mode === 'online' ? 'online' : item.location || 'the advising office');

function shapeSlot(slot, appointment) {
  return {
    id: slot._id, date: slot.date, startTime: slot.startTime, endTime: slot.endTime, durationMinutes: slot.durationMinutes,
    mode: slot.mode, location: slot.location, onlineLink: slot.onlineLink, isBooked: slot.isBooked,
    booking: appointment ? { appointmentId: appointment._id, student: appointment.student ? { id: appointment.student._id, fullName: appointment.student.fullName, studentId: appointment.student.student?.studentId } : null, reason: appointment.reason, reasonLabel: REASON_LABELS[appointment.reason], note: appointment.note } : null
  };
}

// `withNotes` only for advisors and the coordinator (E8: notes are private).
function shapeAppointment(appointment, { withNotes = false } = {}) {
  const person = (user) => (user && user._id ? { id: user._id, fullName: user.fullName, email: user.email, studentId: user.student?.studentId ?? null } : null);
  return {
    id: appointment._id,
    date: appointment.date, startTime: appointment.startTime, endTime: appointment.endTime,
    mode: appointment.mode, location: appointment.location, onlineLink: appointment.onlineLink,
    reason: appointment.reason, reasonLabel: REASON_LABELS[appointment.reason], note: appointment.note,
    status: appointment.status,
    advisor: person(appointment.advisor), student: person(appointment.student),
    cancelReason: appointment.cancelReason ?? null, cancelledAt: appointment.cancelledAt ?? null,
    cancelledByRole: appointment.cancelledBy ? (sameId(appointment.cancelledBy, appointment.student) ? 'student' : 'advisor') : null,
    started: !isFuture(appointment),
    canChange: appointment.status === 'booked' && startsAt(appointment).getTime() - Date.now() >= CHANGE_CUTOFF_MS,
    ...(withNotes ? { meetingNotes: appointment.meetingNotes, notesUpdatedAt: appointment.notesUpdatedAt ?? null } : {})
  };
}

const populateAppointment = (query) => query.populate('advisor', 'fullName email').populate('student', 'fullName email student.studentId');

async function notify(recipient, title, message, type, appointment) {
  return createNotification({ recipient, title, message, type, relatedEntity: { model: 'AdvisingAppointment', id: appointment._id } });
}

// E8: three no-shows block booking for two weeks after the latest one.
async function bookingBlock(studentId) {
  const noShows = await AdvisingAppointment.find({ student: studentId, status: 'no_show' }).sort({ outcomeMarkedAt: -1 }).select('outcomeMarkedAt').lean();
  if (noShows.length < NO_SHOW_LIMIT) return { blocked: false, noShows: noShows.length };
  const latest = noShows[0].outcomeMarkedAt ?? new Date(0);
  const until = new Date(latest.getTime() + NO_SHOW_BLOCK_DAYS * 86400000);
  return until > new Date() ? { blocked: true, until, noShows: noShows.length } : { blocked: false, noShows: noShows.length };
}

function validateSlotFields({ date, startTime, endTime, mode, location, onlineLink }) {
  const fields = {};
  if (!isValidDate(date)) fields.date = 'Choose a valid date.';
  else if (date < campusToday()) fields.date = 'Past dates are not allowed.';
  if (!isValidTime(startTime)) fields.startTime = 'Choose a start time.';
  if (!isValidTime(endTime)) fields.endTime = 'Choose an end time.';
  if (!fields.startTime && !fields.endTime && toMinutes(endTime) <= toMinutes(startTime)) fields.endTime = 'The end time must be after the start time.';
  if (!fields.date && !fields.startTime && date === campusToday() && startTime <= campusNowTime()) fields.startTime = 'This time has already passed today.';
  if (!['in_person', 'online'].includes(mode)) fields.mode = 'Choose in person or online.';
  if (mode === 'in_person' && !String(location ?? '').trim()) fields.location = 'Enter the room or office.';
  if (mode === 'online') {
    const link = String(onlineLink ?? '').trim();
    if (!/^https:\/\/\S+$/i.test(link)) fields.onlineLink = 'Enter a meeting link starting with https://';
  }
  return fields;
}

async function overlappingSlots(advisorId, date, startTime, endTime, excludeId) {
  const sameDay = await AdvisingSlot.find({ advisor: advisorId, date, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).lean();
  return sameDay.filter((slot) => rangesOverlap(slot.startTime, slot.endTime, startTime, endTime));
}

// ---- Advisor: E1 publish, E2 edit/delete, my slots ----
export async function listMySlots(req, res) {
  const slots = await AdvisingSlot.find({ advisor: req.user._id, date: { $gte: campusToday() } }).sort({ date: 1, startTime: 1 }).lean();
  const bookings = await populateAppointment(AdvisingAppointment.find({ slot: { $in: slots.map((slot) => slot._id) }, status: 'booked' })).lean();
  const bySlot = new Map(bookings.map((booking) => [String(booking.slot), booking]));
  return res.json({ slots: slots.filter((slot) => slot.isBooked || isFuture(slot)).map((slot) => shapeSlot(slot, bySlot.get(String(slot._id)))), durations: DURATIONS });
}

// E1: the time range is split into back-to-back slots of the chosen duration.
export async function publishSlots(req, res) {
  const { date, startTime, endTime, durationMinutes, mode = 'in_person', location = '', onlineLink = '' } = req.body ?? {};
  const fields = validateSlotFields({ date, startTime, endTime, mode, location, onlineLink });
  const duration = Number(durationMinutes);
  if (!DURATIONS.includes(duration)) fields.durationMinutes = `Choose a duration: ${DURATIONS.join(', ')} minutes.`;
  if (!fields.startTime && !fields.endTime && !fields.durationMinutes && (toMinutes(endTime) - toMinutes(startTime)) % duration !== 0) {
    fields.endTime = `The time range must divide into ${duration}-minute slots.`;
  }
  if (Object.keys(fields).length) return res.status(400).json({ message: 'Check the highlighted fields.', fields });

  const clashes = await overlappingSlots(req.user._id, date, startTime, endTime);
  if (clashes.length) {
    return res.status(409).json({ message: `These times overlap your existing slot${clashes.length === 1 ? '' : 's'}: ${clashes.map((slot) => `${slot.startTime}–${slot.endTime}`).join(', ')}.` });
  }
  const slots = [];
  for (let minute = toMinutes(startTime); minute < toMinutes(endTime); minute += duration) {
    slots.push({
      advisor: req.user._id, date, startTime: fromMinutes(minute), endTime: fromMinutes(minute + duration), durationMinutes: duration,
      mode, location: mode === 'in_person' ? String(location).trim() : '', onlineLink: mode === 'online' ? String(onlineLink).trim() : ''
    });
  }
  const created = await AdvisingSlot.insertMany(slots);
  return res.status(201).json({ message: `${created.length} slot${created.length === 1 ? '' : 's'} published.`, slots: created.map((slot) => shapeSlot(slot)) });
}

export async function updateSlot(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid slot id.' });
  const slot = await AdvisingSlot.findOne({ _id: req.params.id, advisor: req.user._id });
  if (!slot) return res.status(404).json({ message: 'Slot not found.' });
  if (slot.isBooked) return res.status(409).json({ message: 'This slot is booked. Cancel the booking first, then edit the slot.' });
  const next = {
    date: req.body?.date ?? slot.date, startTime: req.body?.startTime ?? slot.startTime, endTime: req.body?.endTime ?? slot.endTime,
    mode: req.body?.mode ?? slot.mode, location: req.body?.location ?? slot.location, onlineLink: req.body?.onlineLink ?? slot.onlineLink
  };
  const fields = validateSlotFields(next);
  if (Object.keys(fields).length) return res.status(400).json({ message: 'Check the highlighted fields.', fields });
  const clashes = await overlappingSlots(req.user._id, next.date, next.startTime, next.endTime, slot._id);
  if (clashes.length) return res.status(409).json({ message: `This overlaps your slot ${clashes[0].startTime}–${clashes[0].endTime}.` });
  const changes = {
    date: next.date,
    startTime: next.startTime,
    endTime: next.endTime,
    mode: next.mode,
    durationMinutes: toMinutes(next.endTime) - toMinutes(next.startTime),
    location: next.mode === 'in_person' ? String(next.location).trim() : '',
    onlineLink: next.mode === 'online' ? String(next.onlineLink).trim() : ''
  };
  const updated = await AdvisingSlot.findOneAndUpdate({ _id: slot._id, isBooked: false }, { $set: changes }, { returnDocument: 'after' });
  if (!updated) return res.status(409).json({ message: 'This slot was just booked. Cancel the booking first, then edit the slot.' });
  return res.json({ message: 'Slot updated.', slot: shapeSlot(updated) });
}

export async function deleteSlot(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid slot id.' });
  const deleted = await AdvisingSlot.findOneAndDelete({ _id: req.params.id, advisor: req.user._id, isBooked: false });
  if (deleted) return res.json({ message: 'Slot deleted.' });
  const exists = await AdvisingSlot.exists({ _id: req.params.id, advisor: req.user._id });
  return res.status(exists ? 409 : 404).json({ message: exists ? 'This slot is booked. Cancel the booking first, then delete the slot.' : 'Slot not found.' });
}

// ---- Advising student: E3 view, E4 book, E5 cancel/reschedule ----
export async function getBookingOptions(req, res) {
  const advisorId = req.user.student?.assignedAdvisor;
  const advisor = advisorId ? await User.findById(advisorId).select('fullName email').lean() : null;
  const today = campusToday();
  const slots = advisor
    ? (await AdvisingSlot.find({ advisor: advisor._id, isBooked: false, date: { $gte: today, $lte: addDays(today, BOOKING_WINDOW_DAYS) } }).sort({ date: 1, startTime: 1 }).lean()).filter(isFuture)
    : [];
  const upcoming = await populateAppointment(AdvisingAppointment.findOne({ student: req.user._id, status: 'booked', date: { $gte: today } }).sort({ date: 1, startTime: 1 })).lean();
  const block = await bookingBlock(req.user._id);
  return res.json({
    advisor: advisor ? { id: advisor._id, fullName: advisor.fullName, email: advisor.email } : null,
    slots: slots.map((slot) => shapeSlot(slot)),
    upcoming: upcoming && isFuture(upcoming) ? shapeAppointment(upcoming) : null,
    block,
    reasons: MEETING_REASONS.map((value) => ({ value, label: REASON_LABELS[value] })),
    windowDays: BOOKING_WINDOW_DAYS
  });
}

function validateReason(reason, note) {
  if (!MEETING_REASONS.includes(reason)) return 'Choose the reason for the meeting.';
  if (reason === 'other' && !String(note ?? '').trim()) return 'Add a short note when the reason is "Other".';
  if (String(note ?? '').trim().length > 500) return 'Keep the note under 500 characters.';
  return null;
}

// Claims a free slot of the student's own advisor atomically (no double booking).
async function claimSlot(student, slotId) {
  if (!isId(slotId)) return { error: [400, 'Choose a slot.'] };
  const slot = await AdvisingSlot.findById(slotId);
  if (!slot || !sameId(slot.advisor, student.student?.assignedAdvisor)) return { error: [404, 'This slot is not one of your advisor\'s available slots.'] };
  if (!isFuture(slot)) return { error: [409, 'This slot has already started.'] };
  if (slot.date > addDays(campusToday(), BOOKING_WINDOW_DAYS)) return { error: [409, `You can book up to ${BOOKING_WINDOW_DAYS} days ahead.`] };
  const claimed = await AdvisingSlot.findOneAndUpdate({ _id: slot._id, isBooked: false }, { $set: { isBooked: true } }, { returnDocument: 'after' });
  if (!claimed) return { error: [409, 'Someone just booked this slot. Choose another one.'] };
  return { slot: claimed };
}

export async function bookSlot(req, res) {
  const { slotId, reason, note = '' } = req.body ?? {};
  const reasonError = validateReason(reason, note);
  if (reasonError) return res.status(400).json({ message: reasonError, fields: { reason: reasonError } });
  if (!req.user.student?.assignedAdvisor) return res.status(409).json({ message: 'You do not have an assigned advisor yet.' });
  const block = await bookingBlock(req.user._id);
  if (block.blocked) return res.status(403).json({ message: `You missed ${block.noShows} meetings, so booking is paused until ${block.until.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}.` });
  const upcoming = (await AdvisingAppointment.find({ student: req.user._id, status: 'booked', date: { $gte: campusToday() } }).lean()).filter(isFuture);
  if (upcoming.length) return res.status(409).json({ message: 'You already have an upcoming meeting. Cancel or reschedule it instead.' });

  const { slot, error } = await claimSlot(req.user, slotId);
  if (error) return res.status(error[0]).json({ message: error[1] });
  const appointment = await AdvisingAppointment.create({
    slot: slot._id, advisor: slot.advisor, student: req.user._id, date: slot.date, startTime: slot.startTime, endTime: slot.endTime,
    mode: slot.mode, location: slot.location, onlineLink: slot.onlineLink, reason, note: String(note).trim()
  });
  await Promise.all([
    notify(req.user._id, 'Advising meeting booked', `Your meeting is on ${whenText(slot)} (${placeText(slot)}).`, 'appointment_booked', appointment),
    notify(slot.advisor, 'New advising meeting', `${req.user.fullName} booked ${whenText(slot)} for ${REASON_LABELS[reason].toLowerCase()}.`, 'appointment_booked', appointment)
  ]);
  const saved = await populateAppointment(AdvisingAppointment.findById(appointment._id)).lean();
  return res.status(201).json({ message: 'Meeting booked.', appointment: shapeAppointment(saved) });
}

// E5 (student, up to 2 hours before) and E6 (advisor, with a reason): the slot becomes free again.
export async function cancelAppointment(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid meeting id.' });
  const appointment = await AdvisingAppointment.findOne({ _id: req.params.id, $or: [{ student: req.user._id }, { advisor: req.user._id }] });
  if (!appointment) return res.status(404).json({ message: 'Meeting not found.' });
  if (appointment.status !== 'booked') return res.status(409).json({ message: 'This meeting is no longer booked.' });
  if (!isFuture(appointment)) return res.status(409).json({ message: 'This meeting has already started.' });
  const isStudent = sameId(appointment.student, req.user._id);
  const reason = String(req.body?.reason ?? '').trim();
  if (isStudent && startsAt(appointment).getTime() - Date.now() < CHANGE_CUTOFF_MS) return res.status(409).json({ message: 'Meetings can be cancelled up to 2 hours before they start.' });
  if (!isStudent && !reason) return res.status(400).json({ message: 'Give the student a reason for the cancellation.', fields: { reason: 'Give a reason.' } });
  if (reason.length > 500) return res.status(400).json({ message: 'Keep the reason under 500 characters.' });

  const updated = await AdvisingAppointment.findOneAndUpdate({ _id: appointment._id, status: 'booked' }, { $set: { status: 'cancelled', cancelledBy: req.user._id, cancelReason: reason, cancelledAt: new Date() } }, { returnDocument: 'after' });
  if (!updated) return res.status(409).json({ message: 'This meeting is no longer booked.' });
  if (appointment.slot) await AdvisingSlot.updateOne({ _id: appointment.slot }, { $set: { isBooked: false } });
  if (isStudent) {
    await Promise.all([
      notify(appointment.advisor, 'Advising meeting cancelled', `${req.user.fullName} cancelled the meeting on ${whenText(appointment)}.${reason ? ` Reason: ${reason}` : ''}`, 'appointment_cancelled', appointment),
      notify(appointment.student, 'Advising meeting cancelled', `You cancelled your meeting on ${whenText(appointment)}.`, 'appointment_cancelled', appointment)
    ]);
  } else {
    await Promise.all([
      notify(appointment.student, 'Your advisor cancelled a meeting', `${req.user.fullName} cancelled your meeting on ${whenText(appointment)}. Reason: ${reason}`, 'appointment_cancelled', appointment),
      notify(appointment.advisor, 'Advising meeting cancelled', `You cancelled the meeting on ${whenText(appointment)}.`, 'appointment_cancelled', appointment)
    ]);
  }
  return res.json({ message: 'Meeting cancelled. The slot is free again.' });
}

export async function rescheduleAppointment(req, res) {
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid meeting id.' });
  const appointment = await AdvisingAppointment.findOne({ _id: req.params.id, student: req.user._id });
  if (!appointment) return res.status(404).json({ message: 'Meeting not found.' });
  if (appointment.status !== 'booked') return res.status(409).json({ message: 'This meeting is no longer booked.' });
  if (startsAt(appointment).getTime() - Date.now() < CHANGE_CUTOFF_MS) return res.status(409).json({ message: 'Meetings can be rescheduled up to 2 hours before they start.' });
  if (sameId(req.body?.slotId, appointment.slot)) return res.status(400).json({ message: 'Choose a different slot.' });

  const { slot, error } = await claimSlot(req.user, req.body?.slotId);
  if (error) return res.status(error[0]).json({ message: error[1] });
  const moved = await AdvisingAppointment.findOneAndUpdate({ _id: appointment._id, status: 'booked' }, { $set: { status: 'rescheduled', cancelledBy: req.user._id, cancelReason: 'Rescheduled by the student', cancelledAt: new Date() } });
  if (!moved) { await AdvisingSlot.updateOne({ _id: slot._id }, { $set: { isBooked: false } }); return res.status(409).json({ message: 'This meeting is no longer booked.' }); }
  if (appointment.slot) await AdvisingSlot.updateOne({ _id: appointment.slot }, { $set: { isBooked: false } });
  const next = await AdvisingAppointment.create({
    slot: slot._id, advisor: slot.advisor, student: req.user._id, date: slot.date, startTime: slot.startTime, endTime: slot.endTime,
    mode: slot.mode, location: slot.location, onlineLink: slot.onlineLink, reason: appointment.reason, note: appointment.note, rescheduledFrom: appointment._id
  });
  await AdvisingAppointment.updateOne({ _id: appointment._id }, { $set: { rescheduledTo: next._id } });
  await Promise.all([
    notify(req.user._id, 'Advising meeting rescheduled', `Your meeting moved from ${whenText(appointment)} to ${whenText(slot)} (${placeText(slot)}).`, 'appointment_rescheduled', next),
    notify(slot.advisor, 'Advising meeting rescheduled', `${req.user.fullName} moved their meeting from ${whenText(appointment)} to ${whenText(slot)}.`, 'appointment_rescheduled', next)
  ]);
  const saved = await populateAppointment(AdvisingAppointment.findById(next._id)).lean();
  return res.json({ message: 'Meeting rescheduled. Your old slot is free again.', appointment: shapeAppointment(saved) });
}

export async function listMyMeetings(req, res) {
  const meetings = await populateAppointment(AdvisingAppointment.find({ student: req.user._id }).sort({ date: -1, startTime: -1 }).limit(50)).lean();
  return res.json({ meetings: meetings.map((meeting) => shapeAppointment(meeting)) });
}

// ---- Advisor: E6 upcoming meetings, E8 outcome and private notes ----
export async function listAdvisorMeetings(req, res) {
  const scope = req.query.scope === 'past' ? 'past' : 'upcoming';
  const today = campusToday();
  const query = scope === 'upcoming'
    ? { advisor: req.user._id, status: 'booked', date: { $gte: addDays(today, -1) } }
    : { advisor: req.user._id, status: { $in: ['booked', 'attended', 'no_show'] }, date: { $lte: today } };
  const meetings = await populateAppointment(AdvisingAppointment.find(query).sort({ date: scope === 'upcoming' ? 1 : -1, startTime: scope === 'upcoming' ? 1 : -1 }).limit(100)).lean();
  const filtered = scope === 'upcoming' ? meetings.filter((meeting) => isFuture(meeting) || meeting.status === 'booked') : meetings.filter((meeting) => !isFuture(meeting));
  return res.json({ meetings: filtered.map((meeting) => shapeAppointment(meeting, { withNotes: true })) });
}

export async function markOutcome(req, res) {
  const { status } = req.body ?? {};
  if (!['attended', 'no_show'].includes(status)) return res.status(400).json({ message: 'Choose attended or no-show.' });
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid meeting id.' });
  const appointment = await AdvisingAppointment.findOne({ _id: req.params.id, advisor: req.user._id });
  if (!appointment) return res.status(404).json({ message: 'Meeting not found.' });
  if (!['booked', 'attended', 'no_show'].includes(appointment.status)) return res.status(409).json({ message: 'A cancelled meeting cannot be marked.' });
  if (isFuture(appointment)) return res.status(409).json({ message: 'You can mark the meeting once it has started.' });
  appointment.status = status;
  appointment.outcomeMarkedAt = new Date();
  await appointment.save();
  const block = status === 'no_show' ? await bookingBlock(appointment.student) : { blocked: false };
  if (block.blocked) {
    await notify(appointment.student, 'Booking paused for two weeks', `You missed ${block.noShows} advising meetings, so you cannot book until ${block.until.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}.`, 'appointment_blocked', appointment);
  }
  const saved = await populateAppointment(AdvisingAppointment.findById(appointment._id)).lean();
  return res.json({ message: status === 'attended' ? 'Marked as attended.' : `Marked as no-show.${block.blocked ? ' The student cannot book for two weeks.' : ''}`, appointment: shapeAppointment(saved, { withNotes: true }) });
}

export async function saveNotes(req, res) {
  const notes = String(req.body?.notes ?? '');
  if (notes.trim().length > 4000) return res.status(400).json({ message: 'Keep the notes under 4000 characters.' });
  if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid meeting id.' });
  const appointment = await AdvisingAppointment.findOneAndUpdate(
    { _id: req.params.id, advisor: req.user._id, status: { $in: ['booked', 'attended', 'no_show'] } },
    { $set: { meetingNotes: notes.trim(), notesUpdatedAt: new Date() } }, { returnDocument: 'after' }
  );
  if (!appointment) return res.status(404).json({ message: 'Meeting not found.' });
  return res.json({ message: 'Notes saved. Only advisors and the coordinator can see them.', notesUpdatedAt: appointment.notesUpdatedAt });
}

// ---- E9: a student's meeting history with notes (advisors and the coordinator) ----
export async function getStudentHistory(req, res) {
  const key = String(req.params.studentId ?? '').trim();
  const student = await User.findOne({
    role: { $in: [Role.ADVISING_STUDENT, Role.NORMAL_STUDENT] },
    $or: [...(isId(key) ? [{ _id: key }] : []), { 'student.studentId': key }]
  }).select('fullName student.studentId').lean();
  if (!student) return res.status(404).json({ message: 'Student not found.' });
  const meetings = await populateAppointment(AdvisingAppointment.find({ student: student._id, status: { $in: ['booked', 'attended', 'no_show', 'cancelled'] } }).sort({ date: -1, startTime: -1 })).lean();
  return res.json({ student: { id: student._id, fullName: student.fullName, studentId: student.student?.studentId }, meetings: meetings.map((meeting) => shapeAppointment(meeting, { withNotes: true })) });
}

// ---- E10: every meeting with filters, and advisor statistics (coordinator) ----
export async function listAllMeetings(req, res) {
  const { advisor, status, from, to } = req.query;
  const query = {};
  if (advisor && isId(advisor)) query.advisor = advisor;
  if (status && ['booked', 'cancelled', 'rescheduled', 'attended', 'no_show'].includes(status)) query.status = status;
  if ((from && isValidDate(from)) || (to && isValidDate(to))) query.date = { ...(isValidDate(from) ? { $gte: from } : {}), ...(isValidDate(to) ? { $lte: to } : {}) };
  const [meetings, advisors] = await Promise.all([
    populateAppointment(AdvisingAppointment.find(query).sort({ date: -1, startTime: -1 }).limit(300)).lean(),
    User.find({ role: Role.ADVISOR, isActive: true }).select('fullName email').sort({ fullName: 1 }).lean()
  ]);
  // Statistics over the same filters (rescheduled bookings are counted once, as their new booking).
  const counted = meetings.filter((meeting) => meeting.status !== 'rescheduled');
  const perAdvisor = new Map();
  const reasons = new Map();
  counted.forEach((meeting) => {
    const key = String(meeting.advisor?._id);
    const entry = perAdvisor.get(key) ?? { advisor: { id: meeting.advisor?._id, fullName: meeting.advisor?.fullName ?? 'Unknown' }, total: 0, attended: 0, noShow: 0, cancelled: 0, upcoming: 0 };
    entry.total += 1;
    if (meeting.status === 'attended') entry.attended += 1;
    if (meeting.status === 'no_show') entry.noShow += 1;
    if (meeting.status === 'cancelled') entry.cancelled += 1;
    if (meeting.status === 'booked') entry.upcoming += 1;
    perAdvisor.set(key, entry);
    reasons.set(meeting.reason, (reasons.get(meeting.reason) ?? 0) + 1);
  });
  const statistics = {
    perAdvisor: [...perAdvisor.values()].map((entry) => ({ ...entry, noShowRate: entry.attended + entry.noShow ? Math.round((entry.noShow / (entry.attended + entry.noShow)) * 100) : null })).sort((a, b) => b.total - a.total),
    reasons: [...reasons.entries()].map(([reason, count]) => ({ reason, label: REASON_LABELS[reason], count })).sort((a, b) => b.count - a.count),
    total: counted.length
  };
  return res.json({ meetings: meetings.map((meeting) => shapeAppointment(meeting, { withNotes: true })), advisors: advisors.map((item) => ({ id: item._id, fullName: item.fullName })), statistics });
}

// E7: the day-before reminder, run by the server's background job (once per meeting and person).
export async function sendAppointmentReminders() {
  const tomorrow = addDays(campusToday(), 1);
  const due = await AdvisingAppointment.find({ status: 'booked', date: tomorrow, reminderSentAt: { $exists: false } }).populate('advisor student', 'fullName').lean();
  for (const meeting of due) {
    await Promise.all([
      createNotification({ recipient: meeting.student._id, title: 'Advising meeting tomorrow', message: `Reminder: your meeting with ${meeting.advisor.fullName} is tomorrow at ${meeting.startTime} (${placeText(meeting)}).`, type: 'appointment_reminder', relatedEntity: { model: 'AdvisingAppointment', id: meeting._id }, dedupeKey: `appointment-reminder:${meeting._id}:student` }),
      createNotification({ recipient: meeting.advisor._id, title: 'Advising meeting tomorrow', message: `Reminder: ${meeting.student.fullName} meets you tomorrow at ${meeting.startTime}.`, type: 'appointment_reminder', relatedEntity: { model: 'AdvisingAppointment', id: meeting._id }, dedupeKey: `appointment-reminder:${meeting._id}:advisor` })
    ]);
    await AdvisingAppointment.updateOne({ _id: meeting._id }, { $set: { reminderSentAt: new Date() } });
  }
  return due.length;
}
