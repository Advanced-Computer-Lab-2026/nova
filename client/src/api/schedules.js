import { apiRequest } from './apiClient.js';

const get = (path, token) => apiRequest(path, { token });

// Req 31: the logged-in student's current weekly schedule.
export const getMySchedule = (token) => get('/schedules/me', token);

// Req 31: a student's current weekly schedule, for advisors, coordinators and administrators.
export const getStudentSchedule = (token, studentId) =>
  get(`/schedules/students/${encodeURIComponent(studentId)}`, token);

// Req 78: remove one assigned slot from an advising student's editable schedule.
export const removeStudentScheduleSlot = (token, studentId, scheduleId, courseId, slotId) =>
  apiRequest(
    `/schedules/students/${encodeURIComponent(studentId)}/${encodeURIComponent(scheduleId)}/courses/${encodeURIComponent(courseId)}/slots/${encodeURIComponent(slotId)}`,
    { method: 'DELETE', token }
  );

// Req 72: remove one non-mandatory course from an advising student's draft schedule.
export const removeStudentScheduleCourse = (token, studentId, scheduleId, courseId) =>
  apiRequest(
    `/schedules/students/${encodeURIComponent(studentId)}/${encodeURIComponent(scheduleId)}/courses/${encodeURIComponent(courseId)}`,
    { method: 'DELETE', token }
  );

// Req 71: add an eligible non-mandatory course to an advising student's draft.
export const addEligibleStudentScheduleCourse = (token, studentId, scheduleId, courseId) =>
  apiRequest(
    `/schedules/students/${encodeURIComponent(studentId)}/${encodeURIComponent(scheduleId)}/courses`,
    { method: 'POST', body: { courseId }, token }
  );

// Req 76: view slot options for a course already in an advising student's draft.
export const getDraftCourseSlotOptions = (token, studentId, scheduleId, courseId) =>
  get(`/schedules/students/${encodeURIComponent(studentId)}/${encodeURIComponent(scheduleId)}/courses/${encodeURIComponent(courseId)}/slot-options`, token);

// Req 76: assign slots to an existing course in an advising student's draft.
export const assignDraftCourseSlots = (token, studentId, scheduleId, courseId, slotIds) =>
  apiRequest(
    `/schedules/students/${encodeURIComponent(studentId)}/${encodeURIComponent(scheduleId)}/courses/${encodeURIComponent(courseId)}/slots`,
    { method: 'POST', body: { slotIds }, token }
  );

// Req 77: change an assigned component by replacing all weekly sessions in its group.
export const changeStudentScheduleSlot = (token, studentId, scheduleId, courseId, slotId, replacementSlotId) =>
  apiRequest(
    `/schedules/students/${encodeURIComponent(studentId)}/${encodeURIComponent(scheduleId)}/courses/${encodeURIComponent(courseId)}/slots/${encodeURIComponent(slotId)}`,
    { method: 'PUT', body: { replacementSlotId }, token }
  );

// Req 32: the logged-in student's registered courses and credit hours.
export const getMyRegisteredCourses = (token) => get('/schedules/me/courses', token);

// Req 33: the assigned lecture, tutorial and lab of one registered course.
export const getMyRegisteredCourse = (token, courseId) =>
  get(`/schedules/me/courses/${encodeURIComponent(courseId)}`, token);

// Req 49: the logged-in student's processed schedule as a PDF file (returned as a Blob).
export async function downloadMySchedulePdf(token) {
  return apiRequest('/schedules/me/download', { token, responseType: 'blob' });
}
