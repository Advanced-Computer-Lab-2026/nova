import { apiRequest } from './apiClient.js';

export function getCourseOfferingFormOptions() {
  return apiRequest('/course-offerings/form-options');
}

export function createCourseOffering(offering) {
  return apiRequest('/course-offerings', { method: 'POST', body: offering });
}
