import dns from 'node:dns';
import mongoose from 'mongoose';

// Some networks (often on Windows) fail the SRV lookup used by mongodb+srv:// links
// with "querySrv EBADRESP". Setting MONGO_DNS_SERVERS=8.8.8.8,1.1.1.1 in .env works around it.
export function applyMongoDnsServers() {
  const servers = process.env.MONGO_DNS_SERVERS?.split(',').map(server => server.trim()).filter(Boolean);
  if (servers?.length) {
    dns.setServers(servers);
  }
}

export const connectDB = async () => {
  try {
    const uri = process.env.MONGO_URI;
    if (!uri || uri.includes('<username>')) {
      console.warn('  MongoDB URI not configured. Server will start without database connection.');
      return;
    }
    applyMongoDnsServers();
    await mongoose.connect(uri);
    console.log(' MongoDB connected successfully');
  } catch (err) {
    console.error(' MongoDB connection error:', err.message);
    console.warn('  Server will continue to run without database connection.');
  }
};