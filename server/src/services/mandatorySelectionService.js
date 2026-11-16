import { summarizeBachelorCourses } from './bachelorProjectService.js';

export function validateMandatorySelection({ selected, candidates, existing, allowance, bachelorProject }) {
  if (!Array.isArray(selected) || !selected.length || selected.some(id => typeof id !== 'string') || new Set(selected).size !== selected.length) {
    throw Object.assign(new Error('Select one or more different mandatory courses.'), { status: 400 });
  }
  const additions = selected.map(id => candidates.find(c => String(c._id) === id));
  if (additions.some(c => !c)) throw Object.assign(new Error('A selected course is no longer mandatory. Refresh the list.'), { status: 409 });
  if (selected.some(id => existing.some(c => String(c?._id) === id))) throw Object.assign(new Error('A selected course is already in the draft.'), { status: 409 });
  const courses = [...existing, ...additions];
  if (courses.some(c => !c || !Number.isFinite(c.creditHours))) throw Object.assign(new Error('Course credit hours are missing.'), { status: 409 });
  const hours = courses.reduce((sum, c) => sum + c.creditHours, 0);
  if (!Number.isFinite(allowance)) throw Object.assign(new Error('The credit-hour allowance is unavailable. Check the student profile.'), { status: 409 });
  if (hours > allowance) throw Object.assign(new Error(`The selection totals ${hours} hours, above the ${allowance}-hour allowance. Extra hours must be activated through the extra-hours workflow.`), { status: 409 });
  if (bachelorProject) {
    const summary = summarizeBachelorCourses(courses);
    if (summary.problems.length) throw Object.assign(new Error(summary.problems[0]), { status: 409 });
  }
  return { additions, hours };
}

export function validateRemovalReason(reason) {
  if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 1000) {
    throw Object.assign(new Error('Provide a removal reason between 1 and 1000 characters.'), { status: 400 });
  }
  return reason.trim();
}
