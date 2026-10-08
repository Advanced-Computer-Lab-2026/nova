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

// studentId = null means the logged-in advising student's own record (/me).
// Otherwise it is the advising student's account id or student ID (advisors and coordinators).
function basePath(studentId) {
  return studentId
    ? `/academic-history/students/${encodeURIComponent(studentId)}`
    : '/academic-history/me';
}

// Req 54: completed courses with grades, current courses and remaining courses.
export const getAcademicHistory = (token, studentId = null) => get(basePath(studentId), token);
