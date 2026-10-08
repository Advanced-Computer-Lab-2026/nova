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
// Req 7 and 8: params holds the search and filter values, e.g. { search: 'sar', major: 'CS' }.
export const getStudents = (token, params = {}) => get(`/students${toQueryString(params)}`, token);

// Req 8: the choices for each filter dropdown.
export const getStudentFilterOptions = (token) => get('/students/filter-options', token);

// Req 9: one student's details. id is the "id" of a row from getStudents.
export const getStudent = (token, id) => get(`/students/${encodeURIComponent(id)}`, token);
