import Role from '../data/enums/role.enum.js';

export default function requireAdministrator(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication is required.' });
  }

  if (req.user.role !== Role.ADMINISTRATOR) {
    return res.status(403).json({ message: 'Administrator access is required.' });
  }

  return next();
}
