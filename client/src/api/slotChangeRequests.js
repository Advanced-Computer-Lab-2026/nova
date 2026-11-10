import { apiRequest } from './apiClient.js';

// Req 40: the review-ready schedule, the slots that may be changed and whether a request is allowed now.
export const getMySlotChangeOptions = (token) => apiRequest('/slot-change-requests/me/options', { token });

// Req 40: request a change to one slot. body = { courseId, slotId, preferenceNote }.
export const createSlotChangeRequest = (token, body) =>
  apiRequest('/slot-change-requests', { method: 'POST', body, token });

// Req 41: the student's own requests, statuses and responses.
export const getMySlotChangeRequests = (token) => apiRequest('/slot-change-requests/me', { token });

// Req 42: withdraw a pending request.
export const withdrawSlotChangeRequest = (token, id) =>
  apiRequest(`/slot-change-requests/${encodeURIComponent(id)}/withdraw`, { method: 'PATCH', body: {}, token });
