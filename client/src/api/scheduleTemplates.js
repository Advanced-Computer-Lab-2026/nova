import { apiRequest } from './apiClient.js';

// Builds "?term=1&major=CS" from an object, leaving out empty values.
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

// Dropdown choices for the template form: academic terms and majors.
export const getTemplateFormOptions = (token) =>
  apiRequest('/coordinator/schedule-templates/form-options', { token });

// Published offerings (with their slots) that a major and semester can take in a term.
export const getTemplateOfferings = (token, params) =>
  apiRequest(`/coordinator/schedule-templates/offerings${toQueryString(params)}`, { token });

// All templates, optionally filtered by { term, major, semester }.
export const listScheduleTemplates = (token, params = {}) =>
  apiRequest(`/coordinator/schedule-templates${toQueryString(params)}`, { token });

// Req 28: create a standard schedule template.
export const createScheduleTemplate = (token, template) =>
  apiRequest('/coordinator/schedule-templates', { method: 'POST', body: template, token });

// Req 29: update a template (only the fields you send are changed).
export const updateScheduleTemplate = (token, templateId, changes) =>
  apiRequest(`/coordinator/schedule-templates/${encodeURIComponent(templateId)}`, {
    method: 'PUT',
    body: changes,
    token
  });

// Req 30: normal students with the group they are in for a term. params: { term, search, major, semester }.
export const listAssignableStudents = (token, params = {}) =>
  apiRequest(`/coordinator/schedule-students${toQueryString(params)}`, { token });

// Req 30: assign or reassign a normal student (by student ID, e.g. 52-1234) to a template.
export const assignStudentToTemplate = (token, studentId, templateId) =>
  apiRequest(`/coordinator/students/${encodeURIComponent(studentId)}/schedule`, {
    method: 'PUT',
    body: { templateId },
    token
  });
