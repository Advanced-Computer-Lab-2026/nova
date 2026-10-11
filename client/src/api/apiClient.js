export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Shared authenticated request helper. JSON and FormData bodies use the same
// token handling; the browser supplies the multipart boundary for FormData.
export async function apiRequest(path, { method = 'GET', body, token, headers = {}, responseType = 'json', signal } = {}) {
  const requestHeaders = { ...headers };
  if (token) requestHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined && !(body instanceof FormData)) {
    requestHeaders['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    signal,
    headers: requestHeaders,
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body)
  });

  if (responseType === 'blob' && response.ok) return response.blob();
  let data = null;
  try { data = await response.json(); } catch { data = null; }

  if (!response.ok) {
    if (response.status === 401 && token && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('nova:unauthorized'));
    }
    const error = new Error(data?.message || `Request failed with status ${response.status}.`);
    error.status = response.status;
    error.details = data?.errors ?? data?.fields ?? [];
    error.response = data;
    throw error;
  }

  return data;
}
