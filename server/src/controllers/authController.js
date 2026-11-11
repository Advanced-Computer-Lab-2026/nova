import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Role from '../data/enums/role.enum.js';
import RevokedToken from '../models/RevokedToken.js';
import { hashAuthToken } from '../services/tokenRevocation.js';

const studentRoles = [
  Role.NORMAL_STUDENT,
  Role.ADVISING_STUDENT
];

const staffRoles = [
  Role.ADVISOR,
  Role.COORDINATOR,
  Role.ADMINISTRATOR
];

export function emailMatchesRole(email, role) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (studentRoles.includes(role)) return normalizedEmail.endsWith('@student.guc.edu.eg');
  if (staffRoles.includes(role)) return normalizedEmail.endsWith('@guc.edu.eg');
  return false;
}

export async function login(req, res) {
  try {
    const { email, password } = req.body;

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({
        message: 'Email and password are required.'
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const user = await User.findOne({ email: normalizedEmail })
      .select('+passwordHash');

    if (!user) {
      return res.status(401).json({
        message: 'Invalid email or password.'
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        message: 'This account is inactive.'
      });
    }

    // Validate that the email domain matches the user's role.
    if (!emailMatchesRole(normalizedEmail, user.role)) {
      return res.status(401).json({
        message: 'Invalid email or password.'
      });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.passwordHash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: 'Invalid email or password.'
      });
    }

    if (!process.env.JWT_SECRET) {
      console.error('JWT_SECRET is not configured.');
      return res.status(500).json({
        message: 'Authentication configuration is missing.'
      });
    }

    const token = jwt.sign(
      {
        userId: user._id.toString(),
        role: user.role
      },
      process.env.JWT_SECRET,
      {
        expiresIn: '1d'
      }
    );

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        isActive: user.isActive
      }
    });
  } catch (error) {
    console.error('Login error:', error);

    return res.status(500).json({
      message: 'Internal Server Error'
    });
  }
}

export async function logout(req, res, next) {
  try {
    const token = String(req.headers.authorization || '').slice(7);
    const expiresAt = req.authTokenExpiresAt;
    if (token && expiresAt && expiresAt > new Date()) {
      await RevokedToken.updateOne(
        { tokenHash: hashAuthToken(token) },
        { $setOnInsert: { tokenHash: hashAuthToken(token), expiresAt } },
        { upsert: true }
      );
    }
    return res.status(200).json({ message: 'You have been logged out.' });
  } catch (error) {
    return next(error);
  }
}
