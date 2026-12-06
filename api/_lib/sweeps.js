import { notifyEndedAuctionLosers } from './notify.js';
import { releaseOverdueOrders } from './autoRelease.js';
import { alertReleasesNeeded } from './adminAlerts.js';
import { syncOnvoPayouts } from './payouts.js';
import { getUsdRate } from './exchangeRate.js';

// Work that falls due with time. The host's scheduled job runs only once a day
// (api/cron/auction-results.js), so busy endpoints also run it, at most this
// often per server instance.
const EVERY_MS = 2 * 60 * 1000;
let lastRunAt = 0;

export async function runDueTasks(sql) {
  const out = { sent: 0, released: 0, failed: false };
  // Separately, so one failing doesn't stop the other.
  try {
    out.released = await releaseOverdueOrders(sql);
  } catch (err) {
    console.error('Auto-release failed:', err.message);
    out.failed = true;
  }
  try {
    await alertReleasesNeeded(sql);
  } catch (err) {
    console.error('Release alerts failed:', err.message);
    out.failed = true;
  }
  try {
    await getUsdRate(sql); // keeps the exchange rate fresh even on a quiet day
  } catch (err) {
    console.error('Exchange rate refresh failed:', err.message);
    out.failed = true;
  }
  try {
    await syncOnvoPayouts(sql);
  } catch (err) {
    console.error('ONVO payout sync failed:', err.message);
    out.failed = true;
  }
  try {
    out.sent = await notifyEndedAuctionLosers(sql);
  } catch (err) {
    console.error('Ended-auction sweep failed:', err.message);
    out.failed = true;
  }
  return out;
}

export async function runDueTasksSometimes(sql) {
  if (Date.now() - lastRunAt < EVERY_MS) return;
  lastRunAt = Date.now();
  await runDueTasks(sql);
}
