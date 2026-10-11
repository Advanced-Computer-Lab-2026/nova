import Role from '../data/enums/role.enum.js';

export default function requireAdvisorOrCoordinator(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication is required.' });
  }

  if (![Role.ADVISOR, Role.COORDINATOR].includes(req.user.role)) {
    return res.status(403).json({ message: 'Advisor or Coordinator access is required.' });
  }

  if (req.user.role === Role.ADVISOR && !req.user.isInAdvisingSystem) {
    return res.status(403).json({ message: 'Advisor membership in the advising system is required.' });
  }

  return next();
}
