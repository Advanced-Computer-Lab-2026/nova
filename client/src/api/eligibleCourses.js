const API_URL = import.meta.env.VITE_API_URL || '/api';
const BASE = '/advising-course-eligibility';
async function get(path, token) {
 const response = await fetch(`${API_URL}${BASE}${path}`, { headers: { Authorization: `Bearer ${token}` } });
 const data = await response.json().catch(() => ({}));
 if (!response.ok) { const error = new Error(data.message || 'The eligibility request failed. Please try again.'); error.status = response.status; throw error; }
 return data;
}
export const getEligibilityTerms = (token) => get('/terms', token);
export const getEligibleCourses = (token, studentId, termId, draftId) => get(`/students/${encodeURIComponent(studentId)}/courses?termId=${encodeURIComponent(termId)}${draftId ? `&draftId=${encodeURIComponent(draftId)}` : ''}`, token);
export const getEligibleOfferingSlots = (token, studentId, termId, offeringId) => get(`/students/${encodeURIComponent(studentId)}/offerings/${encodeURIComponent(offeringId)}/slots?termId=${encodeURIComponent(termId)}`, token);
