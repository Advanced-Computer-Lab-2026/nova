export const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
export const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

export const slotTimes = (slot) => `${slot.day} ${slot.startTime}–${slot.endTime}`;

// One line describing a slot, e.g. "Group 3 · Saturday 08:30–10:00 · Room C5.101 · 12 seats left".
export const slotLabel = (slot) =>
  `Group ${slot.groupNumber} · ${slotTimes(slot)} · Room ${slot.room} · ${slot.remainingCapacity} seats left`;

const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

// Pairs of chosen slots that are on the same day at overlapping times.
export function findClashes(chosen) {
  const clashes = [];
  chosen.forEach((a, index) => {
    chosen.slice(index + 1).forEach((b) => {
      if (overlaps(a.slot, b.slot)) {
        clashes.push(`${a.code} ${a.slot.type} and ${b.code} ${b.slot.type} clash on ${a.slot.day}.`);
      }
    });
  });
  return clashes;
}
