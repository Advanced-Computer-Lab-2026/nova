import { apiRequest } from './apiClient.js';

export function getCourseOfferingFormOptions() {
  return apiRequest('/course-offerings/form-options');
}

export function listCourseOfferings(termId) {
  return apiRequest(`/course-offerings?termId=${encodeURIComponent(termId)}`);
}

export function getCourseOffering(offeringId) {
  return apiRequest(`/course-offerings/${offeringId}`);
}

export function createCourseOffering(offering) {
  return apiRequest('/course-offerings', { method: 'POST', body: offering });
}

export function updateCourseOffering(offeringId, changes) {
  return apiRequest(`/course-offerings/${offeringId}`, { method: 'PATCH', body: changes });
}

export function addCourseOfferingSlot(offeringId, slot) {
  return apiRequest(`/course-offerings/${offeringId}/slots`, { method: 'POST', body: slot });
}

export function updateCourseOfferingSlot(offeringId, slotId, slot) {
  return apiRequest(`/course-offerings/${offeringId}/slots/${slotId}`, {
    method: 'PATCH',
    body: slot
  });
}

export function deleteCourseOffering(offeringId) {
  return apiRequest(`/course-offerings/${offeringId}`, { method: 'DELETE' });
}

export function deleteCourseOfferingSlot(offeringId, slotId) {
  return apiRequest(`/course-offerings/${offeringId}/slots/${slotId}`, { method: 'DELETE' });
}
