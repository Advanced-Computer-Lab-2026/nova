import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import StudentSchedule from '../models/StudentSchedule.js';
import {
  findRoomConflictsInTerm,
  findSlotProblemsAgainst,
  isObjectId,
  normalizeSlot,
  validateOfferingDetails,
  validateSlot,
  describeSlot,
  validateSlots
} from '../utils/courseOfferingValidation.js';

const createFields = ['courseId', 'termId', 'instructors', 'eligibleGroups', 'isPublished', 'slots'];
const updateFields = ['instructors', 'eligibleGroups'];
const slotFields = ['type', 'groupNumber', 'day', 'startTime', 'endTime', 'room', 'maximumCapacity'];

const offeringPopulate = [
  { path: 'course', select: 'code name creditHours' },
  { path: 'term', select: 'academicYear season' }
];

// Returns an error message if the body is not a plain object or has fields outside `allowed`.
function checkBody(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { message: 'Request body must be a valid object.' };
  }
  const unexpected = Object.keys(body).filter((field) => !allowed.includes(field));
  if (unexpected.length > 0) {
    return { message: 'Unexpected fields in request body.', fields: unexpected };
  }
  if (Object.keys(body).length === 0) {
    return { message: `Provide at least one of: ${allowed.join(', ')}.` };
  }
  return null;
}

function handleError(error, res, next) {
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

// Supplies the course and term dropdowns on the offering pages.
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

// Lists the offerings of one term, e.g. GET /api/course-offerings?termId=...
export async function listCourseOfferings(req, res, next) {
  try {
    const { termId } = req.query;
    if (!isObjectId(termId)) {
      return res.status(400).json({ message: 'A valid termId query parameter is required.' });
    }

    const offerings = await CourseOffering.find({ term: termId }).populate(offeringPopulate);
    offerings.sort((a, b) => (a.course?.code ?? '').localeCompare(b.course?.code ?? ''));

    return res.status(200).json({ offerings });
  } catch (error) {
    return next(error);
  }
}

// Returns one offering with all of its slots.
export async function getCourseOffering(req, res, next) {
  try {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid course offering ID.' });
    }

    const offering = await CourseOffering.findById(req.params.id).populate(offeringPopulate);
    if (!offering) {
      return res.status(404).json({ message: 'Course offering was not found.' });
    }

    return res.status(200).json({ data: offering });
  } catch (error) {
    return next(error);
  }
}

