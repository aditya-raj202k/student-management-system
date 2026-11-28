import { createApp } from './app.js';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { validateWithCpp } from './services/cppBridge.js';

async function start() {
  // Fail fast with a clear message if the C++ bridge is unavailable. The API
  // never silently substitutes JavaScript validation for the original logic.
  const cpp = validateWithCpp({});
  if (cpp.cppVersion === 'unknown') throw new Error('C++ bridge version check failed.');

  await getDb();
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`Student Management System running at ${config.appUrl}`);
    console.log(`Database mode: ${config.dbMode} | C++ validator: v${cpp.cppVersion}`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((error) => {
  console.error('Failed to start:', error.message);
  process.exit(1);
});
