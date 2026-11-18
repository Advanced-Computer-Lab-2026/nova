import mongoose from 'mongoose';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import { calculateAllowance } from './advisingOverviewService.js';

// Only settled extra-hours requests grant usable hours. Coordinator approval alone
// leaves settlementStatus at awaiting_payment_choice.
export async function getActivatedExtraHours(studentId, termId) {
  if (!mongoose.isValidObjectId(studentId) || !mongoose.isValidObjectId(termId)) return 0;
  const settled = await ExtraHoursRequest.find({
    student: studentId,
    term: termId,
    active: true,
    decision: 'approved',
    settlementStatus: { $in: ['paid', 'deferred_to_next_installment'] }
  }).select('requestedHours').lean();
  return settled.reduce((sum, request) => sum + (Number.isFinite(request.requestedHours) ? request.requestedHours : 0), 0);
}

export function calculateScheduleCreditHours({ courses, student, extra = 0 }) {
  return summarizeScheduleCreditHours({ courses, allowance: calculateAllowance(student), extra });
}

export function summarizeScheduleCreditHours({ courses, allowance, extra = 0 }) {
  const selected = courses.reduce((sum, course) => sum + (course?.creditHours ?? 0), 0);
  const allowed = allowance?.allowedHours ?? null;
  const activatedExtra = allowed === null || allowance?.canReceiveIncrease === false ? 0 : Math.max(0, extra);
  const limit = allowed === null ? null : allowed + activatedExtra;
  return {
    selected,
    allowed,
    approvedExtra: activatedExtra,
    limit,
    remaining: limit === null ? null : limit - selected
  };
}
