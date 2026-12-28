// Error monitoring: what is sent to Sentry, what is kept out, and that it never
// gets in the way when it is off or failing.
import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { call } from '../support/app.mjs';
import { reportError, scrub, areaOf, withMonitoring, watchConsoleErrors, resetMonitorState } from '../../api/_lib/monitor.js';

const DSN = 'https://abc123key@o111.ingest.us.sentry.io/4567';
const realFetch = globalThis.fetch;
let posts;
const events = () => posts.map((p) => JSON.parse(p.body.split('\n')[2]));

beforeEach(() => {
  posts = [];
  resetMonitorState();
  process.env.SENTRY_DSN = DSN;
  globalThis.fetch = async (url, init) => { posts.push({ url, ...init }); return { ok: true }; };
});
afterEach(() => {
  delete process.env.SENTRY_DSN;
  globalThis.fetch = realFetch;
});

test('nothing is sent while no Sentry address is set', async () => {
  delete process.env.SENTRY_DSN;
  assert.equal(await reportError(new Error('boom')), false);
  assert.equal(posts.length, 0);
});

test('an error goes to the project in the address, with its key, stack and a business area', async () => {
  await reportError(new Error('ONVO payout batch failed: timeout'));
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, 'https://o111.ingest.us.sentry.io/api/4567/envelope/');
  assert.match(posts[0].headers['X-Sentry-Auth'], /sentry_key=abc123key/);
  const [event] = events();
  assert.equal(event.exception.values[0].value, 'ONVO payout batch failed: timeout');
  assert.equal(event.tags.area, 'payout');
  assert.ok(event.exception.values[0].stacktrace.frames.length > 0);
});

test('personal data and secrets are masked before anything leaves', async () => {
  await reportError(new Error('Resend error 422: {"to":"maria.perez@example.com"} key sk_live_abcdef123456 phone 8888 7777 cedula 109990001 Bearer abcdefghijklmnop'));
  const sent = JSON.stringify(events()[0]);
  for (const secret of ['maria.perez', 'example.com', 'sk_live_abcdef', '8888 7777', '109990001', 'abcdefghijklmnop']) {
    assert.equal(sent.includes(secret), false, secret);
  }
  assert.match(scrub('write to a@b.cr now'), /\[email\]/);
});

test('areas: payments, payouts, email', () => {
  assert.equal(areaOf('Stripe webhook signature verification failed'), 'payment');
  assert.equal(areaOf('Refund for cancelled order failed'), 'payment');
  assert.equal(areaOf('Payout notification failed'), 'payout');
  assert.equal(areaOf('Confirmation email failed'), 'email');
  assert.equal(areaOf('Something else'), 'other');
});

test('the same failure repeating is reported once, and a flood is capped', async () => {
  for (let i = 0; i < 5; i += 1) await reportError(new Error(`Refund failed for pi_${1000 + i}`));
  assert.equal(posts.length, 1, 'ids in the text do not make it a new problem');
  for (let i = 0; i < 60; i += 1) await reportError(new Error(`distinct problem ${'x'.repeat(i + 1)}`));
  assert.ok(posts.length <= 30, `${posts.length} sent`);
});

test('a failing Sentry never breaks the caller', async () => {
  globalThis.fetch = async () => { throw new Error('network down'); };
  assert.equal(await reportError(new Error('anything')), false);
});

test('console.error becomes a report', async () => {
  watchConsoleErrors();
  const quiet = console.error;
  try {
    console.error('Sending ONVO payouts failed:', 'bad gateway');
    await new Promise((r) => setTimeout(r, 20));
  } finally {
    console.error = quiet;
  }
  assert.equal(events()[0].exception.values[0].value, 'Sending ONVO payouts failed: bad gateway');
});

test("Node's own notices are not reported as errors, other warnings still are", async () => {
  watchConsoleErrors();
  console.error('(node:8) ExperimentalWarning: vm.USE_MAIN_CONTEXT_DEFAULT_LOADER is an experimental feature and might change at any time\n(Use `node --trace-warnings ...` to show where the warning was created)');
  console.error('(node:12) [DEP0169] DeprecationWarning: `url.parse()` behavior is not standardized');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(posts.length, 0);
  console.error('(node:8) MaxListenersExceededWarning: Possible EventEmitter memory leak detected');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(posts.length, 1, 'a warning that can mean a bug');
});

test('a handler that crashes is reported and answered with a JSON 500', async () => {
  const sent = [];
  const res = {
    headersSent: false,
    status(code) { sent.push(code); return this; },
    json(body) { sent.push(body); return this; },
  };
  await withMonitoring(async () => { throw new Error('Cannot read properties of undefined'); })({ method: 'POST', url: '/api/payments/webhook?sig=secret' }, res);
  assert.deepEqual(sent, [500, { error: 'Something went wrong' }]);
  const [event] = events();
  assert.equal(event.extra.where, 'POST /api/payments/webhook', 'no query string');
});

test('errors from the browser are forwarded, trimmed to the page path, and limited', async () => {
  const report = (over = {}) => call('monitor', {
    headers: { 'x-forwarded-for': '10.7.7.7', 'user-agent': 'TestBrowser' },
    body: { name: 'TypeError', message: 'x is not a function', stack: 'at a (b.js:1:1)', page: '/item/abc?token=secret#h', ...over },
  });
  assert.equal((await report()).status, 204);
  const [event] = events();
  assert.equal(event.tags.source, 'browser');
  assert.equal(event.extra.where, 'page /item/abc');
  assert.equal((await report({ message: '' })).status, 204);
  assert.equal(posts.length, 1, 'empty reports are dropped');
  for (let i = 0; i < 12; i += 1) await report({ message: `different ${'y'.repeat(i + 1)}` });
  assert.ok(posts.length <= 10, `${posts.length} from one address in an hour`);
  assert.equal((await call('monitor', { method: 'GET' })).status, 405);
});

test('with no Sentry address the browser endpoint accepts and discards', async () => {
  delete process.env.SENTRY_DSN;
  const res = await call('monitor', { headers: { 'x-forwarded-for': '10.7.7.8' }, body: { message: 'oops' } });
  assert.equal(res.status, 204);
  assert.equal(posts.length, 0);
});
