import Role from '../data/enums/role.enum.js';

// Allows the request only when the authenticated user has one of the given roles.
// Use after requireAuthenticated, e.g. requireRole(Role.ADVISOR, Role.COORDINATOR).
export default function requireRole(...allowedRoles) {
  // e.g. "Advisor, coordinator, or administrator"
  const roleNames = new Intl.ListFormat('en', { type: 'disjunction' }).format(
    allowedRoles.map((role) => role.replaceAll('_', ' '))
  );
  const accessLabel = roleNames.charAt(0).toUpperCase() + roleNames.slice(1);

  return function checkRole(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication is required.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: `${accessLabel} access is required.` });
    }

    if (req.user.role === Role.ADVISOR && !req.user.isInAdvisingSystem) {
      return res.status(403).json({ message: 'Advisor membership in the advising system is required.' });
    }

    return next();
  };
}
