import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import Role from '../data/enums/role.enum.js';
import {
  describeSlot,
  describeTemplateCourses,
  handleError,
  httpError,
  majorKey,
  SLOT_TYPE_ORDER,
  termLabel,
  validateTemplateCourses
} from '../services/scheduleTemplateService.js';

const cleanCourses = (courses) => courses.map(({ offering, selectedSlots }) => ({ offering, selectedSlots }));

const readGroupNumber = (value) => String(value ?? '').trim();

const populateTemplate = (query) =>
  query
    .populate('term', 'academicYear season')
    .populate({ path: 'courses.offering', populate: { path: 'course', select: 'code name' } });

// Number of students currently in each template, as a Map of template id -> count.
async function countAssignedStudents(templateIds) {
  const rows = await StudentSchedule.aggregate([
    { $match: { sourceTemplate: { $in: templateIds } } },
    { $group: { _id: '$sourceTemplate', count: { $sum: 1 } } }
  ]);
  return new Map(rows.map((row) => [String(row._id), row.count]));
}

function describeTemplate(template, assignedStudentCount) {
  return {
    id: template.id,
    term: template.term ? { id: template.term.id, label: termLabel(template.term) } : null,
    major: template.major,
    semester: template.semester,
    groupNumber: template.groupNumber,
    assignedStudentCount,
    // Req 29: the courses, major and semester are locked while students are in the group.
    isLocked: assignedStudentCount > 0,
    courses: describeTemplateCourses(template)
  };
}

async function loadTemplate(id) {
  if (!mongoose.isValidObjectId(id)) throw httpError(400, 'Invalid schedule template ID.');
  const template = await populateTemplate(ScheduleTemplate.findById(id));
  if (!template) throw httpError(404, 'Schedule template not found.');
  const counts = await countAssignedStudents([template._id]);
  return describeTemplate(template, counts.get(template.id) ?? 0);
}

