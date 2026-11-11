import mongoose from 'mongoose';
import '../models/index.js';
import { applyMongoDnsServers } from '../config/db.js';
import { reconcileScheduleCapacity } from '../services/scheduleCapacityService.js';

const apply = process.argv.includes('--apply');

try {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
  applyMongoDnsServers();
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME || 'nova' });
  const result = await reconcileScheduleCapacity({ dryRun: !apply });
  console.log(JSON.stringify(result, null, 2));
  if (!apply) console.log('Dry run only. Pass --apply to transactionally reconcile counts and reservation markers.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState) await mongoose.disconnect();
}
