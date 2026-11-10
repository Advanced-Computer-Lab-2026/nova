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

// Req 59: an advising student's advising reason, credit-hour allowance, schedule status and
// bachelor-project eligibility. studentId is the account id or the student ID (e.g. 61-1001).
export const getAdvisingOverview = (token, studentId) =>
  get(`/advising-overview/${encodeURIComponent(studentId)}`, token);
