// Deployment check: exits with code 1 if any production variable is missing.
// Usage: npm run check:env   (prints variable NAMES only, never values)
const { has, PRODUCTION_REQUIRED } = require('../src/config/env');

const missing = PRODUCTION_REQUIRED.filter((name) => !has(name));
if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}
if (String(process.env.JWT_SECRET).length < 32) {
  console.error('JWT_SECRET should be at least 32 random characters in production.');
  process.exit(1);
}
console.log('All production environment variables are set.');
