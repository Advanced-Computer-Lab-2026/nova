import { apiRequest } from './apiClient.js';

// Req 16 / 17: every academic term, newest first.
export const listAcademicTerms = (token) => apiRequest('/academic-terms', { token });

// Req 16: create an academic term with its registration and advising-season dates.
export const createAcademicTerm = (token, term) =>
  apiRequest('/academic-terms', { method: 'POST', body: term, token });
