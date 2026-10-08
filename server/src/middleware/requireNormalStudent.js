import Role from '../data/enums/role.enum.js';

export default function requireNormalStudent(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication is required.' });
  }

  if (req.user.role !== Role.NORMAL_STUDENT) {
    return res.status(403).json({ message: 'Normal student access is required.' });
  }

  return next();
}
