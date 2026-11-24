// Time helpers for the dashboard: greeting, today's column, the "now" line and the next class.
const WEEK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const toMinutes = (time) => {
  const [hours, minutes] = String(time).split(':').map(Number);
  return hours * 60 + minutes;
};

export function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 5) return 'Good evening';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const todayName = (date = new Date()) => WEEK_DAYS[date.getDay()];
export const minutesNow = (date = new Date()) => date.getHours() * 60 + date.getMinutes();

// The next class from now, looking through the rest of today and then the coming days.
// Returns { session, day, daysAhead, startsInMinutes } or null when the week has no classes.
export function findNextClass(days, date = new Date()) {
  if (!days?.length) return null;
  const now = minutesNow(date);
  const todayIndex = date.getDay();
  for (let ahead = 0; ahead < 7; ahead += 1) {
    const dayName = WEEK_DAYS[(todayIndex + ahead) % 7];
    const day = days.find((item) => item.day === dayName);
    if (!day) continue;
    const upcoming = [...day.sessions]
      .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime))
      .find((session) => ahead > 0 || toMinutes(session.startTime) > now);
    if (upcoming) {
      return { session: upcoming, day: dayName, daysAhead: ahead, startsInMinutes: ahead * 1440 + toMinutes(upcoming.startTime) - now };
    }
  }
  return null;
}

// The class happening right now, if any.
export function findCurrentClass(days, date = new Date()) {
  const day = days?.find((item) => item.day === todayName(date));
  const now = minutesNow(date);
  return day?.sessions.find((session) => toMinutes(session.startTime) <= now && now < toMinutes(session.endTime)) ?? null;
}

export function formatCountdown(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return rest ? `${hours}h ${rest}m` : `${hours}h`;
  const daysLeft = Math.floor(hours / 24);
  return `${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
}
