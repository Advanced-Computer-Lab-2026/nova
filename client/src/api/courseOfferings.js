import { apiRequest } from './apiClient.js';

export function getCourseOfferingFormOptions(token) {
  return apiRequest('/course-offerings/form-options', { token });
}

export function listCourseOfferings(token, termId) {
  return apiRequest(`/course-offerings?termId=${encodeURIComponent(termId)}`, { token });
}

export function getCourseOffering(token, offeringId) {
  return apiRequest(`/course-offerings/${offeringId}`, { token });
}

export function createCourseOffering(token, offering) {
  return apiRequest('/course-offerings', { method: 'POST', body: offering, token });
}

export function updateCourseOffering(token, offeringId, changes) {
  return apiRequest(`/course-offerings/${offeringId}`, { method: 'PATCH', body: changes, token });
}

export function addCourseOfferingSlot(token, offeringId, slot) {
  return apiRequest(`/course-offerings/${offeringId}/slots`, { method: 'POST', body: slot, token });
}

export function updateCourseOfferingSlot(token, offeringId, slotId, slot) {
  return apiRequest(`/course-offerings/${offeringId}/slots/${slotId}`, {
    method: 'PATCH',
    body: slot,
    token
  });
}

export function deleteCourseOffering(token, offeringId) {
  return apiRequest(`/course-offerings/${offeringId}`, { method: 'DELETE', token });
}

export function deleteCourseOfferingSlot(token, offeringId, slotId) {
  return apiRequest(`/course-offerings/${offeringId}/slots/${slotId}`, { method: 'DELETE', token });
}
