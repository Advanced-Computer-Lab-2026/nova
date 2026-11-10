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

// Builds "?search=sar&status=pending" from an object, leaving out empty values.
function toQueryString(params) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([name, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      query.set(name, String(value).trim());
    }
  });
  const text = query.toString();
  return text ? `?${text}` : '';
}

// Reqs 43, 44, 45: requests visible to the Advisor or Coordinator, with search and filters.
// params = { search, status, advisor, course, submittedFrom, submittedTo }.
export const getSlotChangeRequests = (token, params = {}, signal) =>
  apiRequest(`/slot-change-requests${toQueryString(params)}`, { token, signal });

// Req 45: the choices for each filter dropdown.
export const getSlotChangeFilterOptions = (token) => apiRequest('/slot-change-requests/filter-options', { token });

// Req 46: one request's details.
export const getSlotChangeRequest = (token, id) =>
  apiRequest(`/slot-change-requests/${encodeURIComponent(id)}`, { token });

// Req 47: the current slot and the other groups of the same type, with seats left and clashes.
export const getSlotChangeAlternatives = (token, id) =>
  apiRequest(`/slot-change-requests/${encodeURIComponent(id)}/alternatives`, { token });

// Req 48: body = { decision: 'approve', replacementSlotId, responseNote } or { decision: 'reject', responseNote }.
export const decideSlotChangeRequest = (token, id, body) =>
  apiRequest(`/slot-change-requests/${encodeURIComponent(id)}/decision`, { method: 'POST', body, token });
