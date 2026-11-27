import {
  deferToNextInstallment, getSettlementDocument, getSettlementOptions, listFinancialRecords, listMyRecords,
  payWithWallet, startGatewayPayment, syncGatewayRecord, formatRecord
} from '../services/extraHoursPaymentService.js';
import { renderSettlementDocumentPdf, settlementDocumentFileName } from '../services/extraHoursReceiptPdfService.js';
import ExtraHoursFinancialRecord from '../models/ExtraHoursFinancialRecord.js';
import { exportFinancialRecords, getFinancialRecordDetails, requestFinancialReversal, reverseFinancialRecord } from '../services/extraHoursFinanceAdminService.js';

const handle = fn => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};

// Req 90
export const settlementOptions = handle(async (req, res) => {
  res.json(await getSettlementOptions(req.params.requestId, req.user));
});

// Req 91 (wallet)
export const payByWallet = handle(async (req, res) => {
  res.status(201).json({ record: await payWithWallet(req.params.requestId, req.user) });
});

// Reqs 91 and 93 (gateway first attempt and retries)
export const payByGateway = handle(async (req, res) => {
  res.status(201).json(await startGatewayPayment(req.params.requestId, req.user));
});

// Req 92
export const deferPayment = handle(async (req, res) => {
  res.status(201).json({ record: await deferToNextInstallment(req.params.requestId, req.user, req.body ?? {}) });
});

// Return page after the gateway: reports the outcome of one of the student's own attempts.
export const paymentResult = handle(async (req, res) => {
  const record = await ExtraHoursFinancialRecord.findOne({ _id: req.params.recordId, student: req.user._id }).select('gatewaySessionId').lean()
    .catch(() => null);
  if (!record) return res.status(404).json({ message: 'Payment not found.' });
  const synced = record.gatewaySessionId ? await syncGatewayRecord(record.gatewaySessionId) : await ExtraHoursFinancialRecord.findById(record._id).lean();
  return res.json({ record: formatRecord(synced) });
});

// Req 97
export const myRecords = handle(async (req, res) => {
  res.json({ records: await listMyRecords(req.user) });
});

// Reqs 98, 99 and 100
export const financialRecords = handle(async (req, res) => {
  res.json(await listFinancialRecords(req.query));
});

// Req 94 (view)
export const settlementDocument = handle(async (req, res) => {
  res.json({ document: await getSettlementDocument(req.params.recordId, req.user) });
});

// Req 94 (download)
export const settlementDocumentPdf = handle(async (req, res) => {
  const document = await getSettlementDocument(req.params.recordId, req.user);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${settlementDocumentFileName(document)}"`);
  renderSettlementDocumentPdf(document).pipe(res);
});

// Req 101: one record's full details, opened from the list.
export const financialRecordDetails = handle(async (req, res) => {
  res.json(await getFinancialRecordDetails(req.params.recordId));
});

// Req 102: refund a paid charge to the wallet, or cancel an outstanding deferred charge.
export const requestReversal = handle(async (req, res) => {
  await requestFinancialReversal(req.params.recordId, req.user, req.body?.reason);
  res.status(201).json({ message: 'Reversal request sent to the coordinator.' });
});

export const reverseRecord = handle(async (req, res) => {
  res.json(await reverseFinancialRecord(req.params.recordId, req.user, req.body ?? {}));
});

// Req 127: the records matching the current search and filters, as a CSV file.
export const exportRecords = handle(async (req, res) => {
  const csv = await exportFinancialRecords(req.query);
  const day = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="extra-hours-financial-records-${day}.csv"`);
  res.send(csv);
});
