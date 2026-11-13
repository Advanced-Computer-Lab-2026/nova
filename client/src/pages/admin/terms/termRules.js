// Shared by the create (req 16) and update (req 17) term forms. The rules mirror the server
// (academicTermController.js) so mistakes are shown next to the field before saving; the
// server still validates everything.

export const SEASONS = ['winter', 'spring', 'summer'];

export const DATE_FIELDS = [
  { name: 'startDate', label: 'Term start' },
  { name: 'endDate', label: 'Term end' },
  { name: 'teachingStartDate', label: 'Teaching start' },
  { name: 'teachingEndDate', label: 'Teaching end' },
  { name: 'advisingDeadline', label: 'Advising deadline', hint: 'Advising actions are blocked after this date.' },
  { name: 'wholeScheduleSwapDeadline', label: 'Whole-schedule-swap deadline', hint: 'Normal-student whole-schedule swaps are blocked after this date.' }
];

export const EMPTY_TERM = {
  academicYear: '',
  season: 'winter',
  ...Object.fromEntries(DATE_FIELDS.map(({ name }) => [name, '']))
};

// "2026-09-01T00:00:00.000Z" -> "2026-09-01" for <input type="date">.
export const toDateInput = (value) => (value ? new Date(value).toISOString().slice(0, 10) : '');

export function termToForm(term) {
  return {
    academicYear: term.academicYear,
    season: term.season,
    ...Object.fromEntries(DATE_FIELDS.map(({ name }) => [name, toDateInput(term[name])]))
  };
}

export const termLabel = (term) =>
  term ? `${term.season.charAt(0).toUpperCase()}${term.season.slice(1)} ${term.academicYear}` : '';

// Returns { fieldName: message } for every problem in a complete term form.
export function validateTermForm(form) {
  const errors = {};
  const year = /^(\d{4})\/(\d{4})$/.exec(form.academicYear.trim());
  if (!form.academicYear.trim()) errors.academicYear = 'Enter the academic year.';
  else if (!year || Number(year[2]) !== Number(year[1]) + 1) errors.academicYear = 'Use two consecutive years, for example 2026/2027.';

  if (!SEASONS.includes(form.season)) errors.season = 'Choose Winter, Spring or Summer.';

  DATE_FIELDS.forEach(({ name, label }) => {
    if (!form[name]) errors[name] = `Enter the ${label.toLowerCase()} date.`;
  });
  if (Object.keys(errors).some((name) => DATE_FIELDS.some((field) => field.name === name))) return errors;

  const d = Object.fromEntries(DATE_FIELDS.map(({ name }) => [name, form[name]]));
  if (d.startDate >= d.endDate) errors.endDate = 'Term end must be after term start.';
  if (d.teachingStartDate < d.startDate) errors.teachingStartDate = 'Teaching must start on or after the term start.';
  if (d.teachingEndDate > d.endDate) errors.teachingEndDate = 'Teaching must end on or before the term end.';
  if (!errors.teachingEndDate && d.teachingStartDate >= d.teachingEndDate) errors.teachingEndDate = 'Teaching end must be after teaching start.';
  if (d.advisingDeadline < d.startDate || d.advisingDeadline > d.endDate) errors.advisingDeadline = 'Must fall between the term start and end.';
  if (d.wholeScheduleSwapDeadline < d.startDate || d.wholeScheduleSwapDeadline > d.endDate) errors.wholeScheduleSwapDeadline = 'Must fall between the term start and end.';
  return errors;
}

// Where today falls relative to a term, shown as text in the terms table.
export function termTiming(term, today = new Date()) {
  const now = today.toISOString().slice(0, 10);
  const start = toDateInput(term.startDate);
  const end = toDateInput(term.endDate);
  if (now < start) return { label: 'Upcoming', tone: 'info' };
  if (now > end) return { label: 'Ended', tone: 'muted' };
  return { label: 'Current', tone: 'success' };
}

// Whether an action guarded by one of the deadlines is still open today.
export const deadlineOpen = (deadline, today = new Date()) =>
  today.toISOString().slice(0, 10) <= toDateInput(deadline);
