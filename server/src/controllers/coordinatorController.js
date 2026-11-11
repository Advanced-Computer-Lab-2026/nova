import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import AdvisorAssignment from '../models/AdvisorAssignment.js';
import User from '../models/User.js';
import { sendAdvisorAddedEmail, sendAdvisorRemovedEmail } from '../services/SendGridService.js';
import { notifyAssignedAdvisor } from '../services/notificationService.js';

function getAdvisorEmail(body) {
  return typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
}

function getStudentId(body) {
  return typeof body?.studentId === 'string' ? body.studentId.trim() : '';
}

class RequestError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function updateMembershipAndNotify(advisor, isInAdvisingSystem, sendEmail) {
  const previousMembership = advisor.isInAdvisingSystem;
  advisor.isInAdvisingSystem = isInAdvisingSystem;
  await advisor.save();

  try {
    await sendEmail({ fullName: advisor.fullName, email: advisor.email });
  } catch (error) {
    advisor.isInAdvisingSystem = previousMembership;
    await advisor.save();
    throw error;
  }
}

export async function lookupAdvisor(req, res, next) {
  try {
    const email = getAdvisorEmail(req.query);
    if (!/^[^\s@]+@guc\.edu\.eg$/.test(email)) {
      return res.status(400).json({ message: 'A valid advisor GUC email is required.' });
    }

    const advisor = await User.findOne({ email, role: Role.ADVISOR })
      .select('fullName email');
    if (!advisor) {
      return res.status(404).json({ message: 'No advisor account was found for this email.' });
    }

    return res.status(200).json({
      advisor: { id: advisor.id, fullName: advisor.fullName, email: advisor.email }
    });
  } catch (error) {
    return next(error);
  }
}

export async function addAdvisor(req, res, next) {
  try {
    const email = getAdvisorEmail(req.body);

    if (!email) {
      return res.status(400).json({ message: 'An advisor GUC email is required.' });
    }

    const advisor = await User.findOne({ email, role: Role.ADVISOR });

    if (!advisor) {
      return res.status(404).json({ message: 'No advisor account was found for this email.' });
    }

    if (!advisor.isActive) {
      return res.status(400).json({ message: 'Inactive advisor accounts cannot be added.' });
    }

    if (advisor.isInAdvisingSystem) {
      return res.status(409).json({ message: 'This advisor is already in the advising system.' });
    }

    await updateMembershipAndNotify(advisor, true, sendAdvisorAddedEmail);

    return res.status(200).json({
      message: 'Advisor added to the advising system.',
      advisor: { id: advisor.id, fullName: advisor.fullName, email: advisor.email }
    });
  } catch (error) {
    return next(error);
  }
}

export async function removeAdvisor(req, res, next) {
  const session = await mongoose.startSession();

  try {
    const email = getAdvisorEmail(req.body);

    if (!email) {
      return res.status(400).json({ message: 'An advisor GUC email is required.' });
    }

    let removalResult;

    await session.withTransaction(async () => {
      const advisor = await User.findOne({ email, role: Role.ADVISOR }).session(session);

      if (!advisor) {
        throw new RequestError(404, 'No advisor account was found for this email.');
      }

      if (!advisor.isInAdvisingSystem) {
        throw new RequestError(409, 'This advisor is not in the advising system.');
      }

      const now = new Date();
      const students = await User.updateMany(
        {
          role: Role.ADVISING_STUDENT,
          'student.assignedAdvisor': advisor._id
        },
        { $set: { 'student.assignedAdvisor': null } },
        { session }
      );

      await AdvisorAssignment.updateMany(
        { advisor: advisor._id, unassignedAt: null },
        { $set: { unassignedAt: now } },
        { session }
      );

      advisor.isInAdvisingSystem = false;
      await advisor.save({ session });

      removalResult = {
        advisor: { id: advisor.id, fullName: advisor.fullName, email: advisor.email },
        unassignedStudentCount: students.modifiedCount
      };
    });

    await sendAdvisorRemovedEmail({
      fullName: removalResult.advisor.fullName,
      email: removalResult.advisor.email
    });

    return res.status(200).json({
      message: `Advisor removed from the advising system. ${removalResult.unassignedStudentCount} advising student(s) were unassigned.`,
      ...removalResult
    });
  } catch (error) {
    if (error instanceof RequestError) {
      return res.status(error.statusCode).json({ message: error.message });
    }

    return next(error);
  } finally {
    await session.endSession();
  }
}

export async function assignAdvisorToStudent(req, res, next) {
  const studentId = getStudentId(req.body);
  const advisorEmail = getAdvisorEmail(req.body);

  if (!studentId || !advisorEmail) {
    return res.status(400).json({
      message: 'An advising student ID and advisor GUC email are required.'
    });
  }

  const session = await mongoose.startSession();

  try {
    let assignmentResult;

    await session.withTransaction(async () => {
      const student = await User.findOne({
        role: Role.ADVISING_STUDENT,
        'student.studentId': studentId
      }).session(session);

      if (!student) {
        throw new RequestError(404, 'No advising student was found for this student ID.');
      }

      const advisor = await User.findOne({
        email: advisorEmail,
        role: Role.ADVISOR,
        isActive: true,
        isInAdvisingSystem: true
      }).session(session);

      if (!advisor) {
        throw new RequestError(
          404,
          'No active advisor in the advising system was found for this email.'
        );
      }

      if (student.student.assignedAdvisor?.equals(advisor._id)) {
        throw new RequestError(409, 'This advisor is already assigned to the student.');
      }

      const assignedBy = req.user._id || req.user.id;
      const reassigned = Boolean(student.student.assignedAdvisor);
      const now = new Date();

      await AdvisorAssignment.updateMany(
        { student: student._id, unassignedAt: null },
        { $set: { unassignedAt: now } },
        { session }
      );

      await AdvisorAssignment.create(
        [{
          student: student._id,
          advisor: advisor._id,
          assignedBy,
          assignedAt: now
        }],
        { session }
      );

      student.student.assignedAdvisor = advisor._id;
      await student.save({ session });

      assignmentResult = {
        reassigned,
        student: {
          id: student.id,
          studentId: student.student.studentId,
          fullName: student.fullName
        },
        advisor: {
          id: advisor.id,
          fullName: advisor.fullName,
          email: advisor.email
        }
      };
    });

    try { await notifyAssignedAdvisor({ studentId: assignmentResult.student.id, event: 'advisor_assigned' }); }
    catch (notificationError) { console.error('Advisor assignment notification failed:', notificationError.message); }

    return res.status(200).json({
      message: assignmentResult.reassigned
        ? 'Advisor reassigned successfully. Previous assignment history was preserved.'
        : 'Advisor assigned successfully.',
      ...assignmentResult
    });
  } catch (error) {
    if (error instanceof RequestError) {
      return res.status(error.statusCode).json({ message: error.message });
    }

    return next(error);
  } finally {
    await session.endSession();
  }
}
