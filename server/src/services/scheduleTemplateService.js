import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';

export const httpError = (status, message) => Object.assign(new Error(message), { status });

// Turns known errors into JSON responses, passes unknown ones to the global handler.
export function handleError(error, res, next) {
  if (error.status) return res.status(error.status).json({ message: error.message });
  if (error.code === 11000) {
    return res.status(409).json({ message: 'A template for this term, major, semester and group already exists.' });
  }
  if (error.name === 'CastError' || error.name === 'ValidationError') {
    return res.status(400).json({ message: error.message });
  }
  return next(error);
}

// Times are "HH:MM" (24h, zero-padded), so string comparison works.
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
// "CS" -> "CSEN"; every other major stays itself (upper-cased), so "DMET" stays "DMET".
// "MET" is the faculty (CS and DMET both belong to it), not a major, so it is not mapped.
// Exported so the template course list (req 28) and group assignment (req 30) compare majors the same way.
export const majorKey = (major = '') => {
  const normalized = String(major).trim().toUpperCase();
  return normalized === 'CS' ? 'CSEN' : normalized;
};

export const SLOT_TYPE_ORDER = ['lecture', 'tutorial', 'lab'];

export const termLabel = (term) =>
  term ? `${term.season.charAt(0).toUpperCase()}${term.season.slice(1)} ${term.academicYear}` : '';

// One slot in the shape the frontend shows (used by the template, assignment and swap pages).
export function describeSlot(slot) {
  return {
    id: String(slot._id),
    type: slot.type,
    groupNumber: slot.groupNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room,
    remainingCapacity: slot.maximumCapacity - slot.assignedStudentCount
  };
}

// The courses of a template with the chosen slots, lecture first, then tutorial, then lab.
// Needs `courses.offering` populated together with the offering's `course`.
// Entries whose offering, course or slot no longer exists are left out instead of crashing.
export function describeTemplateCourses(template) {
  return template.courses
    .filter((entry) => entry.offering?.course)
    .map((entry) => ({
      offeringId: String(entry.offering._id),
      courseCode: entry.offering.course.code,
      courseName: entry.offering.course.name,
      slots: entry.selectedSlots
        .map((slotId) => entry.offering.slots.id(slotId))
        .filter(Boolean)
        .map(describeSlot)
        .sort((a, b) => SLOT_TYPE_ORDER.indexOf(a.type) - SLOT_TYPE_ORDER.indexOf(b.type))
    }));
}

// Checks the chosen offerings/slots for a template. Throws httpError on the first problem.
export async function validateTemplateCourses({ term, major, semester, courses }) {
  if (!(await AcademicTerm.exists({ _id: term }))) throw httpError(404, 'Academic term not found.');
  if (!Array.isArray(courses) || courses.length === 0) throw httpError(400, 'Select at least one course.');

  const ids = courses.map((c) => String(c.offering));
  if (new Set(ids).size !== ids.length) throw httpError(400, 'A course offering appears more than once.');

  const offerings = await CourseOffering.find({ _id: { $in: ids } }).populate('course', 'code');
  const chosen = [];

  for (const entry of courses) {
    const offering = offerings.find((o) => o.id === String(entry.offering));
    if (!offering) throw httpError(404, `Course offering ${entry.offering} not found.`);
    const code = offering.course.code;

    if (!offering.isPublished || String(offering.term) !== String(term)) {
      throw httpError(400, `${code} is not a published offering in this term.`);
    }
    if (
      offering.eligibleGroups.length &&
      !offering.eligibleGroups.some((g) => majorKey(g.major) === majorKey(major) && g.semester === Number(semester))
    ) {
      throw httpError(400, `${code} is not offered to ${major} semester ${semester}.`);
    }

    const picked = entry.selectedSlots ?? [];
    if (!picked.length) throw httpError(400, `Select at least one slot for ${code}.`);
    if (new Set(picked.map(String)).size !== picked.length) throw httpError(400, `A slot of ${code} is selected twice.`);

    // A course can meet more than once a week (e.g. two lectures). For each type, the template takes one
    // group (e.g. lecture group 1) with every session of that group, so students never get half of a group.
    const slots = picked.map((slotId) => {
      const slot = offering.slots.id(slotId);
      if (!slot) throw httpError(400, `Slot ${slotId} does not belong to ${code}.`);
      return slot;
    });
    for (const type of new Set(slots.map((slot) => slot.type))) {
      const ofType = slots.filter((slot) => slot.type === type);
      const groups = new Set(ofType.map((slot) => slot.groupNumber));
      if (groups.size > 1) throw httpError(400, `Pick one ${type} group for ${code}, not ${groups.size}.`);
      const group = ofType[0].groupNumber;
      const sessions = offering.slots.filter((slot) => slot.type === type && slot.groupNumber === group);
      if (ofType.length !== sessions.length) {
        throw httpError(400, `${code} ${type} group ${group} meets ${sessions.length} times a week. Include all of its sessions.`);
      }
    }
    slots.forEach((slot) => chosen.push({ code, slot }));
  }

  chosen.forEach((a, i) =>
    chosen.slice(i + 1).forEach((b) => {
      if (overlaps(a.slot, b.slot)) {
        throw httpError(400, `Time clash: ${a.code} ${a.slot.type} and ${b.code} ${b.slot.type} (${a.slot.day}).`);
      }
    })
  );
}
