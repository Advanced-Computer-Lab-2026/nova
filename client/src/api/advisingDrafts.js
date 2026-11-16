import { apiRequest } from './apiClient.js';

const schedulePath = (studentId, scheduleId) =>
  `/schedules/students/${encodeURIComponent(studentId)}/${encodeURIComponent(scheduleId)}`;

// Req 74: the drafts the signed-in Advisor or Coordinator can continue editing.
export const getSavedDrafts = (token) => apiRequest('/schedules/drafts', { token });

// Req 74: save an incomplete draft to continue later.
export const saveDraft = (token, studentId, scheduleId) =>
  apiRequest(`${schedulePath(studentId, scheduleId)}/save`, { method: 'POST', body: {}, token });

// Req 79: every validation issue of a draft schedule.
export const getScheduleValidation = (token, studentId, scheduleId) =>
  apiRequest(`${schedulePath(studentId, scheduleId)}/validation`, { token });

// Req 80: mark a complete, valid schedule Ready for Student Review.
export const markScheduleReady = (token, studentId, scheduleId) =>
  apiRequest(`${schedulePath(studentId, scheduleId)}/ready`, { method: 'POST', body: {}, token });

// Req 81: process (finalize) a reviewed, valid advising schedule.
export const processSchedule = (token, scheduleId) =>
  apiRequest(`/schedule-activity/${encodeURIComponent(scheduleId)}/process`, { method: 'POST', body: {}, token });

// Req 82: reopen a processed advising schedule; the reason is required.
export const reopenSchedule = (token, scheduleId, reason) =>
  apiRequest(`/schedule-activity/${encodeURIComponent(scheduleId)}/reopen`, { method: 'POST', body: { reason }, token });
