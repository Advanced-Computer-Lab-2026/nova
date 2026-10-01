import mongoose from 'mongoose';

export const connectDB = async () => {
  try {
    const uri = process.env.MONGO_URI;
    if (!uri || uri.includes('<username>')) {
      console.warn('  MongoDB URI not configured. Server will start without database connection.');
      return;
    }
    await mongoose.connect(uri);
    console.log(' MongoDB connected successfully');
  } catch (err) {
    console.error(' MongoDB connection error:', err.message);
    console.warn('  Server will continue to run without database connection.');
  }
};