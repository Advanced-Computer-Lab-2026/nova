import { apiRequest } from './apiClient.js';

export const extraHoursRequest = (token, path = '', options = {}) => apiRequest(`/extra-hours-requests${path}`, { ...options, token });
export const listExtraHours = (token, filters, signal) => {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value !== 'all'));
  return extraHoursRequest(token, `?${query}`, { signal });
};
