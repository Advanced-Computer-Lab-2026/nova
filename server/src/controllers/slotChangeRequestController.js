import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Notification from '../models/Notification.js';
import StudentSchedule from '../models/StudentSchedule.js';
import SlotChangeRequest, {
  MAX_SLOT_CHANGE_NOTE_LENGTH,
  SlotChangeStatus,
  SlotChangeStatusLabel,
  slotChangeStatusValues
} from '../models/SlotChangeRequest.js';
import User from '../models/User.js';
import { notifyAssignedAdvisor } from '../services/notificationService.js';
import { assertOneGroupPerType } from '../services/scheduleSlotAssignmentService.js';
import {
  buildScheduleView,
  findCurrentSchedule,
  isVisibleToStudent,
  ScheduleStatus,
  TEACHING_DAYS,
  toMinutes
} from '../services/scheduleViewService.js';

const createFields = ['courseId', 'slotId', 'preferenceNote'];

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function handleError(error, res, next) {
  if (error.status) {
    return res.status(error.status).json({ message: error.message });
  }
  if (error.code === 11000) {
    return res.status(409).json({ message: 'You already have a pending request for this slot.' });
  }
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ message: 'Validation failed', errors: [error.message] });
  }
  return next(error);
}

// The slot details shown to users, from a resolved schedule slot or a saved snapshot.
function slotView(slot) {
  if (!slot) {
    return null;
  }
  return {
    slotId: slot.slotId,
    type: slot.type,
    groupNumber: slot.groupNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room
  };
}

// Loads the student's current schedule and works out whether a slot change may be
// requested now (req 40): only while the completed schedule is Ready for Student Review
// and before the term's advising deadline.
async function loadReviewState(student) {
  const schedule = await findCurrentSchedule(student._id);

  if (!schedule) {
    return { canRequest: false, reason: 'You do not have a schedule to review yet.' };
  }

  const { view, issues } = buildScheduleView(schedule, student);

  // Incomplete drafts stay hidden from the student (req 31), so nothing about them is returned.
  if (!isVisibleToStudent(student, schedule, issues)) {
    return { canRequest: false, reason: 'Your schedule is not ready for review yet.' };
  }

  const term = await AcademicTerm.findById(schedule.term?._id).select('advisingDeadline');
  const deadline = term?.advisingDeadline ?? null;
  const base = { schedule, view, deadline };

  if (schedule.status === ScheduleStatus.PROCESSED) {
    return {
      ...base,
      canRequest: false,
      reason: 'Your schedule has already been processed, so slot changes can no longer be requested.'
    };
  }

  if (!deadline || new Date() > deadline) {
    return {
      ...base,
      canRequest: false,
      reason: 'The advising deadline for this term has passed, so slot changes can no longer be requested.'
    };
  }

  return { ...base, canRequest: true, reason: null };
}

// The shape of one request as the student sees it (req 41).
function myRequestView(request) {
  return {
    id: request._id,
    course: request.course
      ? { id: request.course._id, code: request.course.code, name: request.course.name }
      : null,
    componentType: request.componentType,
    currentSlot: slotView(request.currentSlot),
    preferenceNote: request.preferenceNote || '',
    status: request.status,
    statusLabel: SlotChangeStatusLabel[request.status],
    submittedAt: request.createdAt,
    withdrawnAt: request.withdrawnAt ?? null,
    response: request.response?.respondedAt
      ? {
          note: request.response.note || '',
          respondedAt: request.response.respondedAt,
          respondedBy: request.response.respondedBy
            ? {
                fullName: request.response.respondedBy.fullName,
                role: request.response.respondedBy.role
              }
            : null,
          replacementSlot: slotView(request.response.replacementSlot)
        }
      : null
  };
}

