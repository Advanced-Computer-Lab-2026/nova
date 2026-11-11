export const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
export const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

// The majors a template can be for, stored exactly as the students' major.
export const MAJORS = ['CS', 'DMET'];
export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export const slotTimes = (slot) => `${slot.day} ${slot.startTime}–${slot.endTime}`;

// One line describing a slot, e.g. "Group 3 · Saturday 08:30–10:00 · Room C5.101 · 12 seats left".
export const slotLabel = (slot) =>
  `Group ${slot.groupNumber} · ${slotTimes(slot)} · Room ${slot.room} · ${slot.remainingCapacity} seats left`;

// The sessions of one type and group (e.g. lecture group 1), earliest first. A group can meet more than once a week.
export const groupSessions = (slots, type, groupNumber) =>
  slots.filter((slot) => slot.type === type && String(slot.groupNumber) === String(groupNumber));

// The groups of one type, in the order they first appear: [{ groupNumber, sessions: [slot, ...] }].
export function slotGroups(slots, type) {
  const numbers = [...new Set(slots.filter((slot) => slot.type === type).map((slot) => String(slot.groupNumber)))];
  return numbers.map((groupNumber) => ({ groupNumber, sessions: groupSessions(slots, type, groupNumber) }));
}

// One option for a group, e.g. "Group 1 · Saturday 08:15–09:45 and Saturday 10:00–11:30 · Room H8 · 12 seats left".
// The seats are the fewest left in any of its sessions, because a student takes all of them.
export function groupLabel({ groupNumber, sessions }) {
  const rooms = [...new Set(sessions.map((slot) => slot.room))].join(', ');
  const seats = Math.min(...sessions.map((slot) => slot.remainingCapacity));
  return `Group ${groupNumber} · ${sessions.map(slotTimes).join(' and ')} · Room ${rooms} · ${seats} seats left`;
}

export const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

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

// The term a coordinator page opens on: the most recent term that has templates, otherwise
// the newest term. `terms` come newest first (form options); `templates` are all templates.
export function defaultTermId(terms, templates) {
  const withTemplates = new Set(templates.map((template) => template.term?.id).filter(Boolean));
  return (terms.find((term) => withTemplates.has(term.id)) ?? terms[0])?.id ?? '';
}

// Scrolls an element into view (instantly when the user prefers reduced motion).
export function scrollToElement(element) {
  if (!element) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  element.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}
