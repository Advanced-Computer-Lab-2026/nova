import express from 'express';
import {
  attendStudySession, createStudyGroup, getMyStudyCourses, joinStudyGroup, listMySessions,
  listStudyGroups, skipStudySession
} from '../controllers/studyGroupController.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';

// Sprint 3, Feature 3: course study groups (students).
const router = express.Router();
router.use(requireAuthenticated, requireRole(Role.NORMAL_STUDENT, Role.ADVISING_STUDENT));

router.get('/courses', getMyStudyCourses);
router.get('/my-sessions', listMySessions);
router.get('/', listStudyGroups);
router.post('/', createStudyGroup);
router.post('/:id/join', joinStudyGroup);
router.post('/:id/skip', skipStudySession);
router.post('/:id/attend', attendStudySession);

export default router;
