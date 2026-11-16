import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import ScheduleActivity from '../models/ScheduleActivity.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { findProcessingBlockers, validateSchedule } from './advisingDraftWorkflowController.js';

async function getAdvisingScheduleForStaff(req, res) {
  if (![Role.ADVISOR, Role.COORDINATOR].includes(req.user.role)) {
    res.status(403).json({ message: 'Advisor or Coordinator access is required.' });
    return null;
  }
  if (!mongoose.isValidObjectId(req.params.scheduleId)) {
    res.status(400).json({ message: 'A valid schedule ID is required.' });
    return null;
  }
  const schedule = await StudentSchedule.findById(req.params.scheduleId).populate({
    path: 'student',
    select: 'fullName role student.studentId student.assignedAdvisor'
  });
  if (!schedule || schedule.student?.role !== Role.ADVISING_STUDENT) {
    res.status(404).json({ message: 'Advising schedule was not found.' });
    return null;
  }
  if (req.user.role === Role.ADVISOR && String(schedule.student.student?.assignedAdvisor) !== String(req.user._id)) {
    res.status(403).json({ message: 'Advisors may process or reopen only schedules for their assigned students.' });
    return null;
  }
  return schedule;
}

// Req 81: process a valid advising schedule. Processing finalizes it; it is blocked until the
// schedule was reviewed, has no validation issues, and no slot-change request or approval is pending.
export async function processAdvisingSchedule(req, res, next) {
  try {
    const schedule = await getAdvisingScheduleForStaff(req, res);
    if (!schedule) return;
    if (schedule.status === 'processed') return res.status(409).json({ message: 'This schedule is already processed.' });
    const student = await User.findById(schedule.student._id).select('fullName email role student').lean();
    const { issues } = await validateSchedule(schedule, student);
    const blockers = await findProcessingBlockers(schedule, student, issues);
    if (blockers.length > 0) {
      return res.status(409).json({
        message: blockers.length === 1 ? `This schedule cannot be processed yet. ${blockers[0].message}` : `This schedule cannot be processed yet. ${blockers.length} things still need attention.`,
        blockers
      });
    }
    // One conditional write: if anyone edited the schedule or changed its status since it was checked,
    // nothing changes and the staff member is asked to check again.
    const processed = await StudentSchedule.findOneAndUpdate(
      { _id: schedule._id, status: 'ready_for_student_review', updatedAt: schedule.updatedAt },
      { $set: { status: 'processed', processedAt: new Date() }, $unset: { reopeningReason: 1 } }
    );
    if (!processed) return res.status(409).json({ message: 'The schedule changed while it was being checked. Check it again before processing it.' });
    return res.json({
      message: `${student.fullName}'s schedule is processed. They can now view and download the final schedule.`,
      scheduleId: String(processed._id),
      scheduleVersion: processed.scheduleVersion
    });
  } catch (error) { return next(error); }
}

// Req 82: reopen a processed advising schedule with a required reason. It goes back to Draft, so the
// student cannot see it until it is completed, validated and marked Ready for Student Review again.
export async function reopenAdvisingSchedule(req, res, next) {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!reason) return res.status(400).json({ message: 'A reason is required to reopen a schedule.' });
    if (reason.length > 1000) return res.status(400).json({ message: 'The reopening reason must be 1,000 characters or fewer.' });
    const schedule = await getAdvisingScheduleForStaff(req, res);
    if (!schedule) return;
    if (schedule.status !== 'processed') return res.status(409).json({ message: 'Only a processed schedule can be reopened.' });
    // Conditional write: if two staff members reopen at the same time, only the first one succeeds,
    // so the history records one reopening.
    const reopened = await StudentSchedule.findOneAndUpdate(
      { _id: schedule._id, status: 'processed' },
      { $set: { status: 'draft', reopeningReason: reason }, $unset: { processedAt: 1 } }
    );
    if (!reopened) return res.status(409).json({ message: 'This schedule was already reopened. Look it up again to see its current status.' });
    return res.json({
      message: `${schedule.student.fullName}'s schedule is reopened and back to Draft. They cannot see it until you mark it Ready for Student Review again.`,
      scheduleId: String(reopened._id),
      scheduleVersion: reopened.scheduleVersion
    });
  } catch (error) { return next(error); }
}

