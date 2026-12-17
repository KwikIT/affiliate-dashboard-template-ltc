# AVA review: Shopify orders intake

Reviewed: `newulife/AVA-Affiliate-Dashboard`, `main` @ `9c94da0` (`server/src/routes/webhooks.js`,
`lib/ingestShopifyOrder.js`, `lib/shopifyOrderSync.js`, `lib/shopifySecrets.js`). Admin API calls go
through `@kwikit/shopify-admin-client` (NEWU's client), not AVA's `adminGraphql`.

Verdicts:
- **reused**: the logic was carried over, possibly cleaned up;
- **rewritten**: same job, different rules, for the reason given;
- **brand repo**: brand-specific, so it's config or app code;
- **left behind**: not carried over.

## Webhook route: `routes/webhooks.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `verifyShopifyHmac` (base64 HMAC-SHA256 of the raw body, constant-time compare) | reused | `verify.ts` `hmacMatches` |
| Raw-text body parser before JSON | reused | The route reads `req.text()`; the package takes the raw string |
| Per-store secret via `getShopifySecret(storeKey)` | reused, generalised | Each `IntakeStore` has its `webhookSecret`. N stores instead of `stg`/`prd` |
| `resolveShopDomain`: production only if the header names it, **anything else attributed to staging** | rewritten | An unknown `X-Shopify-Shop-Domain` is rejected (401). Guessing a store is how orders landed in the wrong tenant |
| `verifyFlowToken` (Bearer header **or `?token=` query**) | reused, narrowed | Bearer header only (query strings end up in access logs). Off unless `flowToken` is set |
| **Ingest even when unverified** (`verified` only gated attribution) | rewritten | Unverified → 401 before parsing or writing. Fixed separately in AVA (1ame4r309zf) |
| Regex "stub" ingest of unparseable bodies | left behind | A signed body that isn't JSON gets 400 and a log line. Flow bodies still get `sanitizeFlowJson` |
| Always 200 (even on failure) | rewritten | 503 on Shopify/database failure so Shopify retries for 48 h; 401/400 for bad requests |
| No `refunds/create` or `orders/cancelled` handling | rewritten | All four topics re-read the order; status and refund totals update |

## Ingest: `lib/ingestShopifyOrder.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `sanitizeFlowJson` | reused | `intake.ts`, applied to Flow posts only |
| `unwrapGid` | reused | `legacyId` in `@kwikit/shopify-admin-client` |
| `toCents` | superseded | Amounts are stored as Postgres `numeric` strings exactly as Shopify sends them. Cents break zero-decimal currencies (JPY, KRW) |
| Parsing the webhook body as the order (with `??` fallbacks across REST/Flow shapes) | rewritten | The body is only a trigger; the order is re-read from the Admin API. Webhook numbers never reach the database |
| **`cvCents = qvCents = amountCents`** | rewritten | Volume only from a `VolumeResolver`, which sees no money: the ByDesign order, else ByDesign product price rows, each with `volume_source`. Tests assert it |
| `onConflictDoUpdate` on `shopify_order_id` | reused, fixed | Key is shop + order id (ids are per store). Only overwrites when Shopify's `updatedAt` isn't older |
| Monotonic `COALESCE` for the user mapping | reused | Attribution is kept once stored |
| Sponsor from note attributes / metafields / top-level `sponsor_id` (hardcoded names) | rewritten | `attribution.sponsor` keys in config, plus `repDidPattern` |
| **Email matching to a user by default** | rewritten | Off unless `attribution.emailMatch` is enabled with a lookup |
| `pending_*` placeholder users and `MH-P…` influencer ids | left behind | The intake doesn't create users. Unattributed orders stay unattributed |
| Profile autofill (`shopifyCustomerId`, `apex_user_id`, wallet ref) | left behind | Not the intake's job; a brand can read them from the stored raw node |
| Duplicated "Shopify order ingested" log | left behind | One `orders_intake.ingested` line, without personal data |

### Volume from the order's own metafields (not from AVA)

AVA never read volume metafields. The template briefly had `shopifyMetafieldVolume`, a last fallback
reading the order's `<ns>.volume1` / `<ns>.volume2` metafields. **Removed**: those order metafields are
copied from cart metafields at checkout, and the customer's browser can set cart metafields, so anyone
could give their order any volume. They're not a trusted source. The ByDesign product fallback
(`InventoryPrice`, source `bydesign_inventory`) already covers orders ByDesign doesn't have yet. Migration
`0001` clears volume already stored with source `shopify_metafield`, so `resolveVolumes` asks ByDesign again.

## Re-sync: `lib/shopifyOrderSync.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `syncShopifyOrdersPage` (page size 10, `created_at:>=since`, returns `cursor`/`hasMore`) | reused, extended | `syncPage`. The cursor is **saved** per store after each page, so a crash resumes |
| An order that fails inside a page is counted and logged, and the next cursor is returned anyway, so it's **skipped for good** | rewritten | Recorded in `shopify_sync_failures` and retried by `retryFailedOrders` at the start of the next run (attempts counted, never dropped). If the record itself can't be written, the page throws and its cursor isn't saved |
| `mapAdminOrder` (Admin node → webhook shape) | rewritten | `mapAdminOrder` → `IntakeOrder`, one shape for webhooks and sync. Adds refunds, cancel and the configured metafields by alias |
| `verified: true` for our own Admin reads | reused | Both paths only write after verification or our own Admin read |

## Secrets: `lib/shopifySecrets.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `encryptSecret` / `decryptSecret`: AES-256-GCM, random 12-byte IV, stored as `v1:iv:tag:ciphertext` | reused | `secrets.ts`, same format. The key is passed in instead of read inside |
| Key = sha256 of a context string + `SESSION_SECRET` | reused, changed | sha256 of a context string + **`SHOPIFY_SECRETS_KEY`** (32+ characters). A key of its own: rotating `SESSION_SECRET` signs everyone out and shouldn't also make the stored tokens unreadable (AVA's own test shows that coupling). Unset = feature off |
| `getShopifySecret`: admin value wins, env fallback, env also when the value can't be decrypted or the database read fails | reused | `createStoreSecrets().get`, source `"stored"` / `"env"` / null |
| Two hardcoded stores (`stg`, `prd`), one `SHOPIFY_WEBHOOK_SECRET` for both | rewritten | N store keys, each falling back to its own env vars (`SHOPIFY_<KEY>_ADMIN_ACCESS_TOKEN`, `SHOPIFY_<KEY>_WEBHOOK_SECRET`; unprefixed for `default`) |
| All secrets in one JSON row of `app_settings` | rewritten | Table `shopify_store_secrets` (one row per store and kind), behind a `SecretStore` interface: Drizzle and in-memory implementations |
| 30 s cache, cleared on write | reused | Same. The intake re-reads stores per call (`stores: () => intakeStores({ secrets })`), so a change applies on every instance within 30 s |
| `shopifySecretsStatus`: source, last 4, who set it, `undecryptable`; never the value | reused | `createStoreSecrets().status(storeKeys)` |
| `setShopifySecrets`: set or clear per kind; logs who changed it | reused | `createStoreSecrets().set`. The log names the store and kinds, not the person (no personal data in logs) |
| The admin Integrations page that calls it | brand repo | The template has no admin UI. A brand calls `set()` from its own admin action or a script. Domains, API versions and the store list stay in env |

## Tests

AVA had no tests for ingest or the webhook route. Ported in spirit from `shopifyOrderSync.test.js`
(paging, mapping). Ported from `shopifySecrets.test.js` (`secrets.test.ts`): round trip without the plain
value, a changed key can't decrypt, env fallback, stored value wins per store and clearing restores env,
per-store webhook secret fallback, undecryptable falls back to env, status without the value; plus the
cache, a failed database read, `intakeStores` and a webhook verified with a stored secret.

New: verification (missing/wrong HMAC, another store's secret, unknown shop, Flow off, a wrong Flow
token with Flow on), a route-level test of `POST /api/webhooks/shopify/orders` through the app's wiring
(unverified requests answer 401, call nothing and write nothing), events (create, update, cancel, refund,
out of order), attribution (keys, conflicts, pattern, email off by default), N stores, resumable
idempotent re-sync, orders failing inside a page retried on the next run, and volume (no money in
resolver input, a source scan for price-derived volume, ByDesign order and price rows). Storage tests
run on memory and on Postgres via PGlite.
