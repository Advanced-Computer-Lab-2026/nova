import mongoose from 'mongoose';
import { assignDraftCourseSlots, getDraftCourseSlotOptions } from '../services/scheduleSlotAssignmentService.js';

function handleError(error, res, next) {
  if (error.status) return res.status(error.status).json({ message: error.message });
  if (error.name === 'CastError' || error.name === 'ValidationError') {
    return res.status(400).json({ message: error.message });
  }
  return next(error);
}

function params(req) {
  const { studentId, scheduleId, courseId } = req.params;
  if (![scheduleId, courseId].every(mongoose.isValidObjectId)) {
    const error = new Error('Invalid schedule or course ID.');
    error.status = 400;
    throw error;
  }
  return { studentId, scheduleId, courseId };
}

export async function getDraftCourseSlotOptionsController(req, res, next) {
  try {
    return res.status(200).json(await getDraftCourseSlotOptions(params(req)));
  } catch (error) {
    return handleError(error, res, next);
  }
}

export async function assignDraftCourseSlotsController(req, res, next) {
  try {
    const { slotIds } = req.body ?? {};
    return res.status(200).json(await assignDraftCourseSlots({ ...params(req), slotIds }));
  } catch (error) {
    return handleError(error, res, next);
  }
}