// Builds the history filter from the query (student, req 124 filters, req 125 search).
// Returns { filter } or { status, message } when the query is not allowed or invalid.
async function buildActivityFilter(req) {
  if (![Role.COORDINATOR, Role.ADMINISTRATOR].includes(req.user.role)) return { status: 403, message: 'Coordinator or Administrator access is required.' };
  let studentIds;
  if (req.query.studentId) {
    const student = await User.findOne({ role: Role.ADVISING_STUDENT, 'student.studentId': String(req.query.studentId).trim() }).select('_id');
    if (!student) return { status: 404, message: 'Advising student was not found.' };
    studentIds = [student._id];
  } else {
    studentIds = await User.find({ role: Role.ADVISING_STUDENT }).distinct('_id');
  }
  const filter = { student: { $in: studentIds } };
  // Req 124: filter by action type and date range.
  if (req.query.action) {
    const action = String(req.query.action).trim();
    if (!['processed', 'reopened'].includes(action)) return { status: 400, message: 'Action type must be processed or reopened.' };
    filter.action = action;
  }
  if (req.query.from || req.query.to) {
    const from = req.query.from ? new Date(String(req.query.from)) : null;
    const to = req.query.to ? new Date(String(req.query.to)) : null;
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) return { status: 400, message: 'The date range is invalid.' };
    if (from && to && from > to) return { status: 400, message: 'The start date must be on or before the end date.' };
    filter.occurredAt = {};
    if (from) filter.occurredAt.$gte = from;
    if (to) filter.occurredAt.$lte = to;
  }
  // Req 125: search by student ID or staff member's name or GUC email (case-insensitive, partial match).
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  if (search) {
    if (search.length > 100) return { status: 400, message: 'The search text must be 100 characters or fewer.' };
    const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$and = [{ $or: [{ studentId: pattern }, { staffFullName: pattern }, { staffEmail: pattern }] }];
  }
  return { filter, studentFilter: { student: { $in: studentIds } } };
}

const EXPORT_COLUMNS = ['Student ID', 'Action', 'Schedule version', 'Staff full name', 'Staff GUC email', 'Staff role', 'Date and time', 'Reopening reason'];

// One CSV cell: quoted, inner quotes doubled, and a leading = + - @ neutralised so
// spreadsheet apps do not run it as a formula. Student IDs like 64-12345 start with a digit, so they are unaffected.
function csvCell(value) {
  let text = value === undefined || value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function formatActivityDate(date) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  }).format(new Date(date));
}

export function scheduleActivityToCsv(activities) {
  const rows = activities.map((item) => [
    item.studentId,
    item.action === 'processed' ? 'Schedule processed' : 'Schedule reopened',
    item.scheduleVersion,
    item.staffFullName,
    item.staffEmail,
    String(item.staffRole || '').replaceAll('_', ' '),
    formatActivityDate(item.occurredAt),
    item.reopeningReason
  ]);
  // The byte-order mark lets Excel read Arabic names correctly.
  return `﻿${[EXPORT_COLUMNS, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

// Req 126: export the displayed history (every entry matching the current filters and search) as a CSV file.
export async function exportScheduleActivity(req, res, next) {
  try {
    const built = await buildActivityFilter(req);
    if (!built.filter) return res.status(built.status).json({ message: built.message });
    const activities = await ScheduleActivity.find(built.filter).sort({ occurredAt: -1, _id: -1 }).lean();
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="schedule-activity-history-${date}.csv"`);
    return res.send(scheduleActivityToCsv(activities));
  } catch (error) { return next(error); }
}

export async function listScheduleActivity(req, res, next) {
  try {
    const built = await buildActivityFilter(req);
    if (!built.filter) return res.status(built.status).json({ message: built.message });
    const { filter } = built;
    if (req.query.cursor) {
      let cursor;
      try { cursor = JSON.parse(Buffer.from(String(req.query.cursor), 'base64url').toString('utf8')); }
      catch { return res.status(400).json({ message: 'Invalid activity-history cursor.' }); }
      const occurredAt = new Date(cursor.occurredAt);
      if (!mongoose.isValidObjectId(cursor.id) || Number.isNaN(occurredAt.getTime())) return res.status(400).json({ message: 'Invalid activity-history cursor.' });
      filter.$or = [{ occurredAt: { $lt: occurredAt } }, { occurredAt, _id: { $lt: cursor.id } }];
    }
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(250, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 100));
    const [activities, total, overallTotal] = await Promise.all([
      ScheduleActivity.find(filter).sort({ occurredAt: -1, _id: -1 }).skip(req.query.cursor ? 0 : (page - 1) * pageSize).limit(pageSize).lean(),
      ScheduleActivity.countDocuments(filter),
      // How many entries exist before the filters and search are applied, for "Showing X of Y".
      ScheduleActivity.countDocuments(built.studentFilter)
    ]);
    const last = activities.at(-1);
    const nextCursor = activities.length === pageSize && last
      ? Buffer.from(JSON.stringify({ occurredAt: last.occurredAt, id: String(last._id) })).toString('base64url')
      : null;
    return res.json({ activities, page, pageSize, total, overallTotal, hasMore: req.query.cursor ? activities.length === pageSize : page * pageSize < total, nextCursor });
  } catch (error) { return next(error); }
}
