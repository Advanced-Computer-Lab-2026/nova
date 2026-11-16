// Removes the sample schedule activity entries added by seedActivityTestData.js.
// Only entries with the fixed sample IDs are deleted; real history is never touched.
// Run from the server folder: npm run seed:activity:remove
import 'dotenv/config';
import mongoose from 'mongoose';
import { applyMongoDnsServers } from '../config/db.js';
import ScheduleActivity from '../models/ScheduleActivity.js';
import { activityTestId, sampleActivities } from './activityTestData.js';

async function remove() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing from server/.env');
  applyMongoDnsServers();
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME || 'nova' });
  const ids = sampleActivities.map((_, index) => new mongoose.Types.ObjectId(activityTestId(index + 1)));
  const result = await ScheduleActivity.deleteMany({ _id: { $in: ids } });
  console.log(`Removed ${result.deletedCount} sample schedule activity entries.`);
}

remove()
  .catch((error) => { console.error('Removing schedule activity samples failed:', error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
