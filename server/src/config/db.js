import dns from 'node:dns';
import mongoose from 'mongoose';
import '../models/index.js';

async function createModelIndexes() {
  const models = Object.values(mongoose.models);
  await Promise.all(models.map((registeredModel) => registeredModel.createIndexes()));
  console.log(` MongoDB indexes ready for ${models.length} models.`);
}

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
    await mongoose.connect(uri, { dbName: process.env.DB_NAME || 'nova' });
    await createModelIndexes();
    console.log(` MongoDB connected successfully to database: ${mongoose.connection.name}`);
  } catch (err) {
    console.error(' MongoDB connection error:', err.message);
    console.warn('  Server will continue to run without database connection.');
  }
};
