import ScheduleTemplate from '../models/ScheduleTemplate.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { describeTemplateCourses, handleError, httpError } from '../services/scheduleTemplateService.js';

const sortedUnique = (codes) => [...new Set(codes)].sort();
const sameSet = (a, b) => a.length === b.length && a.every((code, i) => code === b[i]);

// Req 34: groups the student could swap into = same term, exactly the same set of courses
export async function getEligibleGroups(req, res, next) {
  try {
    const studentId = req.user._id ?? req.user.id;

    const mine = await StudentSchedule.findOne({ student: studentId, status: 'processed' })
      .sort({ createdAt: -1 })
      .populate('courses.course', 'code')
      .populate('term', 'wholeScheduleSwapDeadline');
    if (!mine) throw httpError(404, 'You do not have a processed schedule yet.');

    const myCodes = sortedUnique(mine.courses.filter((c) => c.course).map((c) => c.course.code));

    const templates = await ScheduleTemplate.find({ term: mine.term._id, _id: { $ne: mine.sourceTemplate } })
      .sort({ groupNumber: 1 })
      .populate({ path: 'courses.offering', populate: { path: 'course', select: 'code name' } });

    const groups = templates
      .map((t) => ({ template: t, courses: describeTemplateCourses(t) }))
      .filter(({ courses }) => sameSet(sortedUnique(courses.map((c) => c.courseCode)), myCodes))
      .map(({ template, courses }) => ({
        templateId: template.id,
        groupNumber: template.groupNumber,
        major: template.major,
        semester: template.semester,
        courses
      }));

    const deadline = mine.term.wholeScheduleSwapDeadline;
    return res.status(200).json({
      currentGroupNumber: mine.groupNumber ?? null,
      swapDeadline: deadline,
      swapOpen: deadline ? new Date() <= new Date(deadline) : true,
      groups
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}
