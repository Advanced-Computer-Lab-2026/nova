import { apiRequest } from './apiClient.js';

// Reqs 90-100: settling approved extra-hours requests and the resulting financial records.
const finance = (token, path, options = {}) => apiRequest(`/extra-hours-finance${path}`, { ...options, token });

export const getSettlementOptions = (token, requestId, signal) => finance(token, `/requests/${requestId}/settlement`, { signal });
export const payFromWallet = (token, requestId) => finance(token, `/requests/${requestId}/wallet-payment`, { method: 'POST' });
export const startGatewayPayment = (token, requestId) => finance(token, `/requests/${requestId}/gateway-payment`, { method: 'POST' });
export const confirmDeferral = (token, requestId) => finance(token, `/requests/${requestId}/deferral`, { method: 'POST', body: { confirm: true } });
export const getPaymentResult = (token, recordId, signal) => finance(token, `/payments/${recordId}/result`, { signal });
export const listMyFinancialRecords = (token, signal) => finance(token, '/me', { signal });
export const getSettlementDocument = (token, recordId, signal) => finance(token, `/${recordId}/document`, { signal });
export const downloadSettlementDocument = (token, recordId) => finance(token, `/${recordId}/document.pdf`, { responseType: 'blob' });
const filterQuery = filters => new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value !== 'all' && value !== undefined));
export const listFinancialRecords = (token, filters, signal) => finance(token, `?${filterQuery(filters)}`, { signal });

// Req 101: one record's full details. Req 102: refund it or cancel its deferred charge.
export const getFinancialRecordDetails = (token, recordId, signal) => finance(token, `/${recordId}`, { signal });
export const requestFinancialReversal = (token, recordId, reason) => finance(token, `/${recordId}/reversal-request`, { method: 'POST', body: { reason } });
export const reverseFinancialRecord = (token, recordId, reason) => finance(token, `/${recordId}/reversal`, { method: 'POST', body: { reason } });

// Req 127: the records matching the current search and filters (every page), as a CSV file.
export const exportFinancialRecords = (token, filters) => {
  const { page, ...rest } = filters;
  return finance(token, `/export?${filterQuery(rest)}`, { responseType: 'blob' });
};

// The sandbox payment gateway's hosted checkout (public; the session ID is the credential).
const gateway = (path, options = {}) => apiRequest(`/sandbox-gateway${path}`, options);
export const getCheckoutSession = (sessionId, signal) => gateway(`/sessions/${sessionId}`, { signal });
export const payCheckoutSession = (sessionId, card) => gateway(`/sessions/${sessionId}/pay`, { method: 'POST', body: card });
export const cancelCheckoutSession = sessionId => gateway(`/sessions/${sessionId}/cancel`, { method: 'POST' });

// Opens the hosted checkout. The student leaves Nova, like with a real payment gateway.
export function goToCheckout(checkoutPath) {
  window.location.assign(checkoutPath);
}
