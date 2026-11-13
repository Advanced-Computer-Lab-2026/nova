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
