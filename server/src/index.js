import 'dotenv/config';
import app from './app.js';
import { connectDB } from './config/db.js';

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    // Try to connect to DB, but don't let it block the server start
    await connectDB();

    app.listen(PORT, () => {
      console.log(` Server running on port ${PORT}`);
      console.log(` Health check available at http://localhost:${PORT}/api/health`);
    });
  } catch (error) {
    console.error('Critical failure during server startup:', error);
    process.exit(1);
  }
}

startServer();