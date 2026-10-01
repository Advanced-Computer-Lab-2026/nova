import Role from '../data/enums/role.enum.js';

export default function requireCoordinator(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication is required.' });
  }

  if (req.user.role !== Role.COORDINATOR) {
    return res.status(403).json({ message: 'Coordinator access is required.' });
  }

  return next();
}
