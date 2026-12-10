import express from 'express';
import {
  ATTACHMENT_FOLDER, deleteMessage, getAttachment, getConversation, listConversations,
  openDirectConversation, sendMessage, setBlocked, setMuted
} from '../controllers/messageController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import { acceptUploads, DOCUMENT_TYPES, IMAGE_TYPES } from '../services/uploadService.js';

// Sprint 3, Feature 1: private messaging (every signed-in role).
const router = express.Router();
router.use(requireAuthenticated);

const attachments = acceptUploads({
  folder: ATTACHMENT_FOLDER,
  field: 'attachments',
  maxFiles: 5,
  maxSizeMb: 10,
  types: [...IMAGE_TYPES, ...DOCUMENT_TYPES],
  typeLabel: 'pictures (JPG, PNG, GIF, WebP) or documents (PDF, Word, Excel, PowerPoint, TXT, CSV)'
});

router.get('/conversations', listConversations);
router.post('/conversations', openDirectConversation);
router.get('/conversations/:id', getConversation);
router.post('/conversations/:id/messages', attachments, sendMessage);
router.delete('/conversations/:id/messages/:messageId', deleteMessage);
router.get('/conversations/:id/messages/:messageId/attachments/:attachmentId', getAttachment);
router.put('/conversations/:id/mute', setMuted);
router.put('/conversations/:id/block', setBlocked);

export default router;
