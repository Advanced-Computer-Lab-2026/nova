// Removes the evaluation accounts created by "npm run seed:eval" (see data/evalData.js) and
// everything that belongs to them: schedules, academic records, advisor assignments, wallet,
// extra-hours requests and payment records, swap requests, notifications and other requests.
// Only the eval emails listed in evalData.js are touched; nothing else is changed. Seats the eval
// schedules held are given back afterwards. Run from the server folder: npm run seed:eval:remove
import 'dotenv/config';
import mongoose from 'mongoose';
import { applyMongoDnsServers } from '../config/db.js';
import {
  AcademicRecord, AcademicStandingRecord, AdvisorAssignment, ExtraHoursRequest, GraduationPlan, MandatoryCourseRemoval,
  Notification, ScheduleActivity, SchedulingPreference, SlotChangeRequest, StudentSchedule, User, WalletTransaction
} from '../models/index.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import ExtraHoursFinancialRecord from '../models/ExtraHoursFinancialRecord.js';
import WholeScheduleSwapRequest from '../models/WholeScheduleSwapRequest.js';
import { reconcileScheduleCapacity } from '../services/scheduleCapacityService.js';
import { evalEmails } from '../data/evalData.js';

async function remove() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing from server/.env');
  applyMongoDnsServers();
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || process.env.DB_NAME || 'nova' });

  const users = await User.find({ email: { $in: evalEmails } }).select('_id').lean();
  const ids = users.map((user) => user._id);
  if (!ids.length) {
    console.log('No evaluation accounts found. Nothing was removed.');
    return;
  }
  const student = { student: { $in: ids } };
  const removed = {
    'extra-hours payment records': (await ExtraHoursFinancialRecord.deleteMany(student)).deletedCount,
    'extra-hours requests': (await ExtraHoursRequest.deleteMany(student)).deletedCount,
    'swap requests': (await WholeScheduleSwapRequest.deleteMany({ $or: [{ requester: { $in: ids } }, { completedBy: { $in: ids } }] })).deletedCount,
    schedules: (await StudentSchedule.deleteMany(student)).deletedCount,
    'schedule history': (await ScheduleActivity.deleteMany(student)).deletedCount,
    'slot-change requests': (await SlotChangeRequest.deleteMany(student)).deletedCount,
    'course-removal requests': (await MandatoryCourseRemoval.deleteMany(student)).deletedCount,
    'exit-exam requests': (await ExitExamRequest.deleteMany(student)).deletedCount,
    'graduation plans': (await GraduationPlan.deleteMany(student)).deletedCount,
    preferences: (await SchedulingPreference.deleteMany(student)).deletedCount,
    'advisor assignments': (await AdvisorAssignment.deleteMany(student)).deletedCount,
    'wallet transactions': (await WalletTransaction.deleteMany(student)).deletedCount,
    'academic records': (await AcademicRecord.deleteMany(student)).deletedCount,
    'standing records': (await AcademicStandingRecord.deleteMany(student)).deletedCount,
    notifications: (await Notification.deleteMany({ recipient: { $in: ids } })).deletedCount
  };
  const accounts = (await User.deleteMany({ _id: { $in: ids } })).deletedCount;
  const seats = await reconcileScheduleCapacity();
  console.log(`Removed ${accounts} evaluation accounts.`);
  console.table(removed);
  console.log(`Seat counts re-checked for ${seats.checkedSlots} slots.`);
}

remove()
  .catch((error) => {
    console.error('Removing evaluation data failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
