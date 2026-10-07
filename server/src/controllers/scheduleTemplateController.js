import ScheduleTemplate from '../models/ScheduleTemplate.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { handleError, httpError, validateTemplateCourses } from '../services/scheduleTemplateService.js';

const cleanCourses = (courses) => courses.map(({ offering, selectedSlots }) => ({ offering, selectedSlots }));

// Req 28: create a standard schedule template for a major / semester / study group
export async function createScheduleTemplate(req, res, next) {
  try {
    const { term, groupNumber, courses } = req.body ?? {};
    const major = String(req.body?.major ?? '').trim();
    const semester = Number(req.body?.semester);

    if (!term || !major || !semester || !groupNumber) {
      return res.status(400).json({ message: 'term, major, semester, groupNumber and courses are required.' });
    }

    await validateTemplateCourses({ term, major, semester, courses });

    const template = await ScheduleTemplate.create({
      term,
      major,
      semester,
      groupNumber: String(groupNumber),
      courses: cleanCourses(courses)
    });

    return res.status(201).json({ message: 'Schedule template created.', template });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 29: update a template. Courses are locked once students are assigned to it.
export async function updateScheduleTemplate(req, res, next) {
  try {
    const template = await ScheduleTemplate.findById(req.params.id);
    if (!template) return res.status(404).json({ message: 'Schedule template not found.' });

    const { courses, groupNumber } = req.body ?? {};
    const major = req.body?.major === undefined ? undefined : String(req.body.major).trim();
    const semester = req.body?.semester === undefined ? undefined : Number(req.body.semester);

    if (courses !== undefined && (await StudentSchedule.exists({ sourceTemplate: template._id }))) {
      throw httpError(409, 'Students are assigned to this group. Reassign them before changing its courses.');
    }

    if (courses !== undefined || major !== undefined || semester !== undefined) {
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
    if (groupNumber !== undefined) template.groupNumber = String(groupNumber);
    await template.save();

    if (groupNumber !== undefined) {
      await StudentSchedule.updateMany({ sourceTemplate: template._id }, { groupNumber: template.groupNumber });
    }

    return res.status(200).json({ message: 'Schedule template updated.', template });
  } catch (error) {
    return handleError(error, res, next);
  }
}
