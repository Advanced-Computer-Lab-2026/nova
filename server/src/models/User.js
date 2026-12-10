import mongoose from 'mongoose';
import Role, { roleValues } from '../data/enums/role.enum.js';

const { Schema, model } = mongoose;

const userSchema = new Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      validate: {
        validator(value) {
          const isStudent = [
            Role.NORMAL_STUDENT,
            Role.ADVISING_STUDENT
          ].includes(this.role);

          return isStudent
            ? value.endsWith('@student.guc.edu.eg')
            : value.endsWith('@guc.edu.eg');
        },
        message: 'Email domain does not match the user role.'
      }
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: roleValues, required: true },
    isActive: { type: Boolean, default: true },
    isInAdvisingSystem: { type: Boolean, default: false },
    passwordReset: {
      otpHash: { type: String, select: false },
      expiresAt: Date,
      verifiedAt: Date,
      sentAt: Date,
      attempts: { type: Number, default: 0 }
    },
    // Sprint 3, Feature 2: the public part of a profile (shown to other signed-in users).
    profile: {
      bio: { type: String, trim: true, maxlength: 300, default: '' },
      photo: {
        storedName: String,
        originalName: String,
        mimeType: String,
        size: Number,
        updatedAt: Date
      }
    },
    calendarConnections: {
      google: {
        encryptedTokens: { type: String, select: false },
        connectedAt: Date,
        lastSyncedAt: Date,
        calendarId: { type: String, default: 'primary' }
      }
    },
    student: {
      studentId: { type: String, trim: true },
      major: { type: String, trim: true },
      currentSemester: { type: Number, min: 1 },
      academicStanding: { type: String, trim: true },
      advisingReason: { type: String, trim: true },
      gpa: { type: Number, min: 0 },
      completedHours: { type: Number, min: 0, default: 0 },
      assignedAdvisor: {
        type: Schema.Types.ObjectId,
        ref: 'User'
      },
      standardScheduleTemplate: {
        type: Schema.Types.ObjectId,
        ref: 'ScheduleTemplate'
      },
      scheduleStatus: { type: String, trim: true },
      blockingStep: { type: String, trim: true },
      pendingRequestType: { type: String, trim: true }
    }
  },
  { timestamps: true }
);

userSchema.index(
  { 'student.studentId': 1 },
  { unique: true, sparse: true }
);

userSchema.index({
  role: 1,
  'student.major': 1,
  'student.currentSemester': 1
});

userSchema.index({
  role: 1,
  'student.assignedAdvisor': 1
});

userSchema.pre('validate', function validateStudentProfile() {
  const isStudent = [Role.NORMAL_STUDENT, Role.ADVISING_STUDENT].includes(this.role);
  const hasRequiredStudentData = this.student?.studentId
    && this.student?.major
    && this.student?.currentSemester;

  if (isStudent && !hasRequiredStudentData) {
    this.invalidate('student', 'Student users require a student ID, major, and current semester.');
  }
});

export default model('User', userSchema);
