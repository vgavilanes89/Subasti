// The colones-per-dollar rate used to charge dollar-priced listings: the average
// of the last 3 days of the official reference rate (midpoint of buy and sell).
// Hacienda republishes the BCCR's rate as a free public API; it only gives
// today's figure, so each day's is kept in exchange_rates as it arrives.
const SOURCE = 'https://api.hacienda.go.cr/indicadores/tc/dolar';
const WINDOW_DAYS = 3;
// With no recent days, the latest is still used for this long, then conversion stops.
const STALE_DAYS = 7;
const RETRY_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
let lastAttempt = 0;

const round2 = (n) => Math.round(n * 100) / 100;
// Costa Rica is UTC-6 all year.
const costaRicaDay = (now) => new Date(now - 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
const shiftDay = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

async function fetchOfficialRate() {
  const res = await fetch(SOURCE, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Exchange rate source answered ${res.status}`);
  const body = await res.json();
  const buy = Number(body?.compra?.valor);
  const sell = Number(body?.venta?.valor);
  const day = String(body?.venta?.fecha || '').slice(0, 10);
  if (!(buy > 0) || !(sell > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Exchange rate source sent something unexpected');
  return { day, buy, sell };
}

// Stores today's figure. Safe to run any number of times.
export async function refreshExchangeRate(sql) {
  const { day, buy, sell } = await fetchOfficialRate();
  await sql`
    INSERT INTO exchange_rates (day, buy, sell) VALUES (${day}, ${buy}, ${sell})
    ON CONFLICT (day) DO UPDATE SET buy = EXCLUDED.buy, sell = EXCLUDED.sell, fetched_at = now()
  `;
  return { day, buy, sell };
}

// { rate, days, asOf, stale } or { rate: null } when there is nothing recent
// enough to trust. Fetches a fresh figure first when the newest is not today's.
export async function getUsdRate(sql, now = Date.now()) {
  const load = () => sql`SELECT day::text AS day, buy, sell FROM exchange_rates ORDER BY day DESC LIMIT 10`;
  let rows = await load();
  const today = costaRicaDay(now);

  if ((!rows[0] || rows[0].day < today) && now - lastAttempt > RETRY_MS) {
    lastAttempt = now;
    try {
      await refreshExchangeRate(sql);
      rows = await load();
    } catch (err) {
      // The source is slow or down now and then. With yesterday's figure on hand
      // nothing is affected, so it is only reported (console.error) once older.
      const behind = !rows[0] || rows[0].day < shiftDay(today, -1);
      (behind ? console.error : console.warn)('Could not refresh the exchange rate:', err.message);
    }
  }
  if (!rows[0]) return { rate: null };

  // Tomorrow's figure may already be published, and counts.
  const recent = rows.filter((r) => r.day >= shiftDay(today, -(WINDOW_DAYS - 1)) && r.day <= shiftDay(today, 1)).slice(0, WINDOW_DAYS);
  const stale = recent.length === 0;
  if (stale && rows[0].day < shiftDay(today, -STALE_DAYS)) return { rate: null };

  const used = stale ? [rows[0]] : recent;
  const mean = used.reduce((sum, r) => sum + (Number(r.buy) + Number(r.sell)) / 2, 0) / used.length;
  return { rate: round2(mean), days: used.length, asOf: used[0].day, stale };
}
