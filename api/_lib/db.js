import { neon } from '@neondatabase/serverless';
// Imported here because nearly every endpoint uses the database: it starts
// reporting console.error to Sentry (when SENTRY_DSN is set).
import './monitor.js';

let cached;

export function getSql() {
  if (!cached) {
    const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured');
    }
    cached = neon(connectionString);
  }
  return cached;
}
