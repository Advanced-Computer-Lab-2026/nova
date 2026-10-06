const API_BASE_URL = 'http://localhost:5000/api';

// Shared helper for calling the backend. When login (req 1) is ready,
// the authentication token/header should be added here, in one place.
export async function apiRequest(path, { method = 'GET', body } = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = new Error(data?.message || `Request failed with status ${response.status}.`);
    error.status = response.status;
    error.details = Array.isArray(data?.errors) ? data.errors : [];
    throw error;
  }

  return data;
}
