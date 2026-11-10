import blacklistedTokens from '../data/blacklistedTokens.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Role from '../data/enums/role.enum.js';
import { randomInt } from 'node:crypto';
import { sendPasswordResetEmail } from '../services/SendGridService.js';
import StudentSchedule from '../models/StudentSchedule.js';

const RESET_OTP_TTL_MS = 10 * 60 * 1000;
const genericResetResponse = {
  message: 'If an active account exists for that email, a one-time password has been sent.'
};

export function emailMatchesRole(email, role) {
  if (studentRoles.includes(role)) return email.endsWith('@student.guc.edu.eg');
  if (staffRoles.includes(role)) return email.endsWith('@guc.edu.eg');
  return false;
}

const studentRoles = [
  Role.NORMAL_STUDENT,
  Role.ADVISING_STUDENT
];

const staffRoles = [
  Role.ADVISOR,
  Role.COORDINATOR,
  Role.ADMINISTRATOR
];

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

export async function getMyProfile(req, res) {
  try {
    const user = await User.findById(req.user._id).populate({
      path: 'student.assignedAdvisor',
      select: 'fullName email'
    });
    if (!user) return res.status(404).json({ message: 'User account was not found.' });

    const profile = {
      fullName: user.fullName,
      email: user.email,
      role: user.role
    };
    if (studentRoles.includes(user.role)) {
      const schedule = await StudentSchedule.findOne({ student: user._id })
        .sort({ updatedAt: -1 }).select('status').lean();
      profile.studentId = user.student?.studentId;
      profile.studentType = user.role === Role.ADVISING_STUDENT ? 'Advising Student' : 'Normal Student';
      profile.major = user.student?.major;
      profile.currentSemester = user.student?.currentSemester;
      profile.academicStanding = user.student?.academicStanding;
      profile.assignedAdvisor = user.student?.assignedAdvisor
        ? { fullName: user.student.assignedAdvisor.fullName, email: user.student.assignedAdvisor.email }
        : null;
      profile.scheduleStatus = schedule
        ? ({ draft: 'Draft', ready_for_student_review: 'Ready for Student Review', processed: 'Processed' }[schedule.status] || schedule.status)
        : user.student?.scheduleStatus || (user.student?.standardScheduleTemplate ? 'Schedule Assigned' : 'Not Started');
    }
    return res.status(200).json({ profile });
  } catch (error) {
    console.error('Profile error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
}

export async function requestPasswordReset(req, res) {
  const normalizedEmail = typeof req.body.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';

  if (!normalizedEmail) {
    return res.status(400).json({ message: 'Email is required.' });
  }

  try {
    const user = await User.findOne({ email: normalizedEmail });
    if (!user || !user.isActive || !emailMatchesRole(normalizedEmail, user.role)) {
      return res.status(200).json(genericResetResponse);
    }

    const otp = String(randomInt(0, 1_000_000)).padStart(6, '0');
    user.passwordReset = {
      otpHash: await bcrypt.hash(otp, 10),
      expiresAt: new Date(Date.now() + RESET_OTP_TTL_MS),
      attempts: 0,
      verifiedAt: null
    };
    await user.save();

    try {
      await sendPasswordResetEmail({ fullName: user.fullName, email: user.email, otp });
    } catch (error) {
      user.passwordReset = undefined;
      await user.save();
      console.error('Password reset email error:', error);
      return res.status(503).json({ message: 'Password reset email could not be sent. Please try again later.' });
    }

    return res.status(200).json(genericResetResponse);
  } catch (error) {
    console.error('Password reset request error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
}

export async function resetPassword(req, res) {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const otp = typeof req.body.otp === 'string' ? req.body.otp.trim() : '';
  const newPassword = req.body.newPassword;

  if (!email || !/^\d{6}$/.test(otp) || typeof newPassword !== 'string') {
    return res.status(400).json({ message: 'Email, six-digit one-time password, and new password are required.' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ message: 'New password must be at least 8 characters.' });
  }

  try {
    const user = await User.findOne({ email }).select('+passwordReset.otpHash');
    const reset = user?.passwordReset;
    if (!user || !user.isActive || !emailMatchesRole(email, user.role) ||
      !reset?.otpHash || !reset.expiresAt || reset.expiresAt.getTime() <= Date.now() ||
      (reset.attempts || 0) >= 5) {
      return res.status(400).json({ message: 'The one-time password is invalid or expired. Request a new one.' });
    }

    if (!(await bcrypt.compare(otp, reset.otpHash))) {
      reset.attempts = (reset.attempts || 0) + 1;
      await user.save();
      return res.status(400).json({ message: 'The one-time password is invalid or expired. Request a new one.' });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.passwordReset = undefined;
    await user.save();
    return res.status(200).json({ message: 'Password reset successful. You can now log in with your new password.' });
  } catch (error) {
    console.error('Password reset error:', error);
    return res.status(500).json({ message: 'Internal Server Error' });
  }
}
export async function logout(req, res) {
  try {
    const authorization = req.headers.authorization;

    if (!authorization || !authorization.startsWith('Bearer ')) {
      return res.status(401).json({
        message: 'Authentication is required.'
      });
    }

    const token = authorization.substring(7);

    blacklistedTokens.add(token);

    return res.status(200).json({
      message: 'Logout successful.'
    });
  } catch (error) {
    console.error('Logout error:', error);

    return res.status(500).json({
      message: 'Internal Server Error'
    });
  }
}
