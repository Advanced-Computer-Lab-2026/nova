import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import {
  findRoomConflictsInTerm,
  isObjectId,
  validateOfferingDetails,
  validateSlots
} from '../utils/courseOfferingValidation.js';

const createFields = ['courseId', 'termId', 'instructors', 'eligibleGroups', 'isPublished', 'slots'];

// Supplies the course and term dropdowns on the create-offering page.
export async function getCourseOfferingFormOptions(req, res, next) {
  try {
    const [courses, terms] = await Promise.all([
      Course.find()
        .select('code name creditHours facultyOrMajor recommendedSemester offeringSeasons')
        .sort({ code: 1 }),
      AcademicTerm.find().select('academicYear season startDate endDate').sort({ startDate: -1 })
    ]);

    return res.status(200).json({ courses, terms });
  } catch (error) {
    return next(error);
  }
}

// Req 22: Administrator creates a course offering with its lecture, tutorial and lab slots.
export async function createCourseOffering(req, res, next) {
  try {
    const body = req.body;

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ message: 'Request body must be a valid object.' });
    }

    const unexpectedFields = Object.keys(body).filter((field) => !createFields.includes(field));
    if (unexpectedFields.length > 0) {
      return res.status(400).json({ message: 'Unexpected fields in request body.', fields: unexpectedFields });
    }

    if (!isObjectId(body.courseId) || !isObjectId(body.termId)) {
      return res.status(400).json({ message: 'A valid courseId and termId are required.' });
    }

    const slotResult = validateSlots(body.slots);
    const errors = [...validateOfferingDetails(body), ...slotResult.errors];
    if (errors.length > 0) {
      return res.status(400).json({ message: 'Validation failed', errors });
    }

    const [course, term] = await Promise.all([
      Course.findById(body.courseId),
      AcademicTerm.findById(body.termId)
    ]);

    if (!course) {
      return res.status(404).json({ message: 'Course was not found in the catalogue.' });
    }
    if (!term) {
      return res.status(404).json({ message: 'Academic term was not found.' });
    }

    if (!course.offeringSeasons.includes(term.season)) {
      return res.status(400).json({
        message: `${course.code} is not offered in the ${term.season} season.`
      });
    }

    const alreadyExists = await CourseOffering.exists({ course: course._id, term: term._id });
    if (alreadyExists) {
      return res.status(409).json({ message: `${course.code} already has an offering in this term.` });
    }

    const conflicts = await findRoomConflictsInTerm(term._id, slotResult.slots);
    if (conflicts.length > 0) {
      return res.status(409).json({ message: 'Timetable conflict', errors: conflicts });
    }

    const offering = await CourseOffering.create({
      course: course._id,
      term: term._id,
      instructors: body.instructors.map((name) => name.trim()),
      eligibleGroups: body.eligibleGroups.map((group) => ({
        major: group.major.trim().toUpperCase(),
        semester: group.semester
      })),
      isPublished: body.isPublished ?? false,
      slots: slotResult.slots // assignedStudentCount defaults to 0
    });

    await offering.populate([
      { path: 'course', select: 'code name creditHours' },
      { path: 'term', select: 'academicYear season' }
    ]);

    return res.status(201).json({ status: 'success', data: offering });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This course already has an offering in this term.' });
    }
    if (error.name === 'ValidationError' || error.name === 'CastError') {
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
}
