// Loaded before every test file (see the "test" script in package.json).
import './hooks.mjs';

// Nothing from the developer's machine may leak into a test run.
const UNSET = [
  'DATABASE_URL', 'POSTGRES_URL', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'RESEND_API_KEY',
  'RESEND_FROM_EMAIL', 'SUPPORT_EMAIL', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER',
  'VERIFIK_API_KEY', 'TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY', 'REQUIRE_EMAIL_CONFIRMATION',
  'CRON_SECRET', 'SENTRY_DSN', 'APP_URL', 'VERCEL_ENV', 'BLOB_READ_WRITE_TOKEN',
];
for (const name of UNSET) delete process.env[name];
process.env.SESSION_SECRET = 'test-only-secret';
process.env.STRIPE_SECRET_KEY = 'sk_test_stand_in';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_stand_in';

globalThis.fetch = async (url) => {
  throw new Error(`Tests must not use the network (tried ${url})`);
};

// The app logs freely (skipped emails, expected failures); keep the report readable.
if (!process.env.TEST_VERBOSE) {
  console.log = () => {};
  console.error = () => {};
}
