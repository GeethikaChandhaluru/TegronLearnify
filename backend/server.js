const { checkEnv, isProduction } = require('./src/config/env'); // loads backend/.env first
const mongoose = require('mongoose');
const logger = require('./src/utils/logger');

// ── Startup configuration check (names only, never values) ──
const { missingCore, missingIntegrations } = checkEnv();
if (missingCore.length) {
  logger.error('Missing required environment variables. Add them to backend/.env', { missing: missingCore });
  process.exit(1);
}
for (const { name, missing } of missingIntegrations) {
  const msg = `${name} is not configured; related features are disabled until these are set`;
  if (isProduction()) logger.error(msg, { missing });
  else logger.warn(msg, { missing });
}

const connectDB = require('./src/config/db');
const app = require('./src/app');

const PORT = process.env.PORT || 5000;
let server;

(async () => {
  await connectDB();
  server = app.listen(PORT, () => logger.info(`Server running on port ${PORT}`));
  server.on('error', (err) => {
    logger.error(err.code === 'EADDRINUSE'
      ? `Port ${PORT} is already in use. Stop the other server or set a different PORT in backend/.env`
      : 'Server failed to start', { error: err.message });
    process.exit(1);
  });
})();

// ── Graceful shutdown ──────────────────────────────────────
const shutdown = (signal) => {
  logger.info(`${signal} received, shutting down`);
  const done = () => mongoose.connection.close(false).finally(() => process.exit(0));
  if (server) server.close(done); else done();
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => logger.error('Unhandled promise rejection', { error: reason }));
