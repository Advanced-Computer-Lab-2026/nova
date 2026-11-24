import { apiRequest } from './apiClient.js';

// Req 113: a Coordinator accepts or rejects a submitted graduation plan.
// decision: 'accepted' | 'rejected'; note: the required response note.
export const decideGraduationPlan = (token, planId, { decision, note }) =>
  apiRequest(`/graduation-plans/${encodeURIComponent(planId)}/decision`, {
    method: 'PATCH',
    body: { decision, note },
    token
  });

// Req 114: the logged-in advising student's accepted graduation plan ({ plan: null } when none).
export const getMyGraduationPlan = (token) => apiRequest('/graduation-plans/me', { token });
