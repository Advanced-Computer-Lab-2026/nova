import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import CalendarOAuthState from '../models/CalendarOAuthState.js';
import User from '../models/User.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { buildGoogleAuthorizationUrl, encryptCalendarTokens, exchangeGoogleCode, getGoogleAccessToken, googleCalendarConfigured, googleCalendarRequest } from '../services/googleCalendarService.js';

const UNIVERSITY_TIMEZONE = process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo';

function frontendUrl(status) {
  const base = process.env.CLIENT_URL || 'http://localhost:5173';
  const url = new URL(base);
  url.searchParams.set('calendar', status);
  return url.toString();
}

export function getCalendarStatus(req, res) {
  return res.json({ provider: 'google', configured: googleCalendarConfigured(), connected: Boolean(req.user.calendarConnections?.google?.connectedAt), lastSyncedAt: req.user.calendarConnections?.google?.lastSyncedAt || null });
}

export async function connectGoogleCalendar(req, res, next) {
  try {
    const nonce = crypto.randomBytes(24).toString('base64url');
    const state = jwt.sign({ userId: String(req.user._id), nonce, purpose: 'google-calendar-oauth' }, process.env.JWT_SECRET, { expiresIn: '10m', issuer: 'nova-calendar' });
    const authorizationUrl = buildGoogleAuthorizationUrl(state);
    const nonceHash = crypto.createHash('sha256').update(nonce).digest('hex');
    await CalendarOAuthState.create({ nonceHash, user: req.user._id, expiresAt: new Date(Date.now() + 10 * 60_000) });
    return res.json({ authorizationUrl });
  } catch (error) { return next(error); }
}

export async function googleCalendarCallback(req, res) {
  try {
    const { code, state, error } = req.query;
    if (error || typeof code !== 'string' || typeof state !== 'string') return res.redirect(frontendUrl('failed'));
    const claims = jwt.verify(state, process.env.JWT_SECRET, { issuer: 'nova-calendar' });
    if (claims.purpose !== 'google-calendar-oauth') return res.redirect(frontendUrl('failed'));
    const nonceHash = crypto.createHash('sha256').update(claims.nonce || '').digest('hex');
    const stateRecord = await CalendarOAuthState.findOneAndDelete({ nonceHash, user: claims.userId, expiresAt: { $gt: new Date() } });
    if (!stateRecord) return res.redirect(frontendUrl('failed'));
    const tokens = await exchangeGoogleCode(code);
    if (!tokens.refreshToken) throw new Error('Google did not return a refresh token. Disconnect and reconnect with consent.');
    await User.findByIdAndUpdate(claims.userId, { $set: { 'calendarConnections.google.encryptedTokens': encryptCalendarTokens(tokens), 'calendarConnections.google.connectedAt': new Date(), 'calendarConnections.google.calendarId': 'primary' } });
    return res.redirect(frontendUrl('connected'));
  } catch (error) {
    console.error('Google Calendar callback failed:', error.message);
    return res.redirect(frontendUrl('failed'));
  }
}

function localDate(date) { return new Date(date).toISOString().slice(0, 10); }
function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
function nextOccurrence(firstDate, targetDay) {
  const day = new Date(`${firstDate}T00:00:00.000Z`).getUTCDay();
  return addDays(firstDate, (targetDay - day + 7) % 7);
}
function timePart(value) {
  const match = String(value).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (minute > 59 || hour > (match[3] ? 12 : 23) || (match[3] && hour < 1)) return null;
  if (match[3]) hour = (hour % 12) + (match[3].toUpperCase() === 'PM' ? 12 : 0);
  return `${String(hour).padStart(2, '0')}:${match[2]}`;
}
export function buildCalendarEvent(schedule, term, course, offering, slot) {
  const dayMap = { sunday: 0, sun: 0, su: 0, s: 0, monday: 1, mon: 1, mo: 1, m: 1, tuesday: 2, tue: 2, tu: 2, t: 2, wednesday: 3, wed: 3, we: 3, w: 3, thursday: 4, thu: 4, thur: 4, th: 4, tth: 4, r: 4, friday: 5, fri: 5, fr: 5, f: 5, saturday: 6, sat: 6, sa: 6 };
  const targetDay = dayMap[String(slot.day).toLowerCase().trim()];
  if (targetDay === undefined) return null;
  const startTime = timePart(slot.startTime);
  const endTime = timePart(slot.endTime);
  if (!startTime || !endTime) return null;
  const startDate = nextOccurrence(localDate(term.teachingStartDate), targetDay);
  const endDate = localDate(term.teachingEndDate);
  if (startDate > endDate) return null;
  const instructors = (offering.instructors || []).filter(Boolean);
  const scheduleId = String(schedule._id);
  const slotId = String(slot._id);
  const resourceId = crypto.createHash('sha256').update(`${scheduleId}:${slotId}`).digest('hex').slice(0, 32);
  return {
    id: resourceId.toLowerCase(),
    summary: `${course.code} · ${course.name}`,
    description: [`${slot.type[0].toUpperCase()}${slot.type.slice(1)} · Group ${slot.groupNumber}`, instructors.length ? `Instructor: ${instructors.join(', ')}` : null, `NOVA schedule ${scheduleId}`].filter(Boolean).join('\n'),
    location: slot.room,
    start: { dateTime: `${startDate}T${startTime}:00`, timeZone: UNIVERSITY_TIMEZONE },
    end: { dateTime: `${startDate}T${endTime}:00`, timeZone: UNIVERSITY_TIMEZONE },
    recurrence: [`RRULE:FREQ=WEEKLY;UNTIL=${endDate.replaceAll('-', '')}T235959Z`],
    extendedProperties: { private: { novaManagedBy: 'nova', novaScheduleId: scheduleId, novaSlotId: slotId } }
  };
}

