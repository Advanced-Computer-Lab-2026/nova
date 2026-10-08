// Small display helpers shared by the student list and the student details.

export const EMPTY = '—';

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : EMPTY;
}

// e.g. "Ready for Student Review" -> "is-ready-for-student-review", used to colour the pill.
export function statusClass(status) {
  return `directory-status is-${status.toLowerCase().replace(/\s+/g, '-')}`;
}
