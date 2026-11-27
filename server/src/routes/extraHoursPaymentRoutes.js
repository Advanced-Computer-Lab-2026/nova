import { Router } from 'express';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';
import Role from '../data/enums/role.enum.js';
import {
  deferPayment, exportRecords, financialRecordDetails, financialRecords, myRecords, payByGateway, payByWallet, paymentResult,
  requestReversal, reverseRecord, settlementDocument, settlementDocumentPdf, settlementOptions
} from '../controllers/extraHoursPaymentController.js';

// Reqs 90-100: settling approved extra-hours requests and the resulting financial records.
const router = Router();
router.use(requireAuthenticated);

const student = requireRole(Role.ADVISING_STUDENT);
router.get('/requests/:requestId/settlement', student, settlementOptions);
router.post('/requests/:requestId/wallet-payment', student, payByWallet);
router.post('/requests/:requestId/gateway-payment', student, payByGateway);
router.post('/requests/:requestId/deferral', student, deferPayment);
router.get('/payments/:recordId/result', student, paymentResult);
router.get('/me', student, myRecords);
router.post('/:recordId/reversal-request', student, requestReversal);

const staff = requireRole(Role.COORDINATOR, Role.ADMINISTRATOR);
router.get('/', staff, financialRecords);
router.get('/export', staff, exportRecords); // Req 127 (before /:recordId so "export" is not read as an ID)
router.get('/:recordId', staff, financialRecordDetails); // Req 101
router.post('/:recordId/reversal', staff, reverseRecord); // Req 102: refund or cancel the charge

router.get('/:recordId/document', requireRole(Role.ADVISING_STUDENT, Role.COORDINATOR, Role.ADMINISTRATOR), settlementDocument);
router.get('/:recordId/document.pdf', requireRole(Role.ADVISING_STUDENT, Role.COORDINATOR, Role.ADMINISTRATOR), settlementDocumentPdf);
export default router;
