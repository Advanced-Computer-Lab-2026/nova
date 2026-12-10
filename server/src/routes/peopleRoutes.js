import express from 'express';
import {
  getMyProfile, getUserAvailability, getUserPhoto, getUserProfile, listConnections, PHOTO_FOLDER,
  removeConnection, removeMyPhoto, respondToConnection, searchUsers, sendConnectionRequest,
  setScheduleAccess, updateMyProfile, uploadMyPhoto
} from '../controllers/peopleController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import { acceptUploads } from '../services/uploadService.js';

// Sprint 3, Feature 2: profiles, connections and schedule sharing (every signed-in role).
const router = express.Router();
router.use(requireAuthenticated);

router.get('/me/profile', getMyProfile);
router.patch('/me/profile', updateMyProfile);
router.put('/me/photo', acceptUploads({ folder: PHOTO_FOLDER, field: 'photo', maxSizeMb: 3 }), uploadMyPhoto);
router.delete('/me/photo', removeMyPhoto);

router.get('/users', searchUsers);
router.get('/users/:id', getUserProfile);
router.get('/users/:id/photo', getUserPhoto);
router.get('/users/:id/availability', getUserAvailability);

router.get('/connections', listConnections);
router.post('/connections', sendConnectionRequest);
router.patch('/connections/:id/respond', respondToConnection);
router.put('/connections/:id/schedule-access', setScheduleAccess);
router.delete('/connections/:id', removeConnection);

export default router;
