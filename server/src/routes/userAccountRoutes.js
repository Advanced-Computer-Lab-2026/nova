import express from 'express';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireAdministrator from '../middleware/requireAdministrator.js';
import { listUserAccounts, updateAccountStatus } from '../controllers/userAccountController.js';

const router = express.Router();

router.use(requireAuthenticated, requireAdministrator);
router.get('/', listUserAccounts);
router.patch('/:userId/status', updateAccountStatus);

export default router;
