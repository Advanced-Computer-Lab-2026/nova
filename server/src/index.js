import 'dotenv/config';
import app from './app.js';
import { connectDB } from './config/db.js';
import mongoose from 'mongoose';
import { sendAdvisingDeadlineReminders } from './services/advisingDeadlineReminders.js';
import { sendAppointmentReminders } from './controllers/appointmentController.js';

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    // Try to connect to DB, but don't let it block the server start
    await connectDB();

    app.listen(PORT, () => {
      console.log(` Server running on port ${PORT}`);
      console.log(` Health check available at http://localhost:${PORT}/api/health`);
    });

    let reminderRunActive = false;
    const runReminders = async () => {
      if (reminderRunActive || mongoose.connection.readyState !== 1) return;
      reminderRunActive = true;
      try { await sendAdvisingDeadlineReminders(); }
      catch (error) { console.error('Advising deadline reminder job failed:', error.message); }
      try { await sendAppointmentReminders(); }
      catch (error) { console.error('Advising meeting reminder job failed:', error.message); }
      finally { reminderRunActive = false; }
    };
    setTimeout(runReminders, 60_000).unref();
    setInterval(runReminders, 30 * 60_000).unref();
  } catch (error) {
    console.error('Critical failure during server startup:', error);
    process.exit(1);
  }
}

startServer();