// Req 40 (form data): the student's review-ready schedule, the slots they may ask to change,
// the advising deadline, and whether a request can be made right now (with the reason if not).
export async function getMyRequestOptions(req, res, next) {
  try {
    const state = await loadReviewState(req.user);

    if (!state.view) {
      return res.status(200).json({ canRequest: false, reason: state.reason, deadline: null, schedule: null });
    }

    const pending = await SlotChangeRequest.find({
      schedule: state.schedule._id,
      status: SlotChangeStatus.PENDING
    }).select('currentSlot.slotId');
    const pendingSlotIds = new Set(pending.map((request) => String(request.currentSlot.slotId)));

    return res.status(200).json({
      canRequest: state.canRequest,
      reason: state.reason,
      deadline: state.deadline,
      schedule: {
        id: state.view.id,
        status: state.view.status,
        term: state.view.term,
        courses: state.view.courses.map((course) => ({
          courseId: course.courseId,
          code: course.code,
          name: course.name,
          slots: course.slots.map((slot) => ({
            ...slotView(slot),
            hasPendingRequest: pendingSlotIds.has(String(slot.slotId))
          }))
        }))
      }
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 40: request a change to one assigned lecture, tutorial or lab slot, with an optional
// preference note. The student cannot change the slot directly; this only creates a request.
export async function createSlotChangeRequest(req, res, next) {
  try {
    const body = req.body;

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ message: 'Request body must be a valid object.' });
    }

    const unexpected = Object.keys(body).filter((field) => !createFields.includes(field));
    if (unexpected.length > 0) {
      return res.status(400).json({ message: 'Unexpected fields in request body.', fields: unexpected });
    }

    const { courseId, slotId } = body;
    if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(slotId)) {
      return res.status(400).json({ message: 'Choose the course and the slot you want to change.' });
    }

    const note = body.preferenceNote ?? '';
    if (typeof note !== 'string') {
      return res.status(400).json({ message: 'The preference note must be text.' });
    }
    if (note.trim().length > MAX_SLOT_CHANGE_NOTE_LENGTH) {
      return res.status(400).json({
        message: `The preference note can be at most ${MAX_SLOT_CHANGE_NOTE_LENGTH} characters.`
      });
    }

    const state = await loadReviewState(req.user);
    if (!state.canRequest) {
      return res.status(409).json({ message: state.reason });
    }

    const entry = state.schedule.courses.find((item) => item.course?._id?.equals(courseId));
    const course = state.view.courses.find((item) => String(item.courseId) === String(courseId));
    if (!entry || !course) {
      return res.status(404).json({ message: 'This course is not in your schedule.' });
    }

    const slot = course.slots.find((item) => String(item.slotId) === String(slotId));
    if (!slot) {
      return res.status(404).json({ message: 'This slot is not assigned to you for this course.' });
    }

    const existing = await SlotChangeRequest.exists({
      schedule: state.schedule._id,
      'currentSlot.slotId': slot.slotId,
      status: SlotChangeStatus.PENDING
    });
    if (existing) {
      return res.status(409).json({ message: 'You already have a pending request for this slot.' });
    }

    const request = await SlotChangeRequest.create({
      student: req.user._id,
      schedule: state.schedule._id,
      term: state.schedule.term._id,
      course: entry.course._id,
      offering: entry.offering._id,
      componentType: slot.type,
      currentSlot: slotView(slot),
      preferenceNote: note.trim()
    });

    await request.populate('course', 'code name');
    try {
      await notifyAssignedAdvisor({
        studentId: req.user._id,
        event: 'slot_change_submitted',
        relatedEntity: { model: 'SlotChangeRequest', id: request._id }
      });
    } catch (notificationError) {
      console.error('Advisor slot-change notification failed:', notificationError.message);
    }

    return res.status(201).json({
      message: 'Your slot-change request was submitted.',
      request: myRequestView(request)
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 41: the student's slot-change requests, their statuses and the staff response,
// including the approved replacement slot.
export async function listMySlotChangeRequests(req, res, next) {
  try {
    const requests = await SlotChangeRequest.find({ student: req.user._id })
      .sort({ createdAt: -1 })
      .populate('course', 'code name')
      .populate('response.respondedBy', 'fullName role');

    return res.status(200).json({ requests: requests.map(myRequestView) });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 42: withdraw one of the student's own requests. Only a Pending request may be withdrawn;
// the status check and the change happen in one database step, so it cannot race an approval.
export async function withdrawMySlotChangeRequest(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid request ID.' });
    }

    const withdrawn = await SlotChangeRequest.findOneAndUpdate(
      { _id: id, student: req.user._id, status: SlotChangeStatus.PENDING },
      { $set: { status: SlotChangeStatus.WITHDRAWN, withdrawnAt: new Date() } },
      { returnDocument: 'after' }
    )
      .populate('course', 'code name')
      .populate('response.respondedBy', 'fullName role');

    if (withdrawn) {
      try {
        await notifyAssignedAdvisor({
          studentId: req.user._id,
          event: 'slot_change_withdrawn',
          relatedEntity: { model: 'SlotChangeRequest', id: withdrawn._id }
        });
      } catch (notificationError) {
        console.error('Advisor slot-change withdrawal notification failed:', notificationError.message);
      }
      return res.status(200).json({
        message: 'Your request was withdrawn.',
        request: myRequestView(withdrawn)
      });
    }

    const request = await SlotChangeRequest.findOne({ _id: id, student: req.user._id }).select('status');
    if (!request) {
      return res.status(404).json({ message: 'Request not found.' });
    }

    return res.status(409).json({
      message: `Only a Pending request can be withdrawn. This request is already ${SlotChangeStatusLabel[request.status]}.`
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

/* ==========================================================================
 * Advisors and Coordinators (reqs 43-46)
 * ========================================================================== */

const STUDENT_FIELDS = 'fullName email student.studentId student.major student.assignedAdvisor';
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Req 43: an Advisor sees requests from the advising students currently assigned to them;
// a Coordinator sees every advising-student request. Returns a query condition, or null
// when the user can see no student at all.
async function visibleStudentIds(user) {
  if (user.role === Role.COORDINATOR) {
    return null; // no restriction
  }
  const students = await User.find({
    role: Role.ADVISING_STUDENT,
    'student.assignedAdvisor': user._id
  }).select('_id');
  return students.map((student) => student._id);
}

// Loads one request the current Advisor or Coordinator is allowed to see, or throws 404.
// A request outside the Advisor's students gets the same answer as a missing one, so
// nothing about other students is revealed.
async function findVisibleRequest(user, id) {
  if (!mongoose.isValidObjectId(id)) {
    throw httpError(400, 'Invalid request ID.');
  }
  const request = await SlotChangeRequest.findById(id)
    .populate({ path: 'student', select: STUDENT_FIELDS, populate: { path: 'student.assignedAdvisor', select: 'fullName email' } })
    .populate('course', 'code name')
    .populate('term', 'academicYear season advisingDeadline')
    .populate('response.respondedBy', 'fullName role');

  if (!request) {
    throw httpError(404, 'Request not found.');
  }

  if (user.role === Role.ADVISOR) {
    const advisorId = request.student?.student?.assignedAdvisor?._id;
    if (!advisorId || !advisorId.equals(user._id)) {
      throw httpError(404, 'Request not found.');
    }
  }

  return request;
}

function studentSummary(student) {
  if (!student) return null;
  const advisor = student.student?.assignedAdvisor;
  return {
    id: student._id,
    studentId: student.student?.studentId ?? null,
    fullName: student.fullName,
    email: student.email,
    major: student.student?.major ?? null,
    advisor: advisor?._id ? { id: advisor._id, fullName: advisor.fullName, email: advisor.email } : null
  };
}

// One row of the staff list (req 43).
function staffRowView(request) {
  return {
    id: request._id,
    student: studentSummary(request.student),
    course: request.course
      ? { id: request.course._id, code: request.course.code, name: request.course.name }
      : null,
    componentType: request.componentType,
    currentSlot: slotView(request.currentSlot),
    hasPreferenceNote: Boolean(request.preferenceNote),
    status: request.status,
    statusLabel: SlotChangeStatusLabel[request.status],
    submittedAt: request.createdAt
  };
}

// The full request (req 46).
function staffDetailView(request) {
  return {
    ...staffRowView(request),
    preferenceNote: request.preferenceNote || '',
    term: request.term
      ? { id: request.term._id, academicYear: request.term.academicYear, season: request.term.season, advisingDeadline: request.term.advisingDeadline }
      : null,
    withdrawnAt: request.withdrawnAt ?? null,
    updatedAt: request.updatedAt,
    response: myRequestView(request).response
  };
}

// Parses "YYYY-MM-DD" as the start (or end) of that day. Returns undefined for no value.
function parseDay(value, endOfDay) {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return null;
  const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Reqs 43, 44, 45: the list of requests the user may see, narrowed by an optional search
// (student ID, student name or course code) and filters (status, Advisor, course and
// submission date). Search and filters all apply together.
export async function listSlotChangeRequests(req, res, next) {
  try {
    const { search = '', status = '', advisor = '', course = '', submittedFrom = '', submittedTo = '' } = req.query;
    const conditions = [];

    const visible = await visibleStudentIds(req.user);
    if (visible) {
      conditions.push({ student: { $in: visible } });
    }

    if (status) {
      if (!slotChangeStatusValues.includes(status)) {
        return res.status(400).json({ message: `Status must be one of: ${slotChangeStatusValues.join(', ')}.` });
      }
      conditions.push({ status });
    }

    if (advisor) {
      if (!mongoose.isValidObjectId(advisor)) {
        return res.status(400).json({ message: 'Invalid Advisor.' });
      }
      const advisorStudents = await User.find({
        role: Role.ADVISING_STUDENT,
        'student.assignedAdvisor': advisor
      }).select('_id');
      conditions.push({ student: { $in: advisorStudents.map((student) => student._id) } });
    }

    if (course) {
      if (!mongoose.isValidObjectId(course)) {
        return res.status(400).json({ message: 'Invalid course.' });
      }
      conditions.push({ course });
    }

    const from = parseDay(submittedFrom, false);
    const to = parseDay(submittedTo, true);
    if (from === null || to === null) {
      return res.status(400).json({ message: 'Submission dates must use the YYYY-MM-DD format.' });
    }
    if (from && to && from > to) {
      return res.status(400).json({ message: 'The "from" date must be on or before the "to" date.' });
    }
    if (from || to) {
      conditions.push({ createdAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } });
    }

    const text = String(search).trim();
    if (text) {
      const pattern = new RegExp(escapeRegex(text), 'i');
      const [students, courses] = await Promise.all([
        User.find({
          role: Role.ADVISING_STUDENT,
          $or: [{ 'student.studentId': pattern }, { fullName: pattern }]
        }).select('_id'),
        Course.find({ code: pattern }).select('_id')
      ]);
      conditions.push({
        $or: [
          { student: { $in: students.map((student) => student._id) } },
          { course: { $in: courses.map((item) => item._id) } }
        ]
      });
    }

    const requests = await SlotChangeRequest.find(conditions.length ? { $and: conditions } : {})
      .sort({ createdAt: -1 })
      .populate({ path: 'student', select: STUDENT_FIELDS, populate: { path: 'student.assignedAdvisor', select: 'fullName email' } })
      .populate('course', 'code name');

    return res.status(200).json({ requests: requests.map(staffRowView) });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 45: the choices for the filter dropdowns. An Advisor only sees their own students'
// requests, so their Advisor choice is themselves.
export async function getSlotChangeFilterOptions(req, res, next) {
  try {
    const visible = await visibleStudentIds(req.user);
    const scope = visible ? { student: { $in: visible } } : {};

    const [advisors, courseIds] = await Promise.all([
      req.user.role === Role.COORDINATOR
        ? User.find({ role: Role.ADVISOR, isInAdvisingSystem: true }).select('fullName email').sort({ fullName: 1 })
        : Promise.resolve([req.user]),
      SlotChangeRequest.distinct('course', scope)
    ]);
    const courses = await Course.find({ _id: { $in: courseIds } }).select('code name').sort({ code: 1 });

    return res.status(200).json({
      statuses: slotChangeStatusValues.map((value) => ({ value, label: SlotChangeStatusLabel[value] })),
      advisors: advisors.map((advisor) => ({ id: advisor._id, fullName: advisor.fullName, email: advisor.email })),
      courses: courses.map((course) => ({ id: course._id, code: course.code, name: course.name }))
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 46: open one request from the results to see its details.
export async function getSlotChangeRequest(req, res, next) {
  try {
    const request = await findVisibleRequest(req.user, req.params.id);
    return res.status(200).json({ request: staffDetailView(request) });
  } catch (error) {
    return handleError(error, res, next);
  }
}

/* ==========================================================================
 * Comparing alternatives and deciding (reqs 47, 48)
 * ========================================================================== */

const decisionFields = ['decision', 'replacementSlotId', 'responseNote'];

function normalizeDay(day) {
  const text = String(day ?? '').trim();
  return [...TEACHING_DAYS, 'Friday'].find((name) => name.toLowerCase() === text.toLowerCase()) ?? text;
}

function overlaps(a, b) {
  return (
    normalizeDay(a.day) === normalizeDay(b.day) &&
    toMinutes(a.startTime) < toMinutes(b.endTime) &&
    toMinutes(b.startTime) < toMinutes(a.endTime)
  );
}

function offeringSlotView(slot) {
  return {
    slotId: slot._id,
    type: slot.type,
    groupNumber: slot.groupNumber,
    day: normalizeDay(slot.day),
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room,
    maximumCapacity: slot.maximumCapacity,
    assignedStudentCount: slot.assignedStudentCount ?? 0,
    remainingSeats: Math.max(0, (slot.maximumCapacity ?? 0) - (slot.assignedStudentCount ?? 0))
  };
}

// Every class of the student's schedule except the slot being replaced, as
// { code, type, groupNumber, day, startTime, endTime }, read from the offerings.
// `session` is passed when this runs inside the approval transaction.
async function otherSessionsOf(schedule, request, session) {
  const offeringIds = schedule.courses.map((entry) => entry.offering);
  const [offerings, courses] = await Promise.all([
    CourseOffering.find({ _id: { $in: offeringIds } }).session(session ?? null),
    Course.find({ _id: { $in: schedule.courses.map((entry) => entry.course) } }).select('code').session(session ?? null)
  ]);
  const offeringById = new Map(offerings.map((offering) => [String(offering._id), offering]));
  const codeById = new Map(courses.map((course) => [String(course._id), course.code]));

  return schedule.courses.flatMap((entry) => {
    const offering = offeringById.get(String(entry.offering));
    if (!offering) return [];
    return entry.slots
      .filter((slotId) => !slotId.equals(request.currentSlot.slotId))
      .map((slotId) => offering.slots.id(slotId))
      .filter(Boolean)
      .map((slot) => ({
        code: codeById.get(String(entry.course)) ?? 'Course',
        type: slot.type,
        groupNumber: slot.groupNumber,
        day: normalizeDay(slot.day),
        startTime: slot.startTime,
        endTime: slot.endTime
      }));
  });
}

function clashLabel(clash) {
  return `${clash.code} ${clash.type} ${clash.groupNumber} (${clash.day} ${clash.startTime}–${clash.endTime})`;
}

// Why the request cannot be decided right now, or null when it can.
function decisionBlocker(request, schedule) {
  if (request.status !== SlotChangeStatus.PENDING) {
    return `This request is already ${SlotChangeStatusLabel[request.status]}.`;
  }
  if (!schedule || schedule.status !== ScheduleStatus.READY_FOR_STUDENT_REVIEW) {
    return "The student's schedule is no longer Ready for Student Review, so it cannot be changed.";
  }
  const entry = schedule.courses.find((item) => item.offering.equals(request.offering));
  if (!entry || !entry.slots.some((slotId) => slotId.equals(request.currentSlot.slotId))) {
    return "The student's schedule no longer has this slot. It may have been changed since the request was made.";
  }
  return null;
}

// Req 47: compare the student's current slot with the other groups of the same type for
// this course, showing the seats left and any clash with the rest of the student's timetable.
export async function getSlotChangeAlternatives(req, res, next) {
  try {
    const request = await findVisibleRequest(req.user, req.params.id);
    const [schedule, offering] = await Promise.all([
      StudentSchedule.findById(request.schedule),
      CourseOffering.findById(request.offering)
    ]);

    if (!offering) {
      return res.status(409).json({ message: 'The course offering of this request no longer exists.' });
    }

    const entry = schedule?.courses.find((item) => item.offering.equals(request.offering));
    const assignedToStudent = new Set((entry?.slots ?? []).map(String));
    const remainingComponentGroups = new Set((entry?.slots ?? [])
      .filter((id) => !id.equals(request.currentSlot.slotId))
      .map((id) => offering.slots.id(id))
      .filter((slot) => slot?.type === request.componentType)
      .map((slot) => String(slot.groupNumber).trim().toLocaleLowerCase()));
    const others = schedule ? await otherSessionsOf(schedule, request, null) : [];
    const currentLive = offering.slots.id(request.currentSlot.slotId);

    const dayIndex = (day) => {
      const index = TEACHING_DAYS.indexOf(day);
      return index === -1 ? TEACHING_DAYS.length : index;
    };

    const alternatives = offering.slots
      .filter((slot) => slot.type === request.componentType)
      .filter((slot) => !slot._id.equals(request.currentSlot.slotId) && !assignedToStudent.has(String(slot._id)))
      .map((slot) => {
        const view = offeringSlotView(slot);
        const clashes = others.filter((other) => overlaps(view, other)).map(clashLabel);
        const isFull = view.remainingSeats <= 0;
        const groupKey = String(slot.groupNumber).trim().toLocaleLowerCase();
        const groupConflict = remainingComponentGroups.size > 1
          || (remainingComponentGroups.size === 1 && !remainingComponentGroups.has(groupKey));
        return {
          ...view,
          isFull,
          clashes,
          groupConflict,
          canChoose: !isFull && clashes.length === 0 && !groupConflict
        };
      })
      .sort((a, b) => dayIndex(a.day) - dayIndex(b.day) || toMinutes(a.startTime) - toMinutes(b.startTime));

    const blocker = decisionBlocker(request, schedule);

    return res.status(200).json({
      canDecide: blocker === null,
      blockedReason: blocker,
      current: currentLive ? offeringSlotView(currentLive) : { ...slotView(request.currentSlot), remainingSeats: null },
      alternatives
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

function notifyStudent(request, approved, replacementSlot, session) {
  const course = request.course?.code ?? 'your course';
  const message = approved
    ? `Your request to change your ${course} ${request.componentType} was approved. Your new slot is ${replacementSlot.type} ${replacementSlot.groupNumber} on ${replacementSlot.day} ${replacementSlot.startTime}–${replacementSlot.endTime} in ${replacementSlot.room}.`
    : `Your request to change your ${course} ${request.componentType} was rejected. Open Change Requests to see the response.`;
  return Notification.create(
    [{
      recipient: request.student._id ?? request.student,
      title: approved ? 'Slot change approved' : 'Slot change rejected',
      message,
      type: 'slot_change_request',
      relatedEntity: { model: 'SlotChangeRequest', id: request._id }
    }],
    { session }
  );
}

// Req 48: approve (choosing the exact replacement slot) or reject a pending request, with an
// optional response note. Approval rechecks seats and clashes, then moves the student and both
// seat counts in one transaction, so the same final seat cannot be given out twice.
export async function decideSlotChangeRequest(req, res, next) {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ message: 'Request body must be a valid object.' });
    }
    const unexpected = Object.keys(body).filter((field) => !decisionFields.includes(field));
    if (unexpected.length > 0) {
      return res.status(400).json({ message: 'Unexpected fields in request body.', fields: unexpected });
    }

    const { decision, replacementSlotId } = body;
    if (!['approve', 'reject'].includes(decision)) {
      return res.status(400).json({ message: 'The decision must be "approve" or "reject".' });
    }
    const note = body.responseNote ?? '';
    if (typeof note !== 'string') {
      return res.status(400).json({ message: 'The response note must be text.' });
    }
    if (note.trim().length > MAX_SLOT_CHANGE_NOTE_LENGTH) {
      return res.status(400).json({ message: `The response note can be at most ${MAX_SLOT_CHANGE_NOTE_LENGTH} characters.` });
    }
    if (decision === 'approve' && !mongoose.isValidObjectId(replacementSlotId)) {
      return res.status(400).json({ message: 'Choose the replacement slot to approve this request.' });
    }
    if (decision === 'reject' && replacementSlotId !== undefined) {
      return res.status(400).json({ message: 'A rejected request has no replacement slot.' });
    }

    // Permission check (an Advisor may only decide requests of their assigned students).
    const visible = await findVisibleRequest(req.user, req.params.id);
    const respondedAt = new Date();

    if (decision === 'reject') {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const rejected = await SlotChangeRequest.findOneAndUpdate(
            { _id: visible._id, status: SlotChangeStatus.PENDING },
            {
              $set: {
                status: SlotChangeStatus.REJECTED,
                response: { note: note.trim(), respondedBy: req.user._id, respondedAt }
              }
            },
            { returnDocument: 'after', session }
          ).populate('course', 'code');
          if (!rejected) {
            const current = await SlotChangeRequest.findById(visible._id).select('status').session(session);
            throw httpError(409, `This request is already ${SlotChangeStatusLabel[current.status]}.`);
          }
          await notifyStudent(rejected, false, null, session);
        });
      } finally {
        await session.endSession();
      }
    } else {
      const session = await mongoose.startSession();
      try {
        // withTransaction retries automatically when another approval touched the same data
        // at the same moment; every check below then runs again on the fresh data.
        await session.withTransaction(async () => {
          const request = await SlotChangeRequest.findById(visible._id).populate('course', 'code').session(session);
          const schedule = await StudentSchedule.findById(request.schedule).session(session);
          const blocker = decisionBlocker(request, schedule);
          if (blocker) {
            throw httpError(409, blocker);
          }

          const offering = await CourseOffering.findById(request.offering).session(session);
          const newSlot = offering?.slots.id(replacementSlotId);
          if (!newSlot) {
            throw httpError(404, 'The replacement slot was not found in this course offering.');
          }
          if (newSlot.type !== request.componentType) {
            throw httpError(400, `The replacement must be a ${request.componentType} slot of the same course.`);
          }
          const entry = schedule.courses.find((item) => item.offering.equals(request.offering));
          if (newSlot._id.equals(request.currentSlot.slotId) || entry.slots.some((slotId) => slotId.equals(newSlot._id))) {
            throw httpError(400, 'Choose a slot the student is not already in.');
          }
          assertOneGroupPerType(
            entry.slots.map(String).filter((id) => id !== String(request.currentSlot.slotId)),
            [newSlot],
            offering
          );

          const newView = offeringSlotView(newSlot);
          const clashes = (await otherSessionsOf(schedule, request, session)).filter((other) => overlaps(newView, other));
          if (clashes.length > 0) {
            throw httpError(409, `Timetable clash: ${newSlot.type} ${newSlot.groupNumber} overlaps ${clashes.map(clashLabel).join(', ')}.`);
          }

          // Take a seat in the new slot, then check it did not go over capacity.
          const updated = await CourseOffering.findOneAndUpdate(
            { _id: offering._id, 'slots._id': newSlot._id },
            { $inc: { 'slots.$.assignedStudentCount': 1 } },
            { returnDocument: 'after', session }
          );
          const taken = updated.slots.id(newSlot._id);
          if (taken.assignedStudentCount > taken.maximumCapacity) {
            throw httpError(409, `No seats left in ${newSlot.type} ${newSlot.groupNumber}. Choose another slot.`);
          }

          // Give the seat back in the old slot (only when one was counted).
          await CourseOffering.updateOne(
            { _id: offering._id, slots: { $elemMatch: { _id: request.currentSlot.slotId, assignedStudentCount: { $gt: 0 } } } },
            { $inc: { 'slots.$.assignedStudentCount': -1 } },
            { session }
          );

          // Move the student. The schedule stays Ready for Student Review.
          entry.slots = entry.slots.map((slotId) => (slotId.equals(request.currentSlot.slotId) ? newSlot._id : slotId));
          schedule.markModified('courses');
          await schedule.save({ session });

          const replacementSlot = {
            slotId: newSlot._id,
            type: newSlot.type,
            groupNumber: newSlot.groupNumber,
            day: newView.day,
            startTime: newSlot.startTime,
            endTime: newSlot.endTime,
            room: newSlot.room
          };
          request.status = SlotChangeStatus.APPROVED;
          request.response = { note: note.trim(), respondedBy: req.user._id, respondedAt, replacementSlot };
          await request.save({ session });
          await notifyStudent(request, true, replacementSlot, session);
        });
      } finally {
        await session.endSession();
      }
    }

    const result = await findVisibleRequest(req.user, req.params.id);
    return res.status(200).json({
      message: decision === 'approve' ? 'The request was approved and the schedule was updated.' : 'The request was rejected.',
      request: staffDetailView(result)
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}
