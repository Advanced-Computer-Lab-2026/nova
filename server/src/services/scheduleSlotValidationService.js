import CourseOffering from '../models/CourseOffering.js';

const conflict = (message) => Object.assign(new Error(message), { status: 409 });
const toMinutes = (time) => {
  const [hours, minutes] = String(time).split(':').map(Number);
  return hours * 60 + minutes;
};

export function timetableSlotsOverlap(a, b) {
  return String(a.day).toLowerCase() === String(b.day).toLowerCase()
    && toMinutes(a.startTime) < toMinutes(b.endTime)
    && toMinutes(b.startTime) < toMinutes(a.endTime);
}

// Shared by Req76 assignment and Req77 replacement so both validate against the
// same persisted schedule and use the same clash definition.
export async function assertNoSlotOverlaps({ schedule, candidates, excludedSlots = [], session }) {
  const offeringIds = [...new Set([
    ...schedule.courses.map((entry) => String(entry.offering)),
    ...candidates.map((entry) => String(entry.offeringId))
  ])];
  let query = CourseOffering.find({ _id: { $in: offeringIds } }).populate('course', 'code');
  if (session) query = query.session(session);
  const offerings = await query;
  const offeringsById = new Map(offerings.map((offering) => [String(offering._id), offering]));
  const excluded = new Set(excludedSlots.map(({ offeringId, slotId }) => `${offeringId}:${slotId}`));
  const existing = [];

  for (const courseEntry of schedule.courses) {
    const offeringId = String(courseEntry.offering);
    const offering = offeringsById.get(offeringId);
    if (!offering) throw conflict('An existing course offering could not be loaded, so timetable clashes cannot be checked.');
    for (const slotId of courseEntry.slots.map(String)) {
      if (excluded.has(`${offeringId}:${slotId}`)) continue;
      const slot = offering.slots.id(slotId);
      if (!slot) throw conflict('An existing assigned slot no longer exists, so timetable clashes cannot be checked.');
      existing.push({ ...slot.toObject(), offeringId, courseCode: offering.course?.code ?? 'Course' });
    }
  }

  const normalizedCandidates = candidates.map((candidate) => {
    const offeringId = String(candidate.offeringId);
    const offering = offeringsById.get(offeringId);
    if (!offering) throw conflict('The selected offering could not be loaded, so timetable clashes cannot be checked.');
    const slot = typeof candidate.slot.toObject === 'function' ? candidate.slot.toObject() : candidate.slot;
    return { ...slot, offeringId, courseCode: offering.course?.code ?? 'Course' };
  });

  for (let index = 0; index < normalizedCandidates.length; index += 1) {
    const candidate = normalizedCandidates[index];
    const clash = existing.find((slot) => timetableSlotsOverlap(candidate, slot));
    if (clash) {
      throw conflict(`Time clash on ${candidate.day}: ${candidate.courseCode} ${candidate.type} overlaps ${clash.courseCode} ${clash.type}.`);
    }
    const otherSelected = normalizedCandidates.slice(index + 1).find((slot) => timetableSlotsOverlap(candidate, slot));
    if (otherSelected) {
      throw conflict(`The selected slots overlap on ${candidate.day}: ${candidate.type} and ${otherSelected.type}.`);
    }
  }
  return offeringsById;
}
