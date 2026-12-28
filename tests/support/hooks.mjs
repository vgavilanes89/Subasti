// Lets Node run the app's source as it is, and swaps everything that would reach
// outside the test process for a stand-in.
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(fileURLToPath(import.meta.url), '../../..');
const at = (file) => pathToFileURL(path.join(root, file)).href;
const OURS = ['api', 'src'].map((dir) => `${at(dir)}/`);

const STAND_INS = {
  stripe: at('tests/support/stripe.mjs'),
  '@vercel/blob': at('tests/support/blob.mjs'),
  '@vercel/blob/client': at('tests/support/blob-client.mjs'),
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (STAND_INS[specifier]) return { url: STAND_INS[specifier], shortCircuit: true };
    // The only way to the real database is blocked: tests use db.mjs.
    if (specifier === '@neondatabase/serverless') throw new Error('Tests must not load the real database driver');
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      let url = new URL(specifier, context.parentURL).href;
      if (url === at('api/_lib/db.js')) return { url: at('tests/support/db.mjs'), shortCircuit: true };
      // The app's bundler allows imports without ".js"; Node does not.
      if (!path.extname(specifier) && existsSync(fileURLToPath(`${url}.js`))) {
        url = `${url}.js`;
        return { url, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    // api/ and src/ are ES modules in plain .js files.
    if (url.endsWith('.js') && OURS.some((dir) => url.startsWith(dir))) {
      return nextLoad(url, { ...context, format: 'module' });
    }
    return nextLoad(url, context);
  },
});
