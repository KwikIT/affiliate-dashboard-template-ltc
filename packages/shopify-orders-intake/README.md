# @kwikit/shopify-orders-intake

Shopify orders into the dashboard's database, with volume from ByDesign.

- **Webhooks** (`handleWebhook`, `verifyWebhook`): `orders/create`, `orders/updated`, `orders/cancelled`,
  `refunds/create`. HMAC-verified with the secret of the store the request names; unverified → 401
  before anything is parsed or written. Optional Shopify Flow bearer token (off by default).
- **Re-sync** (`syncPage`, `retryFailedOrders`): one Admin GraphQL page at a time through
  `@kwikit/shopify-admin-client`, cursor saved per store so a crash resumes; idempotent. Orders that fail
  inside a page are recorded and retried on the next run.
- **Storage** (`OrderStore`; `createDrizzleOrderStore` from `/drizzle`, `createMemoryOrderStore` for
  tests): upsert on shop + order id, raw Admin node as JSONB, `status`, refund totals and refunds.
- **Attribution** (`attributeOrder`): order → rep and sponsor from configured keys (customer/order
  metafield, note attribute, tag) and a RepDID pattern. Email matching only when explicitly enabled.
- **Volume** (`byDesignVolume`): only from ByDesign: the ByDesign order's recorded volume, else ByDesign
  product volume when unambiguous. Stored with its source. Resolvers never see a price, and cart/order
  volume metafields are never used (the buyer can set them).
- **Stores** (`intakeStoresFromEnv`, `intakeStores`): N stores from `SHOPIFY_STORES`, or one from `SHOPIFY_*`.
  Optionally each store's Admin token and webhook secret stored AES-256-GCM encrypted (`createStoreSecrets`,
  `SHOPIFY_SECRETS_KEY`), with env as the fallback.

Install from GitHub Packages (`@kwikit` scope, `NPM_TOKEN`): see [SKILL.md](SKILL.md), "Install".

The skill is [integrate-shopify-orders](SKILL.md). The AVA review is in [AVA-REVIEW.md](AVA-REVIEW.md).
