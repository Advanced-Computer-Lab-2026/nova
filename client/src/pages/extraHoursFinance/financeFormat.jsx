// Labels and formatting shared by the extra-hours payment pages (Reqs 90-100).
export const money = (value, currency = 'EGP') => new Intl.NumberFormat('en-EG', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value ?? 0);
export const dateTime = value => (value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '-');
export const dateOnly = value => (value ? new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '-');
export const timeOnly = value => (value ? new Date(value).toLocaleTimeString(undefined, { timeStyle: 'short' }) : '');

export const optionLabels = { pay_now: 'Pay now', next_installment: 'Next university installment' };
export const methodLabels = { wallet: 'Wallet', gateway: 'Card (payment gateway)' };
export const recordStatusLabels = {
  pending: 'Checkout open', paid: 'Paid', failed: 'Failed', cancelled: 'Cancelled', outstanding: 'Outstanding',
  refunded: 'Refunded', charge_cancelled: 'Charge cancelled'
};
export const recordStatusTone = {
  pending: 'is-info', paid: 'is-success', failed: 'is-warning', cancelled: 'is-muted', outstanding: 'is-info',
  refunded: 'is-warning', charge_cancelled: 'is-muted'
};

export function RecordStatus({ status }) {
  return <span className={`kit-pill ${recordStatusTone[status] ?? ''}`}>{recordStatusLabels[status] ?? status}</span>;
}

export function documentLabel(record) {
  return record.status === 'paid' ? 'receipt' : 'confirmation';
}
