import Role from '../data/enums/role.enum.js';

export default function requireAdvisor(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication is required.' });
  }

  if (req.user.role !== Role.ADVISOR) {
    return res.status(403).json({ message: 'Advisor access is required.' });
  }

  if (!req.user.isInAdvisingSystem) {
    return res.status(403).json({ message: 'Advisor membership in the advising system is required.' });
  }

  return next();
}
