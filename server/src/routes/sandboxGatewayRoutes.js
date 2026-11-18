import { Router } from 'express';
import { cancelCheckoutSession, publicSession, retrieveSession, submitCardPayment } from '../services/sandboxGatewayService.js';

// Public endpoints of the sandbox payment gateway's hosted checkout page (Reqs 91 and 93).
// Like a real hosted checkout, the unguessable session ID is the credential, not a Nova login.
const router = Router();
const handle = fn => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { next(error); }
};

router.get('/sessions/:sessionId', handle(async (req, res) => {
  res.json({ session: publicSession(await retrieveSession(req.params.sessionId)) });
}));

router.post('/sessions/:sessionId/pay', handle(async (req, res) => {
  const { cardNumber, expiry, cvc, holderName } = req.body ?? {};
  // Card fields go straight to validation and are then discarded; they are never saved or logged.
  res.json({ session: publicSession(await submitCardPayment(req.params.sessionId, { cardNumber, expiry, cvc, holderName })) });
}));

router.post('/sessions/:sessionId/cancel', handle(async (req, res) => {
  res.json({ session: publicSession(await cancelCheckoutSession(req.params.sessionId)) });
}));

export default router;
