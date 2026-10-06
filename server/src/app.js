import express from 'express';
import cors from 'cors';
import healthRoutes from './routes/health.js';
import coordinatorRoutes from './routes/coordinatorRoutes.js';
import courseRoutes from './routes/courseRoutes.js';
import advisingStudentRoutes from './routes/advisingStudentRoutes.js';
import scheduleRoutes from './routes/scheduleRoutes.js';

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.use('/api', healthRoutes);
app.use('/api', scheduleRoutes);
app.use('/api/coordinator', coordinatorRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/advising-students', advisingStudentRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    status: 'error',
    message: 'Internal Server Error'
  });
});

export default app;