export async function syncProcessedSchedule(req, res, next) {
  try {
    const userId = req.user._id || req.user.id;
    const user = await User.findById(userId).select('+calendarConnections.google.encryptedTokens');
    const connection = user?.calendarConnections?.google;
    if (!connection?.encryptedTokens) return res.status(409).json({ message: 'Connect Google Calendar before syncing your schedule.' });
    const schedule = await StudentSchedule.findOne({ student: userId, status: 'processed' }).sort({ processedAt: -1, updatedAt: -1 })
      .populate({ path: 'term' })
      .populate({ path: 'courses.course', select: 'code name' })
      .populate({ path: 'courses.offering', select: 'instructors slots' }).lean();
    if (!schedule || !schedule.term) return res.status(404).json({ message: 'You do not have a processed schedule available to sync.' });
    const auth = await getGoogleAccessToken(connection.encryptedTokens);
    const calendarId = encodeURIComponent(connection.calendarId || 'primary');
    const current = await googleCalendarRequest(auth.accessToken, `/calendars/${calendarId}/events?maxResults=2500&privateExtendedProperty=${encodeURIComponent('novaManagedBy=nova')}`);
    const existing = new Map((current.items || []).map(item => [`${item.extendedProperties?.private?.novaScheduleId}:${item.extendedProperties?.private?.novaSlotId}`, item]));
    const retained = new Set();
    let synchronized = 0;
    const scheduleId = String(schedule._id);
    for (const assigned of schedule.courses || []) {
      const course = assigned.course;
      const offering = assigned.offering;
      if (!course || !offering) continue;
      for (const slotId of assigned.slots || []) {
        const slot = offering.slots.find(candidate => String(candidate._id) === String(slotId));
        if (!slot) continue;
        const event = buildCalendarEvent(schedule, schedule.term, course, offering, slot);
        if (!event) continue;
        const slotKey = `${scheduleId}:${String(slot._id)}`;
        retained.add(slotKey);
        const prior = existing.get(slotKey);
        if (prior) await googleCalendarRequest(auth.accessToken, `/calendars/${calendarId}/events/${encodeURIComponent(prior.id)}`, { method: 'PUT', body: JSON.stringify(event) });
        else await googleCalendarRequest(auth.accessToken, `/calendars/${calendarId}/events`, { method: 'POST', body: JSON.stringify(event) });
        synchronized += 1;
      }
    }
    for (const [eventKey, event] of existing) {
      if (!retained.has(eventKey)) await googleCalendarRequest(auth.accessToken, `/calendars/${calendarId}/events/${encodeURIComponent(event.id)}`, { method: 'DELETE' });
    }
    user.calendarConnections.google.encryptedTokens = encryptCalendarTokens(auth.tokens);
    user.calendarConnections.google.lastSyncedAt = new Date();
    await user.save();
    return res.json({ message: 'Processed schedule synced with Google Calendar.', synchronizedEvents: synchronized, term: { academicYear: schedule.term.academicYear, season: schedule.term.season } });
  } catch (error) { return next(error); }
}

export async function disconnectGoogleCalendar(req, res, next) {
  try {
    await User.findByIdAndUpdate(req.user._id || req.user.id, { $unset: { 'calendarConnections.google': 1 } });
    return res.json({ message: 'Google Calendar was disconnected from Nova.' });
  } catch (error) { return next(error); }
}
