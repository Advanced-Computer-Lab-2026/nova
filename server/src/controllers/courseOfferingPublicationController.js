import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import StudentSchedule from '../models/StudentSchedule.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';

const BLOCKING_SCHEDULE_STATUSES = ['ready_for_student_review', 'processed'];

// "CS semester 3 group 1"
const templateName = (template) => `${template.major} semester ${template.semester} group ${template.groupNumber}`;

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

      // A standard schedule template (req 28) of this term that still includes the offering
      // would hand students an unpublished course when they are assigned to its group (req 30).
      const templates = await ScheduleTemplate.find({ term: offering.term, 'courses.offering': offering._id })
        .select('major semester groupNumber')
        .sort({ major: 1, semester: 1, groupNumber: 1 })
        .lean();

      if (templates.length > 0) {
        const one = templates.length === 1;
        return res.status(409).json({
          status: 'error',
          message: `Used by ${one ? 'template' : 'templates'} ${templates.map(templateName).join(', ')}. Remove it from ${one ? 'that template' : 'those templates'} first.`,
          dependentTemplates: templates.map((template) => ({
            id: String(template._id),
            major: template.major,
            semester: template.semester,
            groupNumber: template.groupNumber
          }))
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
