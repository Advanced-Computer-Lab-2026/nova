import Role from '../data/enums/role.enum.js';
import ScheduleActivity from '../models/ScheduleActivity.js';
import User from '../models/User.js';

export async function listScheduleActivity(req, res, next) {
  try {
    if (![Role.COORDINATOR, Role.ADMINISTRATOR].includes(req.user.role)) return res.status(403).json({ message: 'Coordinator or Administrator access is required.' });
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(250, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 100));
    let studentIds;
    if (req.query.studentId) {
      const student = await User.findOne({ role: Role.ADVISING_STUDENT, 'student.studentId': String(req.query.studentId).trim() }).select('_id');
      if (!student) return res.status(404).json({ message: 'Advising student was not found.' });
      studentIds = [student._id];
    } else {
      studentIds = await User.find({ role: Role.ADVISING_STUDENT }).distinct('_id');
    }
    const filter = { student: { $in: studentIds } };
    const [activities, total] = await Promise.all([
      ScheduleActivity.find(filter).sort({ occurredAt: -1, _id: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
      ScheduleActivity.countDocuments(filter)
    ]);
    return res.json({ activities, page, pageSize, total, hasMore: page * pageSize < total });
  } catch (error) { return next(error); }
}
