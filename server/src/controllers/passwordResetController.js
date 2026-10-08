import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Role, { roleValues } from '../data/enums/role.enum.js';
import { sendPasswordResetEmail } from '../services/SendGridService.js';

const OTP_LIFETIME = 10 * 60 * 1000;
const RESEND_DELAY = 60 * 1000;
const MAX_ATTEMPTS = 5;
const REQUEST_MESSAGE = 'If an eligible account exists, a reset code has been sent.';
const INVALID_CODE_MESSAGE = 'Invalid or expired reset code.';

function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return /^[^\s@]+@(student\.)?guc\.edu\.eg$/.test(email) ? email : null;
}

function matchesRoleEmail(user) {
  const isStudent = [Role.NORMAL_STUDENT, Role.ADVISING_STUDENT].includes(user.role);
  return user.email.endsWith(isStudent ? '@student.guc.edu.eg' : '@guc.edu.eg');
}

export async function requestPasswordReset(req, res) {
  const email = normalizeEmail(req.body?.email);
  if (!email) {
    return res.status(400).json({ message: 'Enter a valid GUC email address.' });
  }

  try {
    const user = await User.findOne({ email, isActive: true, role: { $in: roleValues } });
    if (!user || !matchesRoleEmail(user)) {
      return res.status(200).json({ message: REQUEST_MESSAGE });
    }

    const now = new Date();
    const otp = String(randomInt(0, 1000000)).padStart(6, '0');
    const otpHash = await bcrypt.hash(otp, 10);

    // Atomically reserve a new code only after the resend cooldown.
    const updated = await User.findOneAndUpdate(
      {
        _id: user._id,
        isActive: true,
        $or: [
          { 'passwordReset.sentAt': { $exists: false } },
          { 'passwordReset.sentAt': { $lte: new Date(now.getTime() - RESEND_DELAY) } }
        ]
      },
      {
        $set: {
          'passwordReset.otpHash': otpHash,
          'passwordReset.expiresAt': new Date(now.getTime() + OTP_LIFETIME),
          'passwordReset.sentAt': now,
          'passwordReset.attempts': 0
        },
        $unset: { 'passwordReset.verifiedAt': 1 }
      },
      { new: true }
    );
    if (!updated) {
      return res.status(200).json({ message: REQUEST_MESSAGE });
    }

    try {
      await sendPasswordResetEmail({ fullName: updated.fullName, email: updated.email, otp });
    } catch {
      // Remove only the code belonging to this failed delivery.
      await User.updateOne(
        { _id: updated._id, 'passwordReset.otpHash': otpHash },
        { $unset: { passwordReset: 1 } }
      );
      return res.status(503).json({ message: 'Unable to send the reset email. Please try again.' });
    }
    return res.status(200).json({ message: REQUEST_MESSAGE });
  } catch {
    return res.status(500).json({ message: 'Unable to request a password reset.' });
  }
}

export async function confirmPasswordReset(req, res) {
  const email = normalizeEmail(req.body?.email);
  const { otp, newPassword } = req.body || {};
  if (!email || typeof otp !== 'string' || !/^\d{6}$/.test(otp)) {
    return res.status(400).json({ message: 'Enter your GUC email and six-digit code.' });
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72) {
    return res.status(400).json({ message: 'Password must be at least 8 characters and at most 72 bytes.' });
  }

  try {
    // Reserve an attempt atomically, including concurrent requests.
    const user = await User.findOneAndUpdate(
      {
        email,
        isActive: true,
        role: { $in: roleValues },
        'passwordReset.otpHash': { $exists: true },
        'passwordReset.expiresAt': { $gt: new Date() },
        'passwordReset.attempts': { $lt: MAX_ATTEMPTS }
      },
      { $inc: { 'passwordReset.attempts': 1 } },
      { new: true }
    ).select('+passwordReset.otpHash');
    if (!user || !matchesRoleEmail(user) || !(await bcrypt.compare(otp, user.passwordReset.otpHash))) {
      return res.status(400).json({ message: INVALID_CODE_MESSAGE });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    // Update the password and consume the code in one database operation.
    const result = await User.updateOne(
      {
        _id: user._id,
        isActive: true,
        'passwordReset.otpHash': user.passwordReset.otpHash,
        'passwordReset.expiresAt': { $gt: new Date() }
      },
      {
        $set: { passwordHash, 'passwordReset.verifiedAt': new Date() },
        $unset: { 'passwordReset.otpHash': 1, 'passwordReset.expiresAt': 1 }
      }
    );
    if (!result.modifiedCount) {
      return res.status(400).json({ message: INVALID_CODE_MESSAGE });
    }
    return res.status(200).json({ message: 'Password reset successfully. Please sign in.' });
  } catch {
    return res.status(500).json({ message: 'Unable to reset your password.' });
  }
}