// Terms and majors for the template form's dropdowns.
export async function getTemplateFormOptions(req, res, next) {
  try {
    const [terms, offeringMajors, studentMajors] = await Promise.all([
      AcademicTerm.find().sort({ startDate: -1 }).lean(),
      CourseOffering.distinct('eligibleGroups.major'),
      User.distinct('student.major', { role: Role.NORMAL_STUDENT })
    ]);

    const majors = [...new Set([...offeringMajors, ...studentMajors].filter(Boolean))].sort();

    return res.status(200).json({
      terms: terms.map((term) => ({ id: String(term._id), label: termLabel(term) })),
      majors
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Published offerings of a term that a major / semester can take, with their slots.
export async function listTemplateOfferings(req, res, next) {
  try {
    const { term } = req.query;
    const major = String(req.query.major ?? '').trim();
    const semester = Number(req.query.semester);
    if (!mongoose.isValidObjectId(term)) throw httpError(400, 'A valid term is required.');

    const offerings = await CourseOffering.find({ term, isPublished: true }).populate('course', 'code name');

    const eligible = offerings
      .filter((offering) => {
        if (!offering.course) return false;
        if (!major || !semester || !offering.eligibleGroups.length) return true;
        // Same major comparison as the save check (validateTemplateCourses): "CS" matches "CSEN".
        return offering.eligibleGroups.some((g) => majorKey(g.major) === majorKey(major) && g.semester === semester);
      })
      .sort((a, b) => a.course.code.localeCompare(b.course.code))
      .map((offering) => ({
        id: offering.id,
        courseCode: offering.course.code,
        courseName: offering.course.name,
        slots: offering.slots
          .map(describeSlot)
          .sort((a, b) => SLOT_TYPE_ORDER.indexOf(a.type) - SLOT_TYPE_ORDER.indexOf(b.type))
      }));

    return res.status(200).json({ offerings: eligible });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Lists templates, newest term first. Optional filters: term, major, semester.
export async function listScheduleTemplates(req, res, next) {
  try {
    const filter = {};
    if (req.query.term) {
      if (!mongoose.isValidObjectId(req.query.term)) throw httpError(400, 'Invalid term.');
      filter.term = req.query.term;
    }
    if (req.query.major) filter.major = String(req.query.major).trim();
    if (req.query.semester) filter.semester = Number(req.query.semester);

    const templates = await populateTemplate(
      ScheduleTemplate.find(filter).sort({ major: 1, semester: 1, groupNumber: 1 })
    );
    const counts = await countAssignedStudents(templates.map((t) => t._id));

    return res.status(200).json({
      templates: templates.map((template) => describeTemplate(template, counts.get(template.id) ?? 0))
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

export async function getScheduleTemplate(req, res, next) {
  try {
    return res.status(200).json({ template: await loadTemplate(req.params.id) });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 28: create a standard schedule template for a major / semester / study group
export async function createScheduleTemplate(req, res, next) {
  try {
    const { term, courses } = req.body ?? {};
    const major = String(req.body?.major ?? '').trim();
    const semester = Number(req.body?.semester);
    const groupNumber = readGroupNumber(req.body?.groupNumber);

    if (!term || !major || !groupNumber) {
      return res.status(400).json({ message: 'Term, major, semester, group number and courses are required.' });
    }
    if (!Number.isInteger(semester) || semester < 1) {
      return res.status(400).json({ message: 'Semester must be a whole number of 1 or more.' });
    }

    await validateTemplateCourses({ term, major, semester, courses });

    const template = await ScheduleTemplate.create({
      term,
      major,
      semester,
      groupNumber,
      courses: cleanCourses(courses)
    });

    return res.status(201).json({ message: 'Schedule template created.', template: await loadTemplate(template.id) });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 29: update a template. Courses, major and semester are locked once students are assigned,
// because their processed schedules were built from them. The group number can still change.
export async function updateScheduleTemplate(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw httpError(400, 'Invalid schedule template ID.');
    const template = await ScheduleTemplate.findById(req.params.id);
    if (!template) return res.status(404).json({ message: 'Schedule template not found.' });

    const { courses } = req.body ?? {};
    const major = req.body?.major === undefined ? undefined : String(req.body.major).trim();
    const semester = req.body?.semester === undefined ? undefined : Number(req.body.semester);
    const groupNumber = req.body?.groupNumber === undefined ? undefined : readGroupNumber(req.body.groupNumber);

    if (groupNumber === '') throw httpError(400, 'Group number cannot be empty.');
    if (major === '') throw httpError(400, 'Major cannot be empty.');
    if (semester !== undefined && (!Number.isInteger(semester) || semester < 1)) {
      throw httpError(400, 'Semester must be a whole number of 1 or more.');
    }

    const changesContent =
      courses !== undefined ||
      (major !== undefined && major !== template.major) ||
      (semester !== undefined && semester !== template.semester);

    if (changesContent && (await StudentSchedule.exists({ sourceTemplate: template._id }))) {
      throw httpError(409, 'Students are assigned to this group. Reassign them before changing its courses, major or semester.');
    }

    if (changesContent) {
      await validateTemplateCourses({
        term: template.term,
        major: major ?? template.major,
        semester: semester ?? template.semester,
        courses: courses ?? template.courses.map((c) => ({ offering: c.offering, selectedSlots: c.selectedSlots }))
      });
    }

    if (courses !== undefined) template.courses = cleanCourses(courses);
    if (major !== undefined) template.major = major;
    if (semester !== undefined) template.semester = semester;
    if (groupNumber !== undefined) template.groupNumber = groupNumber;
    await template.save();

    if (groupNumber !== undefined) {
      await StudentSchedule.updateMany({ sourceTemplate: template._id }, { groupNumber: template.groupNumber });
    }

    return res.status(200).json({ message: 'Schedule template updated.', template: await loadTemplate(template.id) });
  } catch (error) {
    return handleError(error, res, next);
  }
}
