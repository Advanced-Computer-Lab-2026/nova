import express from 'express';
import { login } from '../controllers/authController.js';
import { requestPasswordReset, confirmPasswordReset } from '../controllers/passwordResetController.js';

const router = express.Router();

router.post('/login', login);
router.post('/password-reset/request', requestPasswordReset);
router.post('/password-reset/confirm', confirmPasswordReset);

export default router;
