import express from 'express';
import {
  claimItem, confirmReturned, finishClaimChat, getItemPhoto, listApprovedItems, listForReview,
  listMyItems, LOST_FOUND_FOLDER, reviewItem, studentRoles, submitItem
} from '../controllers/lostFoundController.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';
import { acceptUploads } from '../services/uploadService.js';

// Sprint 3, Feature 4: Campus Lost and Found (students submit and browse, administrators review).
const router = express.Router();
router.use(requireAuthenticated);

const student = requireRole(...studentRoles);
const admin = requireRole(Role.ADMINISTRATOR);

router.get('/review', admin, listForReview);
router.patch('/:id/review', admin, reviewItem);

router.get('/', student, listApprovedItems);
router.get('/mine', student, listMyItems);
router.post('/', student, acceptUploads({ folder: LOST_FOUND_FOLDER, field: 'photo', maxSizeMb: 5 }), submitItem);
router.post('/:id/claim', student, claimItem);
router.post('/:id/confirm-returned', student, confirmReturned);
router.post('/chats/:conversationId/finish', student, finishClaimChat);
router.get('/:id/photo', getItemPhoto);

export default router;
