import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import { describeSlot, isObjectId, slotsOverlap } from '../utils/courseOfferingValidation.js';

const SEASONS = ['winter', 'spring', 'summer'];
const ALLOWED_FIELDS = ['sourceAcademicYear', 'sourceSeason', 'targetTermId', 'dryRun'];

const termName = (term) => `${term.season.charAt(0).toUpperCase()}${term.season.slice(1)} ${term.academicYear}`;
const sameText = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

// Only the structure is copied. Enrolled students, assigned counts (remaining capacity is
// recalculated from the copied maximum capacity), schedule assignments, swap or change
// requests, publication status and activity history are NOT copied.
function copyOffering(source, targetTermId) {
  return {
    course: source.course._id,
    term: targetTermId,
    instructors: [...(source.instructors ?? [])],
    eligibleGroups: (source.eligibleGroups ?? []).map((group) => ({ major: group.major, semester: group.semester })),
    isPublished: false,
    slots: (source.slots ?? []).map((slot) => ({
      type: slot.type,
      groupNumber: slot.groupNumber,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room,
      maximumCapacity: slot.maximumCapacity,
      assignedStudentCount: 0
    }))
  };
}

// Room and instructor conflicts of each copy against every other offering in the target term
// (existing offerings and the other copies). Conflicts are flagged for review, not blocked.
function findConflicts(copies, existing) {
  const all = [
    ...existing.map((offering) => ({ code: offering.course?.code ?? 'another course', instructors: offering.instructors ?? [], slots: offering.slots ?? [], isCopy: false })),
    ...copies.map((copy) => ({ ...copy, isCopy: true }))
  ];
  const conflictsByCode = new Map();
  const seen = new Set();
  const add = (code, message) => conflictsByCode.set(code, [...(conflictsByCode.get(code) ?? []), message]);

  all.forEach((a, i) => {
    all.forEach((b, j) => {
      if (j <= i || (!a.isCopy && !b.isCopy)) return;
      const sharedInstructors = a.instructors.filter((name) => b.instructors.some((other) => sameText(name, other)));
      a.slots.forEach((slotA) => {
        b.slots.forEach((slotB) => {
          if (!slotsOverlap(slotA, slotB)) return;
          const messages = [];
          if (sameText(slotA.room, slotB.room)) {
            messages.push(`Room conflict: ${a.code} ${describeSlot(slotA)} overlaps ${b.code} ${describeSlot(slotB)}.`);
          }
          if (sharedInstructors.length > 0) {
            messages.push(`Instructor conflict (${sharedInstructors.join(', ')}): ${a.code} ${slotA.type} group ${slotA.groupNumber} and ${b.code} ${slotB.type} group ${slotB.groupNumber} both run ${slotA.day} ${slotA.startTime}-${slotA.endTime}.`);
          }
          messages.forEach((message) => {
            if (seen.has(message)) return;
            seen.add(message);
            if (a.isCopy) add(a.code, message);
            if (b.isCopy) add(b.code, message);
          });
        });
      });
    });
  });
  return conflictsByCode;
}

