import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { setCurrentActor } from '../services/requestContext.js';
import RevokedToken from '../models/RevokedToken.js';
import { hashAuthToken } from '../services/tokenRevocation.js';

export default async function requireAuthenticated(req, res, next) {
  try {
    const authorization = req.headers.authorization;

    if (!authorization || !authorization.startsWith('Bearer ')) {
      return res.status(401).json({
        message: 'Authentication is required.'
      });
    }

    const token = authorization.substring(7);

    if (!process.env.JWT_SECRET) {
      return res.status(500).json({
        message: 'Authentication configuration is missing.'
      });
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    const revoked = await RevokedToken.exists({ tokenHash: hashAuthToken(token) });
    if (revoked) {
      return res.status(401).json({ message: 'This session has been logged out. Please sign in again.' });
    }

    const user = await User.findById(decoded.userId);

    if (!user) {
      return res.status(401).json({
        message: 'Authentication is required.'
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        message: 'This account is inactive.'
      });
    }

    req.user = user;
    req.authTokenExpiresAt = new Date(decoded.exp * 1000);
    setCurrentActor(user);

    next();
  } catch (error) {
    if (
      error.name === 'JsonWebTokenError' ||
      error.name === 'TokenExpiredError'
    ) {
      return res.status(401).json({
        message: 'Invalid or expired authentication token.'
      });
    }

    console.error('Authentication error:', error);

    return res.status(500).json({
      message: 'Internal Server Error'
    });
  }
}
