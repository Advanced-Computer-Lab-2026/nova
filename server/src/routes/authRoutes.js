import express from 'express';
import { login, logout } from '../controllers/authController.js';
import { requestPasswordReset, confirmPasswordReset } from '../controllers/passwordResetController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

router.post('/login', login);
router.post('/logout', requireAuthenticated, logout);
router.post('/password-reset/request', requestPasswordReset);
router.post('/password-reset/confirm', confirmPasswordReset);

export default router;
