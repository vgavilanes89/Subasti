// The project's own configuration: security headers, routing and migrations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { migrationFiles } from './support/db.mjs';

const at = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFileSync(at(path), 'utf8');
const config = JSON.parse(read('vercel.json'));
const headersFor = (source) => Object.fromEntries(
  config.headers.find((h) => h.source === source).headers.map((h) => [h.key, h.value]),
);
const site = headersFor('/(.*)');
const policy = Object.fromEntries(site['Content-Security-Policy'].split(';').map((d) => {
  const [name, ...values] = d.trim().split(/\s+/);
  return [name, values];
}));

const files = (dir) => readdirSync(at(dir), { withFileTypes: true }).flatMap((e) =>
  (e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));

test('every response carries the security headers', () => {
  assert.equal(site['X-Content-Type-Options'], 'nosniff');
  assert.equal(site['X-Frame-Options'], 'DENY');
  assert.equal(site['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.match(site['Strict-Transport-Security'], /max-age=\d{7,}/);
  assert.match(site['Permissions-Policy'], /camera=\(\)/);
  // Every API response, except the public listing pages, which set their own short cache.
  assert.equal(headersFor('/api/((?!items/(?:list|fitment-options)$).*)')['Cache-Control'], 'no-store');
});

test('the content policy stays strict', () => {
  assert.deepEqual(policy['default-src'], ["'self'"]);
  assert.deepEqual(policy['object-src'], ["'none'"]);
  assert.deepEqual(policy['frame-ancestors'], ["'none'"]);
  for (const loose of ["'unsafe-inline'", "'unsafe-eval'", '*', 'https:', 'data:']) {
    assert.equal(policy['script-src'].includes(loose), false, `script-src must not allow ${loose}`);
  }
});

test('the content policy allows the services the site uses', () => {
  for (const host of ['https://js.stripe.com', 'https://challenges.cloudflare.com']) {
    assert.ok(policy['script-src'].includes(host), host);
    assert.ok(policy['frame-src'].includes(host), host);
  }
  assert.ok(policy['connect-src'].includes('https://api.stripe.com'));
  assert.ok(policy['img-src'].includes('https:') && policy['img-src'].includes('blob:'), 'listing photos and previews');
  assert.ok(policy['connect-src'].includes('https://vercel.com'), 'video uploads go straight to storage');
  assert.deepEqual(policy['media-src'], ["'self'", 'blob:', 'https://*.public.blob.vercel-storage.com'], 'listing videos, and reading one before upload');
});

test('any outside script the code loads is allowed by the policy', () => {
  const blocked = [];
  for (const file of files('src').filter((f) => f.endsWith('.js'))) {
    for (const [, origin] of read(file).matchAll(/['"](https:\/\/[^/'"]+)\/[^'"]*\.js(?:\?[^'"]*)?['"]/g)) {
      if (!policy['script-src'].includes(origin)) blocked.push(`${file}: ${origin}`);
    }
  }
  assert.deepEqual(blocked, []);
});

test('the page shell loads nothing from other services and has no inline script', () => {
  const html = read('public/index.html');
  assert.equal(/<script[\s>]/.test(html), false);
  assert.equal(/<link[^>]+rel="stylesheet"[^>]+href="https?:/.test(html), false);
});

test('link previewers get the preview page before the app', () => {
  const sources = config.rewrites.map((r) => r.source);
  // The sitemap is a rewrite too; everything else falls through to the app last.
  assert.deepEqual(sources, ['/item/:id', '/seller/:id', '/sitemap.xml', '/(.*)']);
  const bots = new RegExp(`^(?:${config.rewrites[0].has[0].value})$`);
  for (const agent of ['WhatsApp/2.23.20.0 A', 'facebookexternalhit/1.1', 'Mozilla/5.0 (compatible; Twitterbot/1.0)']) {
    assert.match(agent, bots);
  }
  assert.doesNotMatch('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36', bots);
});

test('migrations are numbered in order with no gaps', () => {
  migrationFiles().forEach((file, i) => {
    assert.equal(Number(file.slice(0, 3)), i + 1, file);
  });
});
