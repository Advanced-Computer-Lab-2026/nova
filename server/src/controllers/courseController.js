import Course from '../models/Course.js';

const allowedFields = [
  'code',
  'name',
  'creditHours',
  'courseType',
  'facultyOrMajor',
  'recommendedSemester',
  'offeringSeasons',
  'prerequisites'
];

export const createCourse = async (req, res, next) => {
  try {
    const courseData = req.body;

    // Validate the request body
    if (
      !courseData ||
      typeof courseData !== 'object' ||
      Array.isArray(courseData)
    ) {
      return res.status(400).json({
        message: 'Request body must be a valid object.'
      });
    }

    // Reject fields that are not part of the Course schema
    const unexpectedFields = Object.keys(courseData).filter(
      (field) => !allowedFields.includes(field)
    );

    if (unexpectedFields.length > 0) {
      return res.status(400).json({
        message: 'Unexpected fields in request body.',
        fields: unexpectedFields
      });
    }

    // Validate facultyOrMajor
    if (
      !Array.isArray(courseData.facultyOrMajor) ||
      courseData.facultyOrMajor.length === 0 ||
      courseData.facultyOrMajor.some(
        (major) => typeof major !== 'string' || major.trim() === ''
      )
    ) {
      return res.status(400).json({
        message: 'facultyOrMajor must be a non-empty array of strings.'
      });
    }

    // Validate offeringSeasons
    if (
      !Array.isArray(courseData.offeringSeasons) ||
      courseData.offeringSeasons.length === 0 ||
      courseData.offeringSeasons.some(
        (season) => typeof season !== 'string' || season.trim() === ''
      )
    ) {
      return res.status(400).json({
        message: 'offeringSeasons must be a non-empty array of strings.'
      });
    }

    // Validate prerequisites, if supplied
    if (
      courseData.prerequisites !== undefined &&
      !Array.isArray(courseData.prerequisites)
    ) {
      return res.status(400).json({
        message: 'prerequisites must be an array of course IDs.'
      });
    }

    const prerequisites = courseData.prerequisites ?? [];

    // Ensure prerequisite IDs are valid ObjectId strings
    if (
      prerequisites.some(
        (id) =>
          typeof id !== 'string' ||
          !/^[0-9a-fA-F]{24}$/.test(id)
      )
    ) {
      return res.status(400).json({
        message: 'One or more prerequisite IDs are invalid.'
      });
    }

    // Reject duplicate prerequisite IDs
    const normalizedIds = prerequisites.map((id) => id.toLowerCase());
    if (new Set(normalizedIds).size !== normalizedIds.length) {
      return res.status(400).json({
        message: 'Duplicate prerequisite IDs are not allowed.'
      });
    }

    // Check that all prerequisite courses exist
    if (prerequisites.length > 0) {
      const foundPrerequisites = await Course.find({
        _id: { $in: prerequisites }
      }).select('_id');

      if (foundPrerequisites.length !== prerequisites.length) {
        return res.status(400).json({
          message: 'One or more prerequisite courses do not exist.'
        });
      }
    }

    // Create and save the course
    const course = new Course(courseData);
    await course.save();

    return res.status(201).json({
      status: 'success',
      data: course
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: 'Course with this code already exists.'
      });
    }

    if (
      error.name === 'ValidationError' ||
      error.name === 'CastError'
    ) {
      return res.status(400).json({
        message: 'Validation failed',
        errors:
          error.name === 'ValidationError'
            ? Object.values(error.errors).map((err) => err.message)
            : [error.message]
      });
    }

    return next(error);
  }
};