// Req 24: the Administrator duplicates the course offerings of a previous Winter, Spring or
// Summer term into an existing target term. Every copy is an unpublished draft that must be
// reviewed and published before scheduling uses it. Offerings that already exist in the
// target term are skipped, never overwritten. Send { dryRun: true } to preview the result.
export async function duplicateCourseOfferings(req, res, next) {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ message: 'Request body must be a valid object.' });
    }
    const unexpected = Object.keys(body).filter((field) => !ALLOWED_FIELDS.includes(field));
    if (unexpected.length > 0) {
      return res.status(400).json({ message: 'Unexpected fields in request body.', fields: unexpected });
    }

    const { sourceAcademicYear, sourceSeason, targetTermId } = body;
    const dryRun = body.dryRun === true;
    if (typeof sourceAcademicYear !== 'string' || !sourceAcademicYear.trim()) {
      return res.status(400).json({ message: 'Select the source academic year.' });
    }
    if (!SEASONS.includes(sourceSeason)) {
      return res.status(400).json({ message: 'The source season must be winter, spring or summer.' });
    }
    if (!isObjectId(targetTermId)) {
      return res.status(400).json({ message: 'Select an existing target academic term.' });
    }

    const [sourceTerm, targetTerm] = await Promise.all([
      AcademicTerm.findOne({ academicYear: sourceAcademicYear.trim(), season: sourceSeason }),
      AcademicTerm.findById(targetTermId)
    ]);
    if (!sourceTerm) {
      return res.status(404).json({ message: `There is no ${sourceSeason} ${sourceAcademicYear} term to copy from.` });
    }
    if (!targetTerm) {
      return res.status(404).json({ message: 'The target academic term was not found.' });
    }
    if (sourceTerm._id.equals(targetTerm._id)) {
      return res.status(400).json({ message: 'The source and target terms must be different.' });
    }
    if (sourceTerm.startDate >= targetTerm.startDate) {
      return res.status(400).json({ message: `The source term must be a previous term: ${termName(sourceTerm)} does not start before ${termName(targetTerm)}.` });
    }

    const [sourceOfferings, targetOfferings] = await Promise.all([
      CourseOffering.find({ term: sourceTerm._id }).populate('course', 'code name offeringSeasons'),
      CourseOffering.find({ term: targetTerm._id }).populate('course', 'code name')
    ]);
    sourceOfferings.sort((a, b) => (a.course?.code ?? '').localeCompare(b.course?.code ?? ''));

    const existingCourseIds = new Set(targetOfferings.map((offering) => String(offering.course?._id ?? offering.course)));
    const skipped = [];
    const toCopy = [];

    sourceOfferings.forEach((offering) => {
      const course = offering.course;
      if (!course) {
        skipped.push({ code: '—', name: 'Deleted course', reason: 'The course no longer exists in the catalogue.' });
        return;
      }
      if (existingCourseIds.has(String(course._id))) {
        skipped.push({ code: course.code, name: course.name, reason: 'Already offered in the target term (kept as is, not overwritten).' });
        return;
      }
      if (!(course.offeringSeasons ?? []).includes(targetTerm.season)) {
        skipped.push({ code: course.code, name: course.name, reason: `Not offered in the ${targetTerm.season} season according to the course catalogue.` });
        return;
      }
      toCopy.push({ code: course.code, name: course.name, doc: copyOffering(offering, targetTerm._id) });
    });

    const conflictsByCode = findConflicts(
      toCopy.map((item) => ({ code: item.code, instructors: item.doc.instructors, slots: item.doc.slots })),
      targetOfferings
    );

    const created = [];
    for (const item of toCopy) {
      const summary = {
        code: item.code,
        name: item.name,
        slotCount: item.doc.slots.length,
        conflicts: conflictsByCode.get(item.code) ?? []
      };
      if (dryRun) {
        created.push(summary);
        continue;
      }
      try {
        const offering = await CourseOffering.create(item.doc);
        created.push({ ...summary, offeringId: offering._id });
      } catch (error) {
        // Another request created the same offering in the meantime: skip, never overwrite.
        if (error.code === 11000) {
          skipped.push({ code: item.code, name: item.name, reason: 'Already offered in the target term (kept as is, not overwritten).' });
        } else {
          throw error;
        }
      }
    }

    const conflictCount = created.reduce((total, item) => total + item.conflicts.length, 0);
    return res.status(dryRun ? 200 : 201).json({
      status: 'success',
      dryRun,
      sourceTerm: { id: sourceTerm._id, academicYear: sourceTerm.academicYear, season: sourceTerm.season },
      targetTerm: { id: targetTerm._id, academicYear: targetTerm.academicYear, season: targetTerm.season },
      created,
      skipped,
      conflictCount,
      message: dryRun
        ? `${created.length} offering(s) would be copied and ${skipped.length} skipped.`
        : `${created.length} offering(s) copied to ${termName(targetTerm)} as unpublished drafts; ${skipped.length} skipped. Review and publish them before scheduling.`
    });
  } catch (error) {
    return next(error);
  }
}