// Req 22: Administrator creates a course offering with its lecture, tutorial and lab slots.
export async function createCourseOffering(req, res, next) {
  try {
    const body = req.body;
    const bodyError = checkBody(body, createFields);
    if (bodyError) {
      return res.status(400).json(bodyError);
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

    await offering.populate(offeringPopulate);

    return res.status(201).json({ status: 'success', data: offering });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 25: update an offering's instructors and eligible groups.
// The course and term cannot change (that would be a different offering), and
// publishing/unpublishing is handled separately (req 27).
export async function updateCourseOffering(req, res, next) {
  try {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid course offering ID.' });
    }

    const body = req.body;
    const bodyError = checkBody(body, updateFields);
    if (bodyError) {
      return res.status(400).json(bodyError);
    }

    const offering = await CourseOffering.findById(req.params.id);
    if (!offering) {
      return res.status(404).json({ message: 'Course offering was not found.' });
    }

    const errors = validateOfferingDetails({
      instructors: body.instructors ?? offering.instructors,
      eligibleGroups:
        body.eligibleGroups ??
        offering.eligibleGroups.map((group) => ({ major: group.major, semester: group.semester }))
    });
    if (errors.length > 0) {
      return res.status(400).json({ message: 'Validation failed', errors });
    }

    if (body.instructors) {
      offering.instructors = body.instructors.map((name) => name.trim());
    }
    if (body.eligibleGroups) {
      offering.eligibleGroups = body.eligibleGroups.map((group) => ({
        major: group.major.trim().toUpperCase(),
        semester: group.semester
      }));
    }

    await offering.save();
    await offering.populate(offeringPopulate);

    return res.status(200).json({ status: 'success', data: offering });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 25: add a new lecture, tutorial or lab group to an existing offering.
export async function addCourseOfferingSlot(req, res, next) {
  try {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid course offering ID.' });
    }

    const bodyError = checkBody(req.body, slotFields);
    if (bodyError) {
      return res.status(400).json(bodyError);
    }

    const validationErrors = validateSlot(req.body, 'slot');
    if (validationErrors.length > 0) {
      return res.status(400).json({ message: 'Validation failed', errors: validationErrors });
    }

    const offering = await CourseOffering.findById(req.params.id);
    if (!offering) {
      return res.status(404).json({ message: 'Course offering was not found.' });
    }

    const slot = normalizeSlot(req.body);
    const conflicts = [
      ...findSlotProblemsAgainst(slot, offering.slots),
      ...(await findRoomConflictsInTerm(offering.term, [slot], offering._id))
    ];
    if (conflicts.length > 0) {
      return res.status(409).json({ message: 'Timetable conflict', errors: conflicts });
    }

    offering.slots.push(slot);
    await offering.save();
    await offering.populate(offeringPopulate);

    return res.status(201).json({ status: 'success', data: offering });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 25: update one lecture, tutorial or lab group.
// Rules: no timetable conflict, and capacity may not go below the assigned-student count.
export async function updateCourseOfferingSlot(req, res, next) {
  try {
    const { id, slotId } = req.params;
    if (!isObjectId(id) || !isObjectId(slotId)) {
      return res.status(400).json({ message: 'Invalid course offering or slot ID.' });
    }

    const bodyError = checkBody(req.body, slotFields);
    if (bodyError) {
      return res.status(400).json(bodyError);
    }

    const offering = await CourseOffering.findById(id);
    if (!offering) {
      return res.status(404).json({ message: 'Course offering was not found.' });
    }

    const slot = offering.slots.id(slotId);
    if (!slot) {
      return res.status(404).json({ message: 'Slot was not found in this offering.' });
    }

    // Start from the current values and apply only the fields that were sent.
    const merged = {
      type: slot.type,
      groupNumber: slot.groupNumber,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room,
      maximumCapacity: slot.maximumCapacity,
      ...req.body
    };

    const validationErrors = validateSlot(merged, 'slot');
    if (validationErrors.length > 0) {
      return res.status(400).json({ message: 'Validation failed', errors: validationErrors });
    }

    const updated = normalizeSlot(merged);

    if (updated.maximumCapacity < slot.assignedStudentCount) {
      return res.status(400).json({
        message: `Maximum capacity cannot be lower than the ${slot.assignedStudentCount} students already assigned to this group.`
      });
    }

    const otherSlots = offering.slots.filter((other) => !other._id.equals(slot._id));
    const conflicts = [
      ...findSlotProblemsAgainst(updated, otherSlots),
      ...(await findRoomConflictsInTerm(offering.term, [updated], offering._id))
    ];
    if (conflicts.length > 0) {
      return res.status(409).json({ message: 'Timetable conflict', errors: conflicts });
    }

    slot.set(updated);
    await offering.save();
    await offering.populate(offeringPopulate);

    return res.status(200).json({ status: 'success', data: offering });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 26: delete a course offering.
// Blocked while students are assigned to any of its groups, or while it is used in
// a student schedule or schedule template, so no schedule is left pointing at nothing.
export async function deleteCourseOffering(req, res, next) {
  try {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid course offering ID.' });
    }

    const offering = await CourseOffering.findById(req.params.id).populate(offeringPopulate);
    if (!offering) {
      return res.status(404).json({ message: 'Course offering was not found.' });
    }

    const groupsWithStudents = offering.slots.filter((slot) => slot.assignedStudentCount > 0);
    if (groupsWithStudents.length > 0) {
      return res.status(409).json({
        message: 'This offering cannot be deleted while students are assigned to it. Move or remove those students first.',
        errors: groupsWithStudents.map(
          (slot) => `${describeSlot(slot)} has ${slot.assignedStudentCount} assigned students.`
        )
      });
    }

    const [scheduleCount, templateCount] = await Promise.all([
      StudentSchedule.countDocuments({ 'courses.offering': offering._id }),
      ScheduleTemplate.countDocuments({ 'courses.offering': offering._id })
    ]);
    const usage = usageErrors(scheduleCount, templateCount);
    if (usage.length > 0) {
      return res.status(409).json({
        message: 'This offering cannot be deleted because it is still in use.',
        errors: usage
      });
    }

    await offering.deleteOne();

    return res.status(200).json({
      status: 'success',
      message: `${offering.course?.code ?? 'The'} offering was deleted.`
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 26: delete one lecture, tutorial or lab group. Same rules as deleting an offering.
export async function deleteCourseOfferingSlot(req, res, next) {
  try {
    const { id, slotId } = req.params;
    if (!isObjectId(id) || !isObjectId(slotId)) {
      return res.status(400).json({ message: 'Invalid course offering or slot ID.' });
    }

    const offering = await CourseOffering.findById(id);
    if (!offering) {
      return res.status(404).json({ message: 'Course offering was not found.' });
    }

    const slot = offering.slots.id(slotId);
    if (!slot) {
      return res.status(404).json({ message: 'Slot was not found in this offering.' });
    }

    if (slot.assignedStudentCount > 0) {
      return res.status(409).json({
        message: `${describeSlot(slot)} cannot be deleted while ${slot.assignedStudentCount} students are assigned to it. Move or remove those students first.`
      });
    }

    const [scheduleCount, templateCount] = await Promise.all([
      StudentSchedule.countDocuments({ 'courses.slots': slot._id }),
      ScheduleTemplate.countDocuments({ 'courses.selectedSlots': slot._id })
    ]);
    const usage = usageErrors(scheduleCount, templateCount);
    if (usage.length > 0) {
      return res.status(409).json({
        message: 'This group cannot be deleted because it is still in use.',
        errors: usage
      });
    }

    if (offering.slots.length === 1) {
      return res.status(400).json({
        message: 'An offering needs at least one group. Delete the whole offering instead.'
      });
    }

    offering.slots.pull(slot._id);
    await offering.save();
    await offering.populate(offeringPopulate);

    return res.status(200).json({ status: 'success', data: offering });
  } catch (error) {
    return handleError(error, res, next);
  }
}

function usageErrors(scheduleCount, templateCount) {
  const errors = [];
  if (scheduleCount > 0) {
    errors.push(`It is used in ${scheduleCount} student schedule(s).`);
  }
  if (templateCount > 0) {
    errors.push(`It is used in ${templateCount} schedule template(s).`);
  }
  return errors;
}
