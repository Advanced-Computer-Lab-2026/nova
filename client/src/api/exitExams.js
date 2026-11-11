const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Calls the backend with the logged-in user's token. Errors keep the server's field errors
// (error.errors) so a form can show them next to the right fields.
async function request(path, token, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {})
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {})
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.message || 'Something went wrong. Please try again.');
    error.status = response.status;
    error.errors = data.errors ?? {};
    throw error;
  }

  return data;
}

// Req 108: an advising student's exit-exam eligibility, requests and whether the viewer may
// create one. studentId is the account id or the student ID (e.g. 61-1002).
export const getStudentExitExams = (token, studentId) =>
  request(`/exit-exam-requests/students/${encodeURIComponent(studentId)}`, token);

// Req 108: an Advisor requests an exit exam.
export const createExitExamRequest = (token, body) =>
  request('/exit-exam-requests', token, { method: 'POST', body });
