import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import User from '../models/User.js';
import { buildScheduleFileName, createSchedulePdf } from '../services/schedulePdfService.js';
import {
  buildScheduleView,
  findCurrentSchedule,
  isVisibleToStudent,
  ScheduleStatus,
  SLOT_TYPES,
  studentRoles
} from '../services/scheduleViewService.js';

// Req 31: a student views their own current weekly schedule.
export async function getMySchedule(req, res, next) {
  try {
    const schedule = await findCurrentSchedule(req.user._id);

    if (!schedule) {
      return res.status(404).json({ message: 'No schedule is available for you to view yet.' });
    }

    const { view, issues } = buildScheduleView(schedule, req.user);

    // Hidden drafts get the same answer as "no schedule", so nothing about them leaks.
    if (!isVisibleToStudent(req.user, schedule, issues)) {
      return res.status(404).json({ message: 'No schedule is available for you to view yet.' });
    }

    return res.status(200).json({ schedule: view });
  } catch (error) {
    return next(error);
  }
}

// Req 31: an advisor, coordinator or administrator views a student's current weekly schedule.
// Advisors and coordinators see an advising student's draft, review-ready or processed schedule.
// Administrators have the same view, and every role here is read-only.
export async function getStudentSchedule(req, res, next) {
  try {
    const studentId = String(req.params.studentId ?? '').trim();

    const student = await User.findOne({
      'student.studentId': studentId,
      role: { $in: studentRoles }
    });

    if (!student) {
      return res.status(404).json({ message: 'No student was found for this student ID.' });
    }

    if (req.user.role === Role.ADVISOR && student.role !== Role.ADVISING_STUDENT) {
      return res.status(403).json({
        message: 'Advisors can view the schedules of advising students only.'
      });
    }

    const schedule = await findCurrentSchedule(student._id);

    if (!schedule) {
      return res.status(404).json({ message: 'This student does not have a schedule yet.' });
    }

    const { view, issues } = buildScheduleView(schedule, student);

    return res.status(200).json({
      schedule: { ...view, isComplete: issues.length === 0, issues }
    });
  } catch (error) {
    return next(error);
  }
}

// A student's registered courses are the courses of their processed schedule.
// Returns null when the student has no processed schedule for the current term.
async function findRegisteredSchedule(student) {
  const schedule = await findCurrentSchedule(student._id);

  if (!schedule || schedule.status !== ScheduleStatus.PROCESSED) {
    return null;
  }

  return buildScheduleView(schedule, student).view;
}

// Req 32: a student views their registered courses, the credit hours of each course
// and their total registered credit hours.
export async function getMyRegisteredCourses(req, res, next) {
  try {
    const schedule = await findRegisteredSchedule(req.user);

    if (!schedule) {
      return res.status(404).json({ message: 'You do not have any registered courses yet.' });
    }

    const courses = schedule.courses.map((course) => ({
      courseId: course.courseId,
      code: course.code,
      name: course.name,
      creditHours: course.creditHours
    }));

    return res.status(200).json({
      term: schedule.term,
      courses,
      totalCreditHours: courses.reduce((total, course) => total + course.creditHours, 0)
    });
  } catch (error) {
    return next(error);
  }
}

// Req 33: a student selects one of their registered courses and views its assigned
// lecture, tutorial and lab details. Each type is a list, because a course can meet more
// than once a week; a type the student has no slot for is an empty list.
export async function getMyRegisteredCourse(req, res, next) {
  try {
    const { courseId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ message: 'Invalid course ID.' });
    }

    const schedule = await findRegisteredSchedule(req.user);

    if (!schedule) {
      return res.status(404).json({ message: 'You do not have any registered courses yet.' });
    }

    const course = schedule.courses.find((entry) => String(entry.courseId) === courseId);

    if (!course) {
      return res.status(404).json({ message: 'This course is not one of your registered courses.' });
    }

    const { slots, ...details } = course;
    SLOT_TYPES.forEach((type) => {
      details[`${type}s`] = slots.filter((slot) => slot.type === type);
    });

    return res.status(200).json({ course: details });
  } catch (error) {
    return next(error);
  }
}

// Req 49: a student downloads their processed schedule as a PDF file.
export async function downloadMySchedule(req, res, next) {
  try {
    const schedule = await findRegisteredSchedule(req.user);

    if (!schedule) {
      return res.status(404).json({ message: 'You do not have a processed schedule to download yet.' });
    }

    const pdf = await createSchedulePdf(schedule);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${buildScheduleFileName(schedule)}"`);
    return res.status(200).send(pdf);
  } catch (error) {
    return next(error);
  }
}
