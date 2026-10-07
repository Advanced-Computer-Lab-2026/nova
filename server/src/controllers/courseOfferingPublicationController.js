import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import StudentSchedule from '../models/StudentSchedule.js';

const BLOCKING_SCHEDULE_STATUSES = ['ready_for_student_review', 'processed'];

async function setPublication(req, res, next, isPublished) {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid course offering ID.'
      });
    }

    const offering = await CourseOffering.findById(id);
    if (!offering) {
      return res.status(404).json({
        status: 'error',
        message: 'Course offering not found.'
      });
    }

    if (offering.isPublished === isPublished) {
      return res.status(200).json({
        status: 'success',
        data: offering
      });
    }

    if (!isPublished) {
      const dependentCount = await StudentSchedule.countDocuments({
        term: offering.term,
        status: { $in: BLOCKING_SCHEDULE_STATUSES },
        'courses.offering': offering._id
      });

      if (dependentCount > 0) {
        return res.status(409).json({
          status: 'error',
          message:
            'Cannot unpublish: this offering is used by at least one active or processed student schedule.',
          dependentScheduleCount: dependentCount
        });
      }
    }

    offering.isPublished = isPublished;
    await offering.save();

    return res.status(200).json({
      status: 'success',
      data: offering
    });
  } catch (error) {
    return next(error);
  }
}

export const publishCourseOffering = (req, res, next) =>
  setPublication(req, res, next, true);

export const unpublishCourseOffering = (req, res, next) =>
  setPublication(req, res, next, false);
