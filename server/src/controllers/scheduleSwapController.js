import ScheduleTemplate from '../models/ScheduleTemplate.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { handleError, httpError } from '../services/scheduleTemplateService.js';

const sortedUnique = (codes) => [...new Set(codes)].sort();
const sameSet = (a, b) => a.length === b.length && a.every((code, i) => code === b[i]);

// Req 34: groups the student could swap into = same term, exactly the same set of courses
export async function getEligibleGroups(req, res, next) {
  try {
    const studentId = req.user._id ?? req.user.id;

    const mine = await StudentSchedule.findOne({ student: studentId })
      .sort({ createdAt: -1 })
      .populate('courses.course', 'code')
      .populate('term', 'wholeScheduleSwapDeadline');
    if (!mine) throw httpError(404, 'No schedule has been assigned to you yet.');

    const myCodes = sortedUnique(mine.courses.map((c) => c.course.code));

    const templates = await ScheduleTemplate.find({ term: mine.term._id, _id: { $ne: mine.sourceTemplate } })
      .sort({ groupNumber: 1 })
      .populate({ path: 'courses.offering', populate: { path: 'course', select: 'code name' } });

    const groups = templates
      .filter((t) => sameSet(sortedUnique(t.courses.map((c) => c.offering.course.code)), myCodes))
      .map((t) => ({
        templateId: t.id,
        groupNumber: t.groupNumber,
        major: t.major,
        semester: t.semester,
        courses: t.courses.map((c) => ({
          courseCode: c.offering.course.code,
          courseName: c.offering.course.name,
          slots: c.selectedSlots.map((slotId) => {
            const s = c.offering.slots.id(slotId);
            return {
              type: s.type,
              groupNumber: s.groupNumber,
              day: s.day,
              startTime: s.startTime,
              endTime: s.endTime,
              room: s.room,
              remainingCapacity: s.maximumCapacity - s.assignedStudentCount
            };
          })
        }))
      }));

    return res.status(200).json({ swapDeadline: mine.term.wholeScheduleSwapDeadline, groups });
  } catch (error) {
    return handleError(error, res, next);
  }
}
