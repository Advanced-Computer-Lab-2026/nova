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

// Builds "?search=sar&major=CS" from an object, leaving out empty values.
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

// Req 6: every GUC student and their current scheduling workflow status.
// Req 7: params.search narrows the list (req 8 filters will be passed the same way).
export const getStudents = (token, params = {}) => get(`/students${toQueryString(params)}`, token);
