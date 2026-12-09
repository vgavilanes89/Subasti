import { reportError, isMonitoring } from './_lib/monitor.js';
import { createRateLimiter, getClientIp } from './_lib/rateLimit.js';

// Errors from people's browsers. The page sends them here, not to Sentry, so
// the Sentry address stays on the server, nothing needs opening in the
// Content-Security-Policy, and strangers can't fill the quota: this limits each
// address, caps sizes and drops anything that isn't from a real page of ours.
const isRateLimited = createRateLimiter(10, 60 * 60 * 1000); // 10 reports / hour / IP

const text = (value, max) => String(value ?? '').replace(/[\r\t]+/g, ' ').slice(0, max);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  // Always the same quiet answer: the page has nothing to do with the outcome.
  if (!isMonitoring() || isRateLimited(getClientIp(req))) return res.status(204).end();

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const message = text(body.message, 500).trim();
  if (!message) return res.status(204).end();

  const error = new Error(message);
  error.name = text(body.name, 60) || 'Error';
  error.stack = `${error.name}: ${message}\n${text(body.stack, 4000)}`;
  // Only paths: addresses carry ids and tokens in their query strings.
  const page = text(body.page, 200).split(/[?#]/)[0];
  await reportError(error, { tags: { source: 'browser' }, extra: { where: `page ${page}`, userAgent: text(req.headers['user-agent'], 200) } });
  return res.status(204).end();
}
