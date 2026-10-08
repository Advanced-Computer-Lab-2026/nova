const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Calls the backend with the logged-in user's token and returns the JSON body.
async function get(path, token) {
  const response = await fetch(`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.message || 'Something went wrong. Please try again.');
    error.status = response.status;
    throw error;
  }

  return data;
}

// Req 31: the logged-in student's current weekly schedule.
export const getMySchedule = (token) => get('/schedules/me', token);

// Req 31: a student's current weekly schedule, for advisors, coordinators and administrators.
export const getStudentSchedule = (token, studentId) =>
  get(`/schedules/students/${encodeURIComponent(studentId)}`, token);

// Req 32: the logged-in student's registered courses and credit hours.
export const getMyRegisteredCourses = (token) => get('/schedules/me/courses', token);

// Req 33: the assigned lecture, tutorial and lab of one registered course.
export const getMyRegisteredCourse = (token, courseId) =>
  get(`/schedules/me/courses/${encodeURIComponent(courseId)}`, token);

// Req 49: the logged-in student's processed schedule as a PDF file (returned as a Blob).
export async function downloadMySchedulePdf(token) {
  const response = await fetch(`${API_URL}/schedules/me/download`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message || 'The schedule could not be downloaded. Please try again.');
  }

  return response.blob();
}
