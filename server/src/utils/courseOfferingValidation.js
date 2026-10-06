import CourseOffering from '../models/CourseOffering.js';

// GUC teaching days (Saturday to Thursday).
export const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
export const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/; // 24-hour "HH:MM"

export function isObjectId(value) {
  return typeof value === 'string' && /^[0-9a-fA-F]{24}$/.test(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

export function toMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

// Two slots overlap when they are on the same day and their time ranges intersect.
export function slotsOverlap(a, b) {
  return (
    a.day === b.day &&
    toMinutes(a.startTime) < toMinutes(b.endTime) &&
    toMinutes(b.startTime) < toMinutes(a.endTime)
  );
}

function sameRoom(a, b) {
  return a.room.toLowerCase() === b.room.toLowerCase();
}

export function describeSlot(slot) {
  return `${slot.type} group ${slot.groupNumber} (${slot.day} ${slot.startTime}-${slot.endTime}, room ${slot.room})`;
}

// Validates instructors, eligible groups and publication status. Returns a list of error messages.
export function validateOfferingDetails({ instructors, eligibleGroups, isPublished }) {
  const errors = [];

  if (
    !Array.isArray(instructors) ||
    instructors.length === 0 ||
    instructors.some((name) => !isNonEmptyString(name))
  ) {
    errors.push('instructors must be a non-empty array of instructor names.');
  }

  if (!Array.isArray(eligibleGroups) || eligibleGroups.length === 0) {
    errors.push('eligibleGroups must be a non-empty array of { major, semester } objects.');
  } else {
    const seen = new Set();
    eligibleGroups.forEach((group, index) => {
      if (!group || !isNonEmptyString(group.major)) {
        errors.push(`eligibleGroups[${index}].major is required.`);
        return;
      }
      if (!Number.isInteger(group.semester) || group.semester < 1 || group.semester > 10) {
        errors.push(`eligibleGroups[${index}].semester must be a whole number from 1 to 10.`);
        return;
      }
      const key = `${group.major.trim().toUpperCase()}-${group.semester}`;
      if (seen.has(key)) {
        errors.push(`eligibleGroups contains a duplicate group: ${key}.`);
      }
      seen.add(key);
    });
  }

  if (isPublished !== undefined && typeof isPublished !== 'boolean') {
    errors.push('isPublished must be true or false.');
  }

  return errors;
}

// Validates the shape of one slot. `label` is used in error messages, e.g. "slots[0]".
export function validateSlot(slot, label = 'slot') {
  const errors = [];

  if (!slot || typeof slot !== 'object' || Array.isArray(slot)) {
    return [`${label} must be an object.`];
  }
  if (!SLOT_TYPES.includes(String(slot.type).trim().toLowerCase())) {
    errors.push(`${label}.type must be one of: ${SLOT_TYPES.join(', ')}.`);
  }
  if (!isNonEmptyString(slot.groupNumber)) {
    errors.push(`${label}.groupNumber is required.`);
  }
  if (!DAYS.some((day) => day.toLowerCase() === String(slot.day).trim().toLowerCase())) {
    errors.push(`${label}.day must be one of: ${DAYS.join(', ')}.`);
  }
  const timesValid = TIME_PATTERN.test(slot.startTime) && TIME_PATTERN.test(slot.endTime);
  if (!timesValid) {
    errors.push(`${label}.startTime and endTime must use 24-hour HH:MM format, e.g. 08:30.`);
  } else if (toMinutes(slot.startTime) >= toMinutes(slot.endTime)) {
    errors.push(`${label}.endTime must be after startTime.`);
  }
  if (!isNonEmptyString(slot.room)) {
    errors.push(`${label}.room is required.`);
  }
  if (!Number.isInteger(slot.maximumCapacity) || slot.maximumCapacity < 1) {
    errors.push(`${label}.maximumCapacity must be a whole number of at least 1.`);
  }

  return errors;
}

// Cleans up a valid slot. The assigned-student count is never taken from the request.
export function normalizeSlot(slot) {
  const day = DAYS.find((d) => d.toLowerCase() === slot.day.trim().toLowerCase());
  return {
    type: slot.type.trim().toLowerCase(),
    groupNumber: slot.groupNumber.trim(),
    day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room.trim(),
    maximumCapacity: slot.maximumCapacity
  };
}

// Checks a list of slots belonging to ONE offering for duplicates and room clashes.
export function findInternalSlotProblems(slots) {
  const errors = [];
  const seenGroups = new Set();

  slots.forEach((slot, i) => {
    const key = `${slot.type}-${slot.groupNumber.toLowerCase()}`;
    if (seenGroups.has(key)) {
      errors.push(`There is more than one ${slot.type} with group number ${slot.groupNumber}.`);
    }
    seenGroups.add(key);

    for (let j = i + 1; j < slots.length; j += 1) {
      if (sameRoom(slot, slots[j]) && slotsOverlap(slot, slots[j])) {
        errors.push(`Room conflict: ${describeSlot(slot)} overlaps ${describeSlot(slots[j])}.`);
      }
    }
  });

  return errors;
}

// Checks ONE slot against the other slots of the same offering (used when adding or updating a slot).
export function findSlotProblemsAgainst(slot, otherSlots) {
  const errors = [];

  otherSlots.forEach((other) => {
    if (
      other.type === slot.type &&
      other.groupNumber.toLowerCase() === slot.groupNumber.toLowerCase()
    ) {
      errors.push(`This offering already has a ${slot.type} with group number ${slot.groupNumber}.`);
    }
    if (sameRoom(slot, other) && slotsOverlap(slot, other)) {
      errors.push(`Room conflict: ${describeSlot(slot)} overlaps ${describeSlot(other)}.`);
    }
  });

  return errors;
}

// Validates a full slots array from a request. Returns { errors, slots } with cleaned-up slots.
export function validateSlots(slots) {
  if (!Array.isArray(slots) || slots.length === 0) {
    return { errors: ['slots must be a non-empty array.'], slots: [] };
  }

  const errors = slots.flatMap((slot, index) => validateSlot(slot, `slots[${index}]`));
  if (errors.length > 0) {
    return { errors, slots: [] };
  }

  const normalized = slots.map(normalizeSlot);
  return { errors: findInternalSlotProblems(normalized), slots: normalized };
}

// Finds slots in OTHER offerings of the same term that use the same room at an overlapping time.
export async function findRoomConflictsInTerm(termId, slots, excludeOfferingId) {
  const rooms = slots.map((slot) => new RegExp(`^${escapeRegex(slot.room)}$`, 'i'));
  const filter = { term: termId, 'slots.room': { $in: rooms } };
  if (excludeOfferingId) {
    filter._id = { $ne: excludeOfferingId };
  }

  const otherOfferings = await CourseOffering.find(filter).populate('course', 'code');
  const conflicts = [];

  otherOfferings.forEach((offering) => {
    offering.slots.forEach((existing) => {
      slots.forEach((slot) => {
        if (sameRoom(slot, existing) && slotsOverlap(slot, existing)) {
          conflicts.push(
            `Room conflict: ${describeSlot(slot)} overlaps ${offering.course?.code ?? 'another course'} ${describeSlot(existing)}.`
          );
        }
      });
    });
  });

  return conflicts;
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
