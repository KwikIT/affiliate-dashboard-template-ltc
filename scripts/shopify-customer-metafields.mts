// Diagnostic: which metafields the store's customers with orders carry (namespace.key = value), to check the
// rep attribution key (apex.rep_id). Prints customer ids, not names or emails. Sandbox/test stores only.
//
//   npx tsx --conditions=@kwikit/source --env-file=.env scripts/shopify-customer-metafields.mts

import { createShopifyAdminClient } from "@kwikit/shopify-admin-client";
import { configuredStores } from "../src/server/bff/ordersIntake";

process.env.LOG_LEVEL = "error";
for (const store of await configuredStores()) {
  const client = createShopifyAdminClient(store);
  const data = await client.query<{ customers: { nodes: { id: string; numberOfOrders: string; metafields: { nodes: { namespace: string; key: string; type: string; value: string }[] } }[] } }>(
    `{ customers(first: 50, query: "orders_count:>0") { nodes { id numberOfOrders metafields(first: 20) { nodes { namespace key type value } } } } }`,
  );
  console.log(`store ${store.key} (${store.shopDomain})`);
  for (const c of data.customers.nodes) {
    const mf = c.metafields.nodes.map((m) => `${m.namespace}.${m.key}=${m.value} (${m.type})`).join(", ") || "(no metafields)";
    console.log(`  ${c.id.split("/").pop()}  orders=${c.numberOfOrders}  ${mf}`);
  }
}
