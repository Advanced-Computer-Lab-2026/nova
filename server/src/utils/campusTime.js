// Dates are stored as "YYYY-MM-DD" and times as 24-hour "HH:MM", both meaning wall-clock time
// on campus (UNIVERSITY_TIMEZONE), so a 10:00 meeting is 10:00 in Cairo whatever the server zone.
export const CAMPUS_TIMEZONE = process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
export const WEEK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function isValidDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export const isValidTime = (value) => typeof value === 'string' && TIME_PATTERN.test(value);

export function toMinutes(time) {
  const [hours, minutes] = String(time).split(':').map(Number);
  return hours * 60 + minutes;
}

export function fromMinutes(total) {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function campusParts(instant) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CAMPUS_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(instant);
  return Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
}

// The real instant of a campus date and time (handles daylight-saving changes).
export function campusInstant(date, time = '00:00') {
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  const wallClock = Date.UTC(year, month - 1, day, hours, minutes);
  let guess = wallClock;
  for (let step = 0; step < 2; step += 1) {
    const parts = campusParts(new Date(guess));
    const shown = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    guess += wallClock - shown;
  }
  return new Date(guess);
}

export function campusToday(now = new Date()) {
  const parts = campusParts(now);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function campusNowTime(now = new Date()) {
  const parts = campusParts(now);
  return `${parts.hour}:${parts.minute}`;
}

export function addDays(date, days) {
  const [year, month, day] = date.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return next.toISOString().slice(0, 10);
}

export function weekdayOf(date) {
  const [year, month, day] = date.split('-').map(Number);
  return WEEK_DAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

export const rangesOverlap = (startA, endA, startB, endB) =>
  toMinutes(startA) < toMinutes(endB) && toMinutes(startB) < toMinutes(endA);

// A Date (e.g. a term boundary saved at midnight UTC) as its "YYYY-MM-DD" day.
export const dayOf = (value) => (value ? new Date(value).toISOString().slice(0, 10) : null);
