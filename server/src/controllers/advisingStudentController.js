import User from '../models/User.js';

function getAuthenticatedUserId(user) {
  return user?._id || user?.id;
}

export async function getAssignedAdvisor(req, res, next) {
  try {
    const student = await User.findById(getAuthenticatedUserId(req.user))
      .populate({
        path: 'student.assignedAdvisor',
        select: 'fullName email role isActive isInAdvisingSystem'
      });

    if (!student) {
      return res.status(404).json({ message: 'Student account was not found.' });
    }

    const advisor = student.student?.assignedAdvisor;

    if (!advisor) {
      return res.status(404).json({ message: 'No advisor is currently assigned to this student.' });
    }

    return res.status(200).json({
      advisor: {
        id: advisor.id,
        fullName: advisor.fullName,
        email: advisor.email
      }
    });
  } catch (error) {
    return next(error);
  }
}
