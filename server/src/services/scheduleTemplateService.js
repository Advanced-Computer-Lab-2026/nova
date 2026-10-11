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
const majorKey = (major = '') => {
  const normalized = String(major).trim().toUpperCase();
  return normalized === 'CS' || normalized === 'MET' ? 'CSEN' : normalized;
};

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

    const types = new Set();
    for (const slotId of picked) {
      const slot = offering.slots.id(slotId);
      if (!slot) throw httpError(400, `Slot ${slotId} does not belong to ${code}.`);
      if (types.has(slot.type)) throw httpError(400, `Two ${slot.type} slots selected for ${code}.`);
      types.add(slot.type);
      chosen.push({ code, slot });
    }
  }

  chosen.forEach((a, i) =>
    chosen.slice(i + 1).forEach((b) => {
      if (overlaps(a.slot, b.slot)) {
        throw httpError(400, `Time clash: ${a.code} ${a.slot.type} and ${b.code} ${b.slot.type} (${a.slot.day}).`);
      }
    })
  );
}
