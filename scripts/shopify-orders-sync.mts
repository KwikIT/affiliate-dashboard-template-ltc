// Re-sync Shopify orders into the database, then fill in missing volumes.
//
//   npm run shopify:sync -- [--store <key>] [--since YYYY-MM-DD] [--pages N]
//
// First retries orders an earlier run couldn't store. --since starts a new pass from that date; without
// it, the last unfinished pass resumes from its saved cursor (or, with none, re-reads every order).
// Safe to rerun: orders upsert by shop + id. Prints counts only, never order data.

import { configuredStores, ordersIntake } from "../src/server/bff/ordersIntake";

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const stores = (await configuredStores()).filter((s) => !arg("store") || s.key === arg("store"));
if (!stores.length) {
  console.error("No matching Shopify store configured (SHOPIFY_* or SHOPIFY_STORES).");
  process.exit(1);
}
const maxPages = Number(arg("pages") ?? Infinity);
const intake = ordersIntake();

for (const store of stores) {
  const retry = await intake.retryFailedOrders(store.key);
  if (retry.retried) console.log(`${store.key}: retried ${retry.retried} order(s) that failed before, ${retry.failed} still failing`);
  let since = arg("since");
  let pages = 0;
  let ingested = 0;
  let failed = 0;
  for (;;) {
    const page = await intake.syncPage(store.key, { since });
    since = undefined;
    pages++;
    ingested += page.ingested;
    failed += page.failed;
    if (!page.hasMore || pages >= maxPages) {
      console.log(`${store.key}: ${pages} page(s), ${ingested} order(s) stored, ${failed} failed (retried next run)${page.hasMore ? ", more left (rerun to resume)" : ""}`);
      break;
    }
  }
  const retried = await intake.resolveVolumes(store.key);
  console.log(`${store.key}: volume looked up again for ${retried} order(s)`);
}
process.exit(0);
