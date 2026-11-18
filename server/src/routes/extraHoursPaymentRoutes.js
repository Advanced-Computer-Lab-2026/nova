import { Router } from 'express';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';
import Role from '../data/enums/role.enum.js';
import {
  deferPayment, financialRecords, myRecords, payByGateway, payByWallet, paymentResult,
  settlementDocument, settlementDocumentPdf, settlementOptions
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

// Administrators have read-only access; every staff route here is a read.
router.get('/', requireRole(Role.COORDINATOR, Role.ADMINISTRATOR), financialRecords);

router.get('/:recordId/document', requireRole(Role.ADVISING_STUDENT, Role.COORDINATOR, Role.ADMINISTRATOR), settlementDocument);
router.get('/:recordId/document.pdf', requireRole(Role.ADVISING_STUDENT, Role.COORDINATOR, Role.ADMINISTRATOR), settlementDocumentPdf);
export default router;
