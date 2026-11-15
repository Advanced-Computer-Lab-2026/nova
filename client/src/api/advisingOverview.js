const API_URL = import.meta.env.VITE_API_URL || '/api';

// Calls the backend with the logged-in user's token and returns the JSON body. Errors keep the
// server's field errors (error.errors) and rule problems (error.problems).
async function send(path, token, { method = 'GET', body } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.message || 'Something went wrong. Please try again.');
    error.status = response.status;
    error.errors = data.errors ?? {};
    error.problems = data.problems ?? [];
    throw error;
  }

  return data;
}

const get = (path, token) => send(path, token);

// Req 59: an advising student's advising reason, credit-hour allowance, schedule status and
// bachelor-project eligibility. studentId is the account id or the student ID (e.g. 61-1001).
export const getAdvisingOverview = (token, studentId) =>
  get(`/advising-overview/${encodeURIComponent(studentId)}`, token);

// Req 60: the bachelor project on the student's draft schedule.
const projectPath = (studentId) => `/advising-overview/${encodeURIComponent(studentId)}/bachelor-project`;
export const getBachelorProject = (token, studentId) => get(projectPath(studentId), token);
// season: 'winter' | 'spring' (adds the project, or changes the season).
export const setBachelorProject = (token, studentId, season) =>
  send(projectPath(studentId), token, { method: 'PUT', body: { season } });
export const removeBachelorProject = (token, studentId) =>
  send(projectPath(studentId), token, { method: 'DELETE' });
