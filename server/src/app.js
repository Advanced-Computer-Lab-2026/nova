import express from 'express';
import removalReviewRoutes from './routes/removalReviewRoutes.js';
import cors from 'cors';

import authRoutes from './routes/authRoutes.js';
import userAccountRoutes from './routes/userAccountRoutes.js';
import healthRoutes from './routes/health.js';
import coordinatorRoutes from './routes/coordinatorRoutes.js';
import courseRoutes from './routes/courseRoutes.js';
import scheduleViewRoutes from './routes/scheduleViewRoutes.js';
import advisingDraftWorkflowRoutes from './routes/advisingDraftWorkflowRoutes.js';
import courseOfferingPublicationRoutes from './routes/courseOfferingPublicationRoutes.js';
import advisingStudentRoutes from './routes/advisingStudentRoutes.js';
import studentDirectoryRoutes from './routes/studentDirectoryRoutes.js';
import academicHistoryRoutes from './routes/academicHistoryRoutes.js';
import advisingOverviewRoutes from './routes/advisingOverviewRoutes.js';
import exitExamRoutes from './routes/exitExamRoutes.js';
import courseOfferingRoutes from './routes/courseOfferingRoutes.js';
import courseOfferingDuplicationRoutes from './routes/courseOfferingDuplicationRoutes.js';
import scheduleRoutes from './routes/scheduleRoutes.js';
import wholeScheduleSwapRoutes from './routes/wholeScheduleSwapRoutes.js';
import advisorRoutes from './routes/advisorRoutes.js';
import schedulingPreferenceRoutes from './routes/schedulingPreferenceRoutes.js';
import academicTermRoutes from './routes/academicTermRoutes.js';
import courseOfferingViewRoutes from './routes/courseOfferingViewRoutes.js';
import selfServiceRoutes from './routes/selfServiceRoutes.js';
import scheduleActivityRoutes from './routes/scheduleActivityRoutes.js';
import { requestContext } from './services/requestContext.js';
import academicStandingRoutes from './routes/academicStandingRoutes.js';
import calendarRoutes from './routes/calendarRoutes.js';
import slotChangeRequestRoutes from './routes/slotChangeRequestRoutes.js';
import eligibleCourseRoutes from './routes/eligibleCourseRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import { getPendingWork } from './controllers/pendingWorkController.js';
import requireAuthenticated from './middleware/requireAuthenticated.js';
import requireCoordinator from './middleware/requireCoordinator.js';
import graduationPlanRoutes from './routes/graduationPlanRoutes.js';
import graduationPlanDecisionRoutes from './routes/graduationPlanDecisionRoutes.js';
import extraHoursRoutes from './routes/extraHoursRoutes.js';
import extraHoursPaymentRoutes from './routes/extraHoursPaymentRoutes.js';
import sandboxGatewayRoutes from './routes/sandboxGatewayRoutes.js';
import peopleRoutes from './routes/peopleRoutes.js';
import messageRoutes from './routes/messageRoutes.js';
import studyGroupRoutes from './routes/studyGroupRoutes.js';
import lostFoundRoutes from './routes/lostFoundRoutes.js';
import gpaPlannerRoutes from './routes/gpaPlannerRoutes.js';
import appointmentRoutes from './routes/appointmentRoutes.js';

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(requestContext);
app.use('/api/mandatory-removal-requests', removalReviewRoutes);

// Routes
app.use('/api', healthRoutes);
// The sandbox gateway's hosted checkout is public, so it is mounted before any router that
// requires a Nova login for every /api path.
app.use('/api/sandbox-gateway', sandboxGatewayRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/admin/users', userAccountRoutes);
// Sprint 3 features.
app.use('/api/people', peopleRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/study-groups', studyGroupRoutes);
app.use('/api/lost-found', lostFoundRoutes);
app.use('/api/gpa-planner', gpaPlannerRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api', scheduleRoutes);
app.use('/api/student/schedule/swap-requests', wholeScheduleSwapRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/academic-standing', academicStandingRoutes);
app.use('/api/schedule-activity', scheduleActivityRoutes);
app.get('/api/coordinator/pending-work', requireAuthenticated, requireCoordinator, getPendingWork);
app.use('/api/coordinator', coordinatorRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/schedules', scheduleViewRoutes);
app.use('/api/schedules', advisingDraftWorkflowRoutes);
app.use('/api/course-offerings', courseOfferingDuplicationRoutes);
app.use('/api/course-offerings', courseOfferingPublicationRoutes);
app.use('/api/course-offerings', courseOfferingRoutes);
app.use('/api/course-offerings', courseOfferingViewRoutes);
app.use('/api/advising-students', advisingStudentRoutes);
app.use('/api/students', studentDirectoryRoutes);
app.use('/api/academic-history', academicHistoryRoutes);
app.use('/api/advising-overview', advisingOverviewRoutes);
app.use('/api/exit-exam-requests', exitExamRoutes);
app.use('/api/advisor', advisorRoutes);
app.use('/api/scheduling-preferences', schedulingPreferenceRoutes);
app.use('/api/academic-terms', academicTermRoutes);
app.use('/api/slot-change-requests', slotChangeRequestRoutes);
app.use('/api', selfServiceRoutes);
app.use('/api/advising-course-eligibility', eligibleCourseRoutes);
app.use('/api/graduation-plans', graduationPlanDecisionRoutes);
app.use('/api/graduation-plans', graduationPlanRoutes);
app.use('/api/extra-hours-requests', extraHoursRoutes);
app.use('/api/extra-hours-finance', extraHoursPaymentRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.statusCode || 500).json({
    status: 'error',
    message: err.statusCode ? err.message : 'Internal Server Error'
  });
});

export default app;
