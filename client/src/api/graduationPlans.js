import { apiRequest } from './apiClient.js';

// Graduation plans (reqs 103-107, 110, 111).

// Req 103: remaining courses, credit-hour limit, upcoming terms and approved exit exam of a student.
export const getPlanningData = (token, studentIdentifier) =>
  apiRequest(`/graduation-plans/planning/${encodeURIComponent(studentIdentifier)}`, { token });

// Live rule check while placing courses. Nothing is saved.
export const checkGraduationPlan = (token, studentId, terms, signal) =>
  apiRequest('/graduation-plans/check', { method: 'POST', body: { studentId, terms }, token, signal });

// Req 103: create a complete plan (saved as a private draft until submitted).
export const createGraduationPlan = (token, studentId, terms) =>
  apiRequest('/graduation-plans', { method: 'POST', body: { studentId, terms }, token });

export const getGraduationPlan = (token, planId) =>
  apiRequest(`/graduation-plans/${encodeURIComponent(planId)}`, { token });

// Req 106: save an unfinished plan as a private draft (not every course needs a term yet).
export const saveDraftGraduationPlan = (token, studentId, terms) =>
  apiRequest('/graduation-plans/drafts', { method: 'POST', body: { studentId, terms }, token });

// The signed-in Advisor's own plans. status: 'draft' | 'submitted' | 'accepted' | '' (all).
export const listMyGraduationPlans = (token, status = '') =>
  apiRequest(`/graduation-plans/mine${status ? `?status=${encodeURIComponent(status)}` : ''}`, { token });

// Req 104: update an own draft (submitted plans cannot be updated).
export const updateGraduationPlan = (token, planId, terms) =>
  apiRequest(`/graduation-plans/${encodeURIComponent(planId)}`, { method: 'PATCH', body: { terms }, token });

// Req 105: delete an own draft (submitted plans cannot be deleted).
export const deleteGraduationPlan = (token, planId) =>
  apiRequest(`/graduation-plans/${encodeURIComponent(planId)}`, { method: 'DELETE', token });

// Req 107: submit a finalized plan; it becomes read-only while awaiting the Coordinator's decision.
export const submitGraduationPlan = (token, planId) =>
  apiRequest(`/graduation-plans/${encodeURIComponent(planId)}/submit`, { method: 'POST', token });

// Req 110: submitted plans and their statuses (Advisor: own; Coordinator: all). Never drafts.
export const listSubmittedGraduationPlans = (token, params = {}) => {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value)).toString();
  return apiRequest(`/graduation-plans/submitted${query ? `?${query}` : ''}`, { token });
};

// Req 111: statuses and Advisors for the Coordinator's filters.
export const getSubmittedPlanFilterOptions = (token) =>
  apiRequest('/graduation-plans/submitted/filter-options', { token });
