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

// Req 6: every GUC student and their current scheduling workflow status.
// Req 7 (search) and req 8 (filters) will pass their values here as query parameters.
export const getStudents = (token) => get('/students', token);
