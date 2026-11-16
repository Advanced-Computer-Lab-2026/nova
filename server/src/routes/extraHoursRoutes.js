import { Router } from 'express';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';
import Role from '../data/enums/role.enum.js';
import { createExtraHours, decideExtraHours, extraHoursOptions, getExtraHours, listExtraHours, previewExtraHours, withdrawExtraHours } from '../controllers/extraHoursController.js';

const router = Router();
router.use(requireAuthenticated, requireRole(Role.ADVISOR, Role.COORDINATOR, Role.ADVISING_STUDENT));
router.get('/', listExtraHours);
router.get('/options', requireRole(Role.ADVISOR), extraHoursOptions);
router.post('/preview', requireRole(Role.ADVISOR), previewExtraHours);
router.post('/', requireRole(Role.ADVISOR), createExtraHours);
router.get('/:id', getExtraHours);
router.patch('/:id/decision', requireRole(Role.COORDINATOR), decideExtraHours);
router.patch('/:id/withdraw', requireRole(Role.ADVISOR), withdrawExtraHours);
export default router;
