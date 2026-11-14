import { apiRequest } from './apiClient.js';

const BASE = '/student/schedule/swap-requests';

// Req 35: body = { desiredTemplateIds: [groupId, ...] } (groups come from req 34's eligible groups).
export const createSwapRequest = (token, desiredTemplateIds) =>
  apiRequest(BASE, { method: 'POST', body: { desiredTemplateIds }, token });

// Req 36: open requests from other students that the logged-in student can complete.
export const getOpenSwapRequests = (token) => apiRequest(`${BASE}/open`, { token });

// Req 37: complete another student's request.
export const completeSwapRequest = (token, id) =>
  apiRequest(`${BASE}/${encodeURIComponent(id)}/complete`, { method: 'POST', body: {}, token });

// Req 38: the student's own requests (submitted and completed) with their statuses.
export const getMySwapRequests = (token) => apiRequest(BASE, { token });

// Req 39: withdraw an open request.
export const withdrawSwapRequest = (token, id) =>
  apiRequest(`${BASE}/${encodeURIComponent(id)}/withdraw`, { method: 'PATCH', body: {}, token });

// Req 34 (already built): the groups a student could swap into.
export const getEligibleGroups = (token) => apiRequest('/student/schedule/eligible-groups', { token });
