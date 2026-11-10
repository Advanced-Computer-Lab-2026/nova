import Role from '../data/enums/role.enum.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { createNotification } from './notificationService.js';

const REMINDER_DAYS = (process.env.ADVISING_REMINDER_DAYS || '7,3,1').split(',').map(Number).filter(value => Number.isInteger(value) && value > 0);

export async function sendAdvisingDeadlineReminders(now = new Date()) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const schedules = await StudentSchedule.find({ status: { $in: ['draft', 'ready_for_student_review'] } })
    .populate({ path: 'term', select: 'academicYear season advisingDeadline' })
    .populate({ path: 'student', select: 'fullName role student.assignedAdvisor' }).lean();
  const coordinators = await User.find({ role: Role.COORDINATOR, isActive: true }).select('_id').lean();
  let sent = 0;
  for (const schedule of schedules) {
    const deadline = schedule.term?.advisingDeadline;
    const student = schedule.student;
    if (!deadline || !student) continue;
    const deadlineDay = new Date(Date.UTC(new Date(deadline).getUTCFullYear(), new Date(deadline).getUTCMonth(), new Date(deadline).getUTCDate()));
    const daysRemaining = Math.round((deadlineDay - today) / 86_400_000);
    if (!REMINDER_DAYS.includes(daysRemaining)) continue;
    const message = `${student.fullName}'s ${schedule.term.season} ${schedule.term.academicYear} advising schedule remains open with ${daysRemaining} day${daysRemaining === 1 ? '' : 's'} until the advising deadline.`;
    const recipients = new Set();
    if (student.student?.assignedAdvisor) recipients.add(String(student.student.assignedAdvisor));
    coordinators.forEach(item => recipients.add(String(item._id)));
    for (const recipient of recipients) {
      const result = await createNotification({
        recipient, title: 'Advising deadline reminder', message, type: 'advising_deadline_reminder',
        relatedEntity: { model: 'StudentSchedule', id: schedule._id },
        dedupeKey: `advising-deadline:${schedule._id}:${daysRemaining}:${recipient}`
      });
      if (result) sent += 1;
    }
  }
  return sent;
}
