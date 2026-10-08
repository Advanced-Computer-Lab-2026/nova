import { apiRequest } from './apiClient.js';

export const getCourses = (token) => apiRequest('/courses', { token });
export const getCourse = (token, id) => apiRequest(`/courses/${encodeURIComponent(id)}`, { token });
export const createCourse = (token, course) => apiRequest('/courses', { method: 'POST', body: course, token });
export const updateCourse = (token, id, course) =>
  apiRequest(`/courses/${encodeURIComponent(id)}`, { method: 'PATCH', body: course, token });
export const deleteCourse = (token, id) =>
  apiRequest(`/courses/${encodeURIComponent(id)}`, { method: 'DELETE', token });
export const importCourses = (token, file) => {
  const body = new FormData();
  body.append('file', file);
  return apiRequest('/courses/import', { method: 'POST', body, token });
};
