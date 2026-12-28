import { randomBytes } from 'crypto';

// Error monitoring (Sentry). Does nothing until SENTRY_DSN is set.
//
// No SDK on purpose: it keeps the serverless bundles small, and all this needs
// is to send one JSON event to Sentry's ingest address. Two ways in:
//   - every console.error in api/ is reported too (the code already logs each
//     failed payment, payout, email and sweep that way), via watchConsoleErrors;
//   - reportError(err) / withMonitoring(handler) for anything that should not
//     be missed, such as a handler that crashes.
// Nothing personal is sent: emails, long numbers, keys and tokens are masked
// before an event leaves, and request bodies are never attached.

const parseDsn = (dsn) => {
  try {
    const u = new URL(dsn);
    const project = u.pathname.replace(/^\/+/, '');
    if (!u.username || !project) return null;
    return { key: u.username, endpoint: `${u.protocol}//${u.host}/api/${project}/envelope/` };
  } catch {
    return null;
  }
};

export const isMonitoring = () => Boolean(parseDsn(process.env.SENTRY_DSN || ''));

// Masks what must not reach a third party: addresses, phone/ID-like numbers,
// card-like numbers, API keys, signed tokens, passwords in URLs.
export function scrub(text) {
  return String(text ?? '')
    .replace(/[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+/g, '[email]')
    .replace(/\b(sk|pk|rk|whsec|re|onvo)_[A-Za-z0-9_]{8,}/gi, '[key]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*/g, '[token]')
    .replace(/(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [token]')
    .replace(/\b\d[\d\s-]{7,}\d\b/g, '[number]')
    .slice(0, 2000);
}

// What part of the business a failure belongs to, so alert rules can single out
// payments, payouts and email.
export function areaOf(message) {
  const m = String(message);
  if (/payout/i.test(m)) return 'payout';
  if (/stripe|onvo|webhook|refund|payment|checkout|sinpe|intent|release|escrow/i.test(m)) return 'payment';
  if (/email|resend|sms|twilio|notification/i.test(m)) return 'email';
  if (/verifik|c[ée]dula|plate|company lookup/i.test(m)) return 'lookup';
  if (/sign-?up|login|password|auth|session/i.test(m)) return 'auth';
  return 'other';
}

// A failing thing logs again on every request; send each distinct message once
// in a while, and never more than a few dozen events from one server instance.
const DEDUPE_MS = 5 * 60 * 1000;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 30;
const seen = new Map();
let sentTimes = [];

export const resetMonitorState = () => { seen.clear(); sentTimes = []; };

function allow(fingerprint) {
  const now = Date.now();
  if (now - (seen.get(fingerprint) || 0) < DEDUPE_MS) return false;
  sentTimes = sentTimes.filter((t) => now - t < WINDOW_MS);
  if (sentTimes.length >= MAX_PER_WINDOW) return false;
  seen.set(fingerprint, now);
  if (seen.size > 500) seen.delete(seen.keys().next().value);
  sentTimes.push(now);
  return true;
}

// "at fn (file:line:col)" lines into the frames Sentry groups by (oldest first).
function framesOf(stack) {
  return String(stack || '').split('\n').slice(1)
    .map((line) => line.match(/^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/))
    .filter(Boolean)
    .map(([, fn, file, line, col]) => ({
      function: fn || '?',
      filename: scrub(file).replace(/^.*[\\/](api|src)[\\/]/, '$1/'),
      lineno: Number(line),
      colno: Number(col),
    }))
    .reverse();
}

// Hands a promise to the host so it can finish after the response is sent;
// otherwise the function may freeze before the report leaves.
function keepAlive(promise) {
  try {
    const ctx = globalThis[Symbol.for('@vercel/request-context')]?.get?.();
    if (ctx?.waitUntil) ctx.waitUntil(promise);
  } catch {
    // not on Vercel
  }
  return promise;
}

const realConsoleError = console.error.bind(console);

// Sends one error to Sentry. Never throws and never blocks for long.
export function reportError(error, { tags = {}, extra = {}, level = 'error' } = {}) {
  const dsn = parseDsn(process.env.SENTRY_DSN || '');
  if (!dsn) return Promise.resolve(false);
  const message = scrub(error instanceof Error ? error.message : error) || 'Unknown error';
  const type = error instanceof Error ? error.name : 'Error';
  const where = scrub(extra.where || '');
  const fingerprint = `${tags.source || 'server'}|${where}|${message.replace(/\d+/g, 'N')}`;
  if (!allow(fingerprint)) return Promise.resolve(false);

  const event = {
    event_id: randomBytes(16).toString('hex'),
    timestamp: Date.now() / 1000,
    platform: 'node',
    level,
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'production',
    release: process.env.VERCEL_GIT_COMMIT_SHA || undefined,
    tags: { area: areaOf(`${message} ${where}`), source: 'server', ...tags },
    extra: Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, scrub(v)])),
    exception: {
      values: [{
        type,
        value: message,
        stacktrace: error instanceof Error ? { frames: framesOf(error.stack) } : undefined,
      }],
    },
  };
  const envelope = [
    JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString() }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(event),
  ].join('\n');

  const send = fetch(dsn.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${dsn.key}, sentry_client=subasti/1.0`,
    },
    body: envelope,
    signal: AbortSignal.timeout(4000),
  }).then((res) => res.ok).catch((err) => {
    realConsoleError('Error report not sent:', err.message);
    return false;
  });
  return keepAlive(send);
}

// Node prints its own notices about features that are experimental or on the way
// out through console.error. The host and libraries cause them; nothing failed.
const RUNTIME_NOTICE = /^\(node:\d+\) (\[\w+\] )?(Experimental|Deprecation)Warning:/;

// Makes every console.error also a report. The first Error among the arguments
// supplies the stack; otherwise the text of the arguments is the message.
let watching = false;
export function watchConsoleErrors() {
  if (watching || !isMonitoring()) return;
  watching = true;
  const original = console.error;
  console.error = (...args) => {
    original.apply(console, args);
    try {
      if (args[0] === 'Error report not sent:') return;
      if (typeof args[0] === 'string' && RUNTIME_NOTICE.test(args[0])) return;
      const err = args.find((a) => a instanceof Error);
      const text = args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
      reportError(err && args.length === 1 ? err : new Error(text), { extra: { where: 'console.error' } });
    } catch {
      // reporting must never break the request
    }
  };
}

// A handler that throws would otherwise end in the host's bare 500 page with
// nothing recorded. This reports it and answers like the rest of the API does.
export function withMonitoring(handler) {
  return async function monitored(req, res) {
    try {
      return await handler(req, res);
    } catch (err) {
      realConsoleError('Unhandled error:', err);
      await reportError(err, { extra: { where: `${req.method} ${String(req.url || '').split('?')[0]}` } });
      if (!res.headersSent) return res.status(500).json({ error: 'Something went wrong' });
      return undefined;
    }
  };
}

watchConsoleErrors();
