import mongoose from 'mongoose';
import User from '../models/User.js';

export async function listUserAccounts(req, res) {
  try {
    const users = await User.find({})
      .select('_id fullName email role isActive')
      .sort({ fullName: 1 });

    return res.status(200).json({ users });
  } catch {
    return res.status(500).json({
      message: 'Unable to load user accounts.'
    });
  }
}

export async function updateAccountStatus(req, res) {
  const { userId } = req.params;
  const { isActive } = req.body || {};

  if (!mongoose.isObjectIdOrHexString(userId)) {
    return res.status(400).json({ message: 'Invalid user ID.' });
  }

  if (typeof isActive !== 'boolean') {
    return res.status(400).json({
      message: 'isActive must be true or false.'
    });
  }

  try {
    const user = await User.findByIdAndUpdate(
      userId,
      { $set: { isActive } },
      { new: true, runValidators: true }
    ).select('_id fullName email role isActive');

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    return res.status(200).json({
      message: isActive
        ? 'User account activated.'
        : 'User account deactivated.',
      user
    });
  } catch {
    return res.status(500).json({
      message: 'Unable to update the account status.'
    });
  }
}
