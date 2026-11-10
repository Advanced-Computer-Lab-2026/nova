import crypto from 'node:crypto';

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_API = 'https://www.googleapis.com/calendar/v3';
const SCOPE = 'https://www.googleapis.com/auth/calendar.events';

function getConfig() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, CALENDAR_TOKEN_ENCRYPTION_KEY } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
    const error = new Error('Google Calendar is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI.');
    error.statusCode = 503;
    throw error;
  }
  if (!CALENDAR_TOKEN_ENCRYPTION_KEY) {
    const error = new Error('Calendar token encryption is not configured. Set CALENDAR_TOKEN_ENCRYPTION_KEY.');
    error.statusCode = 503;
    throw error;
  }
  const key = Buffer.from(CALENDAR_TOKEN_ENCRYPTION_KEY, 'base64');
  if (key.length !== 32) {
    const error = new Error('CALENDAR_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key.');
    error.statusCode = 503;
    throw error;
  }
  return { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, redirectUri: GOOGLE_REDIRECT_URI, key };
}

export function googleCalendarConfigured() {
  try { getConfig(); return true; }
  catch { return false; }
}

export function encryptCalendarTokens(tokens) {
  const { key } = getConfig();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(tokens), 'utf8'), cipher.final()]);
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}

export function decryptCalendarTokens(value) {
  const { key } = getConfig();
  const [ivText, tagText, encryptedText] = String(value || '').split('.');
  if (!ivText || !tagText || !encryptedText) throw new Error('Stored calendar credentials are invalid.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivText, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
  const clear = Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64url')), decipher.final()]);
  return JSON.parse(clear.toString('utf8'));
}

export function buildGoogleAuthorizationUrl(state) {
  const { clientId, redirectUri } = getConfig();
  const url = new URL(GOOGLE_AUTH);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state
  }).toString();
  return url.toString();
}

export async function exchangeGoogleCode(code) {
  const config = getConfig();
  const response = await fetch(GOOGLE_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri, grant_type: 'authorization_code' })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.access_token) throw new Error(result.error_description || 'Google Calendar authorization could not be completed.');
  return { accessToken: result.access_token, refreshToken: result.refresh_token, expiresAt: Date.now() + (result.expires_in || 3600) * 1000 };
}

export async function getGoogleAccessToken(encryptedTokens) {
  const tokens = decryptCalendarTokens(encryptedTokens);
  if (tokens.accessToken && tokens.expiresAt > Date.now() + 60_000) return { tokens, accessToken: tokens.accessToken };
  const config = getConfig();
  if (!tokens.refreshToken) throw new Error('Google Calendar authorization expired. Please connect it again.');
  const response = await fetch(GOOGLE_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, refresh_token: tokens.refreshToken, grant_type: 'refresh_token' })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.access_token) throw new Error(result.error_description || 'Google Calendar authorization expired. Please connect it again.');
  const updated = { ...tokens, accessToken: result.access_token, expiresAt: Date.now() + (result.expires_in || 3600) * 1000 };
  return { tokens: updated, accessToken: updated.accessToken };
}

export async function googleCalendarRequest(accessToken, path, options = {}) {
  const response = await fetch(`${GOOGLE_API}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error?.message || 'Google Calendar request failed.');
    error.statusCode = response.status === 401 ? 401 : 502;
    throw error;
  }
  return result;
}
