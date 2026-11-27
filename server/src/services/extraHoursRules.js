// Pure rules shared by submission, preview, approval and tests. All money is whole EGP.
export class ExtraHoursError extends Error {
  constructor(statusCode, message) { super(message); this.statusCode = statusCode; }
}

export function isExtraHoursActivated(request) {
  return Boolean(request?.active && request.decision === 'approved'
    && ['paid', 'deferred_to_next_installment'].includes(request.settlementStatus));
}

export function quoteExtraHours({ courses, repeatedCourseIds, scheduledCourses, requestedHours, standardHours, onProbation, graduatingWithinOneYear }) {
  const fail = (message) => { throw new ExtraHoursError(409, message); };
  if (onProbation !== false) fail(onProbation ? 'Probation students cannot receive extra hours.' : 'Record the student GPA before requesting extra hours.');
  if (!Number.isInteger(standardHours) || standardHours < 1) fail('The student has no standard credit-hour allowance.');
  if (!courses.length || new Set(courses.map(c => String(c._id))).size !== courses.length) fail('Choose distinct courses.');
  const items = courses.map(course => {
    if (!Number.isInteger(course.creditHours) || course.creditHours < 1) fail('Every requested course must have positive whole credit hours.');
    const repeated = repeatedCourseIds.has(String(course._id));
    const pricePerHour = repeated ? 1000 : 800;
    return { course: course._id, code: course.code, name: course.name, creditHours: course.creditHours, repeated, pricePerHour, subtotal: course.creditHours * pricePerHour };
  });
  const hours = items.reduce((sum, item) => sum + item.creditHours, 0);
  if (!Number.isInteger(requestedHours) || requestedHours !== hours) throw new ExtraHoursError(400, `Requested hours must match the selected courses (${hours}).`);
  const combined = new Map();
  for (const course of scheduledCourses) {
    if (!course || !Number.isInteger(course.creditHours) || course.creditHours < 0) fail('A scheduled course is missing valid credit hours.');
    combined.set(String(course._id), course.creditHours);
  }
  const scheduledHours = [...combined.values()].reduce((sum, value) => sum + value, 0);
  items.forEach(item => combined.set(String(item.course), item.creditHours));
  const totalHours = [...combined.values()].reduce((sum, value) => sum + value, 0);
  const maximumHours = Math.min(34, standardHours + (graduatingWithinOneYear ? 34 : 3));
  if (totalHours > maximumHours) fail(`The resulting load is ${totalHours} hours; this student may receive at most ${maximumHours}.`);
  if (totalHours <= standardHours) fail(`The resulting load does not exceed the standard allowance of ${standardHours} hours; extra hours are not needed.`);
  return {
    items, requestedHours: hours, totalCost: items.reduce((sum, item) => sum + item.subtotal, 0),
    eligibility: { onProbation: false, graduatingWithinOneYear, standardHours, scheduledHours, totalHours, maximumHours }
  };
}

export function transitionExtraHours(current, action, actor, note = '', now = new Date()) {
  if (current.decision !== 'pending') throw new ExtraHoursError(409, 'Only a pending request can be decided or withdrawn.');
  if (!['approved', 'rejected', 'withdrawn'].includes(action)) throw new ExtraHoursError(400, 'Choose approve, reject or withdraw.');
  if (action !== 'withdrawn' && (typeof note !== 'string' || !note.trim() || note.trim().length > 2000)) throw new ExtraHoursError(400, 'A response note of 1–2000 characters is required.');
  const settlementStatus = action === 'approved' ? 'awaiting_payment_choice' : 'not_available';
  return {
    // active keeps the request open for settlement; credit-hour availability is
    // independently gated by its settlementStatus.
    decision: action, active: action === 'approved', settlementStatus,
    ...(action !== 'withdrawn' ? { responseNote: note.trim(), decidedBy: actor, decidedAt: now } : {}),
    event: { action, actor, note: note.trim(), occurredAt: now, decision: action, settlementStatus }
  };
}
