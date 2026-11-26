// Small display helpers shared by the slot-change request pages (reqs 40-48).

export const EMPTY = '—';

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export function formatDate(value) {
  return value ? dateFormat.format(new Date(value)) : EMPTY;
}

export function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

// e.g. "Tutorial T4 · Wednesday 10:00–11:30 · C3.201"
export function slotLabel(slot) {
  if (!slot) return EMPTY;
  return `${capitalize(slot.type)} ${slot.groupNumber} · ${slot.day} ${slot.startTime}–${slot.endTime} · ${slot.room}`;
}

// The status is always shown as text; the class only adds a matching colour.
export function statusPillClass(status) {
  return `slot-change-status is-${status}`;
}

// Tone of the shared status pill (the label is always shown as text too).
export function statusTone(status) {
  return { pending: 'warning', approved: 'success', rejected: 'danger', withdrawn: 'muted' }[status] ?? 'muted';
}
