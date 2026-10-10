// Removes the test accounts created by seedAdvisorTestData.js and everything that belongs to them
// (schedules, preferences, advisor assignments, notifications, wallet and academic records).
// Only the exact test emails listed in advisorTestData.js are touched; nothing else is changed.
// Run from the server folder: npm run seed:advisor:remove
import 'dotenv/config';
import mongoose from 'mongoose';
import { applyMongoDnsServers } from '../config/db.js';
import AcademicRecord from '../models/AcademicRecord.js';
import AdvisorAssignment from '../models/AdvisorAssignment.js';
import Notification from '../models/Notification.js';
import SchedulingPreference from '../models/SchedulingPreference.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import WalletTransaction from '../models/WalletTransaction.js';
import { testEmails } from './advisorTestData.js';

async function remove() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is missing from server/.env');
  }

  applyMongoDnsServers();
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME || 'nova' });

  const users = await User.find({ email: { $in: testEmails } }).select('_id').lean();
  const ids = users.map(user => user._id);

  if (!ids.length) {
    console.log('No test accounts found. Nothing was removed.');
    return;
  }

  const [schedules, preferences, assignments, notifications, wallet, records] = await Promise.all([
    StudentSchedule.deleteMany({ student: { $in: ids } }),
    SchedulingPreference.deleteMany({ student: { $in: ids } }),
    AdvisorAssignment.deleteMany({ student: { $in: ids } }),
    Notification.deleteMany({ recipient: { $in: ids } }),
    WalletTransaction.deleteMany({ student: { $in: ids } }),
    AcademicRecord.deleteMany({ student: { $in: ids } })
  ]);
  const removedUsers = await User.deleteMany({ _id: { $in: ids } });

  // Real students are never changed, but warn if someone assigned one to a test advisor.
  const stillAssigned = await User.countDocuments({ 'student.assignedAdvisor': { $in: ids } });

  console.log(`Removed ${removedUsers.deletedCount} test accounts.`);
  console.log(`Also removed ${schedules.deletedCount} schedules, ${preferences.deletedCount} preferences, `
    + `${assignments.deletedCount} advisor assignments, ${notifications.deletedCount} notifications, `
    + `${wallet.deletedCount} wallet transactions and ${records.deletedCount} academic records.`);

  if (stillAssigned) {
    console.log(`Note: ${stillAssigned} other student(s) are still assigned to a removed test advisor. They were not changed.`);
  }
}

remove()
  .catch(error => {
    console.error('Removing test data failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
