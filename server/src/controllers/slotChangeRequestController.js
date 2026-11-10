import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import SlotChangeRequest, {
  MAX_SLOT_CHANGE_NOTE_LENGTH,
  SlotChangeStatus,
  SlotChangeStatusLabel
} from '../models/SlotChangeRequest.js';
import {
  buildScheduleView,
  findCurrentSchedule,
  isVisibleToStudent,
  ScheduleStatus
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
