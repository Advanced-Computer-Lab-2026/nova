import { apiRequest } from './apiClient.js';

// Sprint 3 endpoints: people (2), messages (1), study groups (3), lost and found (4),
// GPA planner (5) and advising appointments (extra feature).
const get = (path, token, signal) => apiRequest(path, { token, signal });
const send = (method, path, token, body) => apiRequest(path, { method, token, body });

// Files (pictures, attachments) need the login token, so they are fetched as blobs and shown
// through object URLs.
export const fetchFile = (path, token) => apiRequest(path, { token, responseType: 'blob' });

// ---- Feature 2 ----
export const people = {
  myProfile: (token) => get('/people/me/profile', token),
  saveBio: (token, bio) => send('PATCH', '/people/me/profile', token, { bio }),
  uploadPhoto: (token, file) => { const form = new FormData(); form.append('photo', file); return send('PUT', '/people/me/photo', token, form); },
  removePhoto: (token) => send('DELETE', '/people/me/photo', token),
  search: (token, search, signal) => get(`/people/users?search=${encodeURIComponent(search)}`, token, signal),
  profile: (token, id) => get(`/people/users/${id}`, token),
  photoPath: (id) => `/people/users/${id}/photo`,
  availability: (token, id) => get(`/people/users/${id}/availability`, token),
  connections: (token) => get('/people/connections', token),
  request: (token, userId) => send('POST', '/people/connections', token, { userId }),
  respond: (token, id, decision) => send('PATCH', `/people/connections/${id}/respond`, token, { decision }),
  remove: (token, id) => send('DELETE', `/people/connections/${id}`, token),
  setScheduleAccess: (token, id, grant) => send('PUT', `/people/connections/${id}/schedule-access`, token, { grant })
};

// ---- Feature 1 ----
export const messages = {
  conversations: (token) => get('/messages/conversations', token),
  open: (token, userId) => send('POST', '/messages/conversations', token, { userId }),
  conversation: (token, id) => get(`/messages/conversations/${id}`, token),
  send: (token, id, text, files) => {
    const form = new FormData();
    form.append('text', text);
    files.forEach((file) => form.append('attachments', file));
    return send('POST', `/messages/conversations/${id}/messages`, token, form);
  },
  remove: (token, id, messageId) => send('DELETE', `/messages/conversations/${id}/messages/${messageId}`, token),
  attachmentPath: (id, messageId, attachmentId) => `/messages/conversations/${id}/messages/${messageId}/attachments/${attachmentId}`,
  setMuted: (token, id, muted) => send('PUT', `/messages/conversations/${id}/mute`, token, { muted }),
  setBlocked: (token, id, blocked) => send('PUT', `/messages/conversations/${id}/block`, token, { blocked })
};

// ---- Feature 3 ----
export const studyGroups = {
  courses: (token) => get('/study-groups/courses', token),
  list: (token, courseId) => get(`/study-groups${courseId ? `?courseId=${courseId}` : ''}`, token),
  mySessions: (token) => get('/study-groups/my-sessions', token),
  create: (token, body) => send('POST', '/study-groups', token, body),
  join: (token, id, skipSession = false) => send('POST', `/study-groups/${id}/join`, token, { skipSession }),
  skip: (token, id) => send('POST', `/study-groups/${id}/skip`, token, {}),
  attend: (token, id) => send('POST', `/study-groups/${id}/attend`, token, {})
};

// ---- Feature 4 ----
export const lostFound = {
  listed: (token) => get('/lost-found', token),
  mine: (token) => get('/lost-found/mine', token),
  submit: (token, { photo, description, location }) => {
    const form = new FormData();
    if (photo) form.append('photo', photo);
    form.append('description', description);
    form.append('location', location);
    return send('POST', '/lost-found', token, form);
  },
  photoPath: (id) => `/lost-found/${id}/photo`,
  claim: (token, id) => send('POST', `/lost-found/${id}/claim`, token, {}),
  finishChat: (token, conversationId, returned) => send('POST', `/lost-found/chats/${conversationId}/finish`, token, { returned }),
  confirmReturned: (token, id) => send('POST', `/lost-found/${id}/confirm-returned`, token, {}),
  reviewQueue: (token, status) => get(`/lost-found/review?status=${status}`, token),
  review: (token, id, decision, reason) => send('PATCH', `/lost-found/${id}/review`, token, { decision, reason })
};

// ---- Feature 5 ----
export const gpaPlanner = {
  load: (token) => get('/gpa-planner', token),
  project: (token, body) => send('POST', '/gpa-planner/project', token, body),
  saveScenario: (token, body, id) => send(id ? 'PUT' : 'POST', id ? `/gpa-planner/scenarios/${id}` : '/gpa-planner/scenarios', token, body),
  deleteScenario: (token, id) => send('DELETE', `/gpa-planner/scenarios/${id}`, token)
};

// ---- Extra feature: advising appointments ----
export const appointments = {
  mySlots: (token) => get('/appointments/slots/mine', token),
  publish: (token, body) => send('POST', '/appointments/slots', token, body),
  updateSlot: (token, id, body) => send('PATCH', `/appointments/slots/${id}`, token, body),
  deleteSlot: (token, id) => send('DELETE', `/appointments/slots/${id}`, token),
  advisorMeetings: (token, scope) => get(`/appointments/meetings/advisor?scope=${scope}`, token),
  markOutcome: (token, id, status) => send('PATCH', `/appointments/meetings/${id}/outcome`, token, { status }),
  saveNotes: (token, id, notes) => send('PUT', `/appointments/meetings/${id}/notes`, token, { notes }),
  booking: (token) => get('/appointments/booking', token),
  book: (token, body) => send('POST', '/appointments/book', token, body),
  myMeetings: (token) => get('/appointments/meetings/mine', token),
  reschedule: (token, id, slotId) => send('POST', `/appointments/meetings/${id}/reschedule`, token, { slotId }),
  cancel: (token, id, reason) => send('POST', `/appointments/meetings/${id}/cancel`, token, { reason }),
  studentHistory: (token, studentId) => get(`/appointments/students/${encodeURIComponent(studentId)}/history`, token),
  allMeetings: (token, filters) => get(`/appointments/meetings?${new URLSearchParams(Object.entries(filters).filter(([, value]) => value))}`, token)
};
