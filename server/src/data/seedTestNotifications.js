import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Notification from '../models/Notification.js';

// One synthetic account per role gives evaluators an unread notification to
// view and mark read. Existing notifications and user data are left untouched.
const testAccounts = [
  'admin.nova@guc.edu.eg',
  'coordinator.nova@guc.edu.eg',
  'advisor2.nova@guc.edu.eg',
  'student02.nova@student.guc.edu.eg',
  'student11.nova@student.guc.edu.eg'
];

const title = 'Nova in-app notification test';
const message = 'Sample notification for testing the in-app notification list and Mark as read action.';

async function seedTestNotifications() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing.');
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || 'nova' });

  let created = 0;
  let skipped = 0;
  for (const email of testAccounts) {
    const user = await User.findOne({ email, isActive: true }).select('_id');
    if (!user) {
      console.warn(`Skipped missing or inactive test account: ${email.split('@')[0]}`);
      skipped += 1;
      continue;
    }

    const exists = await Notification.exists({ recipient: user._id, title, message });
    if (exists) {
      skipped += 1;
      continue;
    }

    await Notification.create({ recipient: user._id, title, message, type: 'system' });
    created += 1;
  }

  console.log(`Test notifications created: ${created}; already present or skipped: ${skipped}.`);
}

seedTestNotifications()
  .catch(error => {
    console.error('Test notification seeding failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
