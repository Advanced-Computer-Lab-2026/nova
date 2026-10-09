import mongoose from 'mongoose';
import User from '../models/User.js';

// Keep this list aligned with the accounts declared in data/seed.js. The
// database can contain unrelated test accounts, but account administration
// should expose only the seeded application users.
const SEEDED_ACCOUNT_EMAILS = [
  'coordinator.nova@guc.edu.eg',
  'admin.nova@guc.edu.eg',
  'meriam.khalifa@guc.edu.eg',
  'advisor2.nova@guc.edu.eg',
  'advisor3.nova@guc.edu.eg',
  'advisor4.nova@guc.edu.eg',
  'advisor5.nova@guc.edu.eg',
  'ziad.amer@student.guc.edu.eg',
  'student02.nova@student.guc.edu.eg',
  'student03.nova@student.guc.edu.eg',
  'student04.nova@student.guc.edu.eg',
  'student05.nova@student.guc.edu.eg',
  'student06.nova@student.guc.edu.eg',
  'student07.nova@student.guc.edu.eg',
  'student08.nova@student.guc.edu.eg',
  'student09.nova@student.guc.edu.eg',
  'student10.nova@student.guc.edu.eg',
  'mohamad.ibrahim@student.guc.edu.eg',
  'student11.nova@student.guc.edu.eg',
  'student12.nova@student.guc.edu.eg',
  'student13.nova@student.guc.edu.eg',
  'student14.nova@student.guc.edu.eg',
  'student15.nova@student.guc.edu.eg'
];

export async function listUserAccounts(req, res) {
  try {
    const users = await User.find({
      email: { $in: SEEDED_ACCOUNT_EMAILS }
    })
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
