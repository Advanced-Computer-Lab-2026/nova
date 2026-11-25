// Small display helpers shared by the student list and the student details.

export const EMPTY = '—';

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : EMPTY;
}

// "Sara Ahmed Ali" -> "SA", shown in the round avatar.
export function initials(fullName) {
  const parts = String(fullName ?? '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

// The avatar ring colour for an academic standing (the standing is also given as text).
export function standingTone(standing) {
  const text = String(standing ?? '').toLowerCase();
  if (text.includes('probation')) return 'danger';
  if (text.includes('warning')) return 'warning';
  if (text.includes('good')) return 'success';
  return 'muted';
}

// e.g. "Ready for Student Review" -> "is-ready-for-student-review", used to colour the pill.
export function statusClass(status) {
  return `directory-status is-${status.toLowerCase().replace(/\s+/g, '-')}`;
}
