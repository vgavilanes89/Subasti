// Stands in for api/_lib/db.js: a real Postgres running inside the test process,
// built from the files in sql/. Each test file gets its own, empty and private.
import { PGlite, types } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';

const SQL_DIR = new URL('../../sql/', import.meta.url);
const asText = (value) => (typeof value === 'string' ? value : JSON.stringify(value));

export const migrationFiles = () => readdirSync(SQL_DIR).filter((f) => f.endsWith('.sql')).sort();

// Split the way scripts/run-migration.js does, so a file it can't run fails here too.
export const statementsIn = (file) => readFileSync(new URL(file, SQL_DIR), 'utf8')
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n')
  .split(';')
  .map((s) => s.trim())
  .filter(Boolean);

const db = new PGlite({
  extensions: { pgcrypto },
  // Behave like the Neon driver: JSON arrives already as text, and exact or
  // very large numbers come back as strings.
  serializers: { [types.JSON]: asText, [types.JSONB]: asText },
  parsers: { [types.NUMERIC]: (v) => v, [types.INT8]: (v) => v },
});

const ready = (async () => {
  for (const file of migrationFiles()) {
    for (const statement of statementsIn(file)) {
      try {
        await db.query(statement);
      } catch (err) {
        throw new Error(`${file}: ${err.message}\n${statement.slice(0, 200)}`);
      }
    }
  }
  await emptyTables();
})();

async function emptyTables() {
  const { rows } = await db.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
  await db.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
}

const param = (v) => (v === undefined ? null : v instanceof Date ? v.toISOString() : v);

const run = async (text, params) => {
  await ready;
  return (await db.query(text, params.map(param))).rows;
};

function sql(strings, ...values) {
  const text = strings.reduce((out, part, i) => `${out}$${i}${part}`);
  return run(text, values);
}
sql.query = (text, params = []) => run(text, params);

export const getSql = () => sql;

export async function resetDatabase() {
  await ready;
  await emptyTables();
}
