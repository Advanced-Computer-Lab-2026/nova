import Role from '../data/enums/role.enum.js';

export default function requireAdvisingStudent(req, res, next) {
  if (req.user?.role !== Role.ADVISING_STUDENT) {
    return res.status(403).json({
      message: 'Advising Student access is required.'
    });
  }

  return next();
}
