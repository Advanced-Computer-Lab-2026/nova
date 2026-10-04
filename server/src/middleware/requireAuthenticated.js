export default function requireAuthenticated(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication is required.' });
  }

  if (req.user.isActive === false) {
    return res.status(403).json({ message: 'This account is inactive.' });
  }

  return next();
}
