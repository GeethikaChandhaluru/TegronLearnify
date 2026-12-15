const mongoose = require('mongoose');
const logger = require('../utils/logger');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      // Connection pool — allow up to 20 simultaneous DB operations
      // (default is 5, which bottlenecks under 1000 concurrent users)
      maxPoolSize: 20,
      minPoolSize: 5,

      // Drop a connection after it has been idle for 30 s
      maxIdleTimeMS: 30_000,

      // Give up connecting after 10 s
      serverSelectionTimeoutMS: 10_000,
      connectTimeoutMS: 10_000,

      // Send a keepalive ping every 10 s to prevent cloud firewalls
      // from silently closing idle TCP connections
      socketTimeoutMS: 45_000,
    });

    logger.info('MongoDB connected', { host: conn.connection.host, database: conn.connection.name });
  } catch (error) {
    logger.error('MongoDB connection failed. Check MONGO_URI and Atlas network access.', { error: error.message });
    process.exit(1);
  }
};

module.exports = connectDB;
