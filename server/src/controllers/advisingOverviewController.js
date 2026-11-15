import Role from '../data/enums/role.enum.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { advisingStudentQuery } from '../services/advisingStudentLookup.js';
import {
  buildAdvisingOverview,
  findAdvisingStudent,
  getBachelorProjectEligibility
} from '../services/advisingOverviewService.js';
import {
  BACHELOR_PROJECT_SEASONS,
  describeBachelorProject,
  findDraftSchedule,
  seasonLabel,
  summarizeBachelorCourses
} from '../services/bachelorProjectService.js';
import Course from '../models/Course.js';

class OverviewError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

function handleError(error, res, next) {
  if (error instanceof OverviewError) return res.status(error.status).json({ message: error.message, ...error.extra });
  return next(error);
}

// The advising student from :id (account id or student ID such as 61-1001); 400 / 404 otherwise.
async function loadStudent(identifier) {
  const query = advisingStudentQuery(String(identifier ?? '').trim());
  if (!query) throw new OverviewError(400, 'Invalid student identifier. Use the account id or a student ID such as 61-1001.');
  const student = await findAdvisingStudent(query);
  if (!student) throw new OverviewError(404, 'Advising student not found');
  return student;
}

// Same rule as the draft schedule endpoints (req 74-80): an Advisor works only on their own
// assigned students; a Coordinator on everyone.
const mayEditSchedule = (user, student) =>
  user.role === Role.COORDINATOR
  || (user.role === Role.ADVISOR && String(student.student?.assignedAdvisor?._id ?? student.student?.assignedAdvisor ?? '') === String(user._id));

// Req 59: an Advisor, Coordinator or Administrator views an advising student's advising
// reason, credit-hour allowance, schedule status and bachelor-project eligibility.
// :id is the student's account id or student ID (e.g. 61-1001).
export async function getAdvisingOverview(req, res, next) {
  try {
    const query = advisingStudentQuery(String(req.params.id ?? '').trim());

    if (!query) {
      return res.status(400).json({
        message: 'Invalid student identifier. Use the account id or a student ID such as 61-1001.'
      });
    }

    const student = await findAdvisingStudent(query);

    if (!student) {
      return res.status(404).json({ message: 'Advising student not found' });
    }

    return res.status(200).json(await buildAdvisingOverview(student));
  } catch (error) {
    return next(error);
  }
}

// The project state shown in the overview's BACHELOR PROJECT box.
async function projectState(user, student) {
  const [eligibility, draft] = await Promise.all([
    getBachelorProjectEligibility(student),
    findDraftSchedule(student._id)
  ]);
  return {
    eligible: eligibility.eligible === true,
    eligibilityReason: eligibility.reason,
    canEdit: mayEditSchedule(user, student),
    draft: await describeBachelorProject(draft)
  };
}

// Req 60: the bachelor project of a student's current draft schedule (read by the overview).
export async function getBachelorProject(req, res, next) {
  try {
    const student = await loadStudent(req.params.id);
    return res.status(200).json(await projectState(req.user, student));
  } catch (error) {
    return handleError(error, res, next);
  }
}

// The checks shared by adding and removing: who may change it, and the student's draft.
async function loadEditableDraft(user, studentIdentifier) {
  const student = await loadStudent(studentIdentifier);
  if (!mayEditSchedule(user, student)) {
    throw new OverviewError(403, 'Advisors may work only on schedules for their assigned students.');
  }
  const draft = await findDraftSchedule(student._id);
  if (!draft) {
    throw new OverviewError(409, `${student.fullName} has no draft schedule. Create a draft schedule first, then add the bachelor project.`);
  }
  return { student, draft };
}

// Req 60: add the bachelor project to an eligible student's draft schedule, or change whether it
// is taken in Winter or Spring. Body: { season: 'winter' | 'spring' }.
export async function setBachelorProject(req, res, next) {
  try {
    const season = typeof req.body?.season === 'string' ? req.body.season.trim().toLowerCase() : '';
    if (!BACHELOR_PROJECT_SEASONS.includes(season)) {
      throw new OverviewError(400, 'Please correct the highlighted fields.', { errors: { season: 'Choose Winter or Spring.' } });
    }

    const { student, draft } = await loadEditableDraft(req.user, req.params.id);

    // Eligibility is calculated again here (req 59 rule); the form is never trusted.
    const eligibility = await getBachelorProjectEligibility(student);
    if (eligibility.eligible !== true) {
      throw new OverviewError(409, `${student.fullName} is not eligible for the bachelor project. ${eligibility.reason}`);
    }

    // At most 2 core + 2 humanities next to the project; no electives.
    const ids = draft.courses.map((entry) => entry.course);
    const courses = ids.length ? await Course.find({ _id: { $in: ids } }).select('code name courseType creditHours').lean() : [];
    const summary = summarizeBachelorCourses(courses);
    if (summary.problems.length) {
      throw new OverviewError(409, summary.problems[0], { problems: summary.problems });
    }

    // Only while the schedule is still a draft (it may have changed since it was read).
    const changing = Boolean(draft.bachelorProject?.season);
    const updated = await StudentSchedule.findOneAndUpdate(
      { _id: draft._id, status: 'draft' },
      { $set: { 'bachelorProject.season': season, 'bachelorProject.addedBy': req.user._id, 'bachelorProject.addedAt': new Date() } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!updated) throw new OverviewError(409, 'This schedule is no longer a draft, so the bachelor project cannot be changed.');

    return res.status(200).json({
      message: changing
        ? `The bachelor project will now be taken in ${seasonLabel(season)}.`
        : `Bachelor project added to the draft schedule (${seasonLabel(season)}).`,
      ...(await projectState(req.user, student))
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 60: remove the bachelor project from the draft (e.g. the wrong student or season).
// The draft keeps its courses.
export async function removeBachelorProject(req, res, next) {
  try {
    const { student, draft } = await loadEditableDraft(req.user, req.params.id);
    if (!draft.bachelorProject?.season) {
      throw new OverviewError(404, `${student.fullName}'s draft schedule has no bachelor project.`);
    }

    const updated = await StudentSchedule.findOneAndUpdate(
      { _id: draft._id, status: 'draft' },
      { $unset: { bachelorProject: '' } },
      { returnDocument: 'after' }
    );
    if (!updated) throw new OverviewError(409, 'This schedule is no longer a draft, so the bachelor project cannot be changed.');

    return res.status(200).json({
      message: 'Bachelor project removed from the draft schedule.',
      ...(await projectState(req.user, student))
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}
