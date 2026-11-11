import mongoose from 'mongoose';
import { changeAssignedCourseSlot } from '../services/scheduleSlotChangeService.js';

function handleError(error, res, next) {
  if (error.status) return res.status(error.status).json({ message: error.message });
  if (error.name === 'CastError' || error.name === 'ValidationError') {
    return res.status(400).json({ message: error.message });
  }
  return next(error);
}

export async function changeStudentScheduleSlotController(req, res, next) {
  try {
    const { studentId, scheduleId, courseId, slotId } = req.params;
    if (![scheduleId, courseId, slotId].every(mongoose.isValidObjectId)) {
      return res.status(400).json({ message: 'Invalid schedule, course or slot ID.' });
    }
    return res.status(200).json(await changeAssignedCourseSlot({
      studentId,
      scheduleId,
      courseId,
      slotId,
      replacementSlotId: req.body?.replacementSlotId
    }));
  } catch (error) {
    return handleError(error, res, next);
  }
}
