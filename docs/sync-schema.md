# Sync database schema (F8, LTC-2876)

The back office keeps a local copy of ByDesign and Shopify data for screens that would be too slow or too
heavy live (team views, history). One Postgres database per client dashboard (`DATABASE_URL`).

**Rule: no calculations, no currency conversion.** Every value is written exactly as ByDesign or Shopify sent
it. Totals come from ByDesign reports, never from adding rows up. Shopify orders keep their own currency.

Tables are defined in `packages/sync-core/src/drizzle/schema.ts` and
`packages/shopify-orders-intake/src/drizzle/schema.ts`; migrations are in `./drizzle`
(`npx tsx --env-file=.env node_modules/drizzle-kit/bin.cjs migrate`).

## Tables

| Table | Key | Written by | Holds |
|---|---|---|---|
| `sync_runs` | `id` | every job (sync runner) | Run log: job, mode, status (`ok`/`partial`/`failed`/`refused`), counts, first failures. Last successful run per source = latest `ok` row per `job` |
| `sync_reps` | `rep_did` | `repsJob` (nightly) | Rep profile fields from ByDesign rep info, incl. **both parents**: `sponsor_rep_did` (sponsorship tree) and `upline_rep_did` (binary / placement tree) |
| `sync_downline` | `root_rep_did` + `member_rep_did` | `genealogyJob` (nightly) | Downline snapshot from `DownlineLookup` (binary placement tree). Display only; access is always checked live (rep-scope) |
| `sync_periods` | `period_key` | volumes / commissions / ranks jobs | Periods as ByDesign names them (`run:<BonusRunID>`, `vol:<type>:<start>:<end>`), dates as sent |
| `sync_volumes` | `rep_did` + `period_key` + `column` | `volumesJob` (nightly, hourly delta) | Volume report values as sent |
| `sync_ranks` | `rep_did` + `period_key` | `ranksJob` (nightly) | `Personal/Rep/RankSummary`, copied field by field |
| `sync_commissions` | `rep_did` + `kind` + `bonus_run_key` + `description` + `seq` | `commissionsJob` (nightly) | Commission rows as sent, replaced per rep each run |
| `sync_order_links` | `shop_domain` + `shopify_order_id` | `orderLinksJob` (nightly, hourly delta) | Shopify order → ByDesign `OrderID` (via `IntegrationReference`), status `linked` / `not_found` |
| `sync_drift` | `id` | `reconcileJob` (nightly, last) | Differences found against live ByDesign. Never applied automatically |
| `shopify_orders` | `shop_domain` + `shopify_order_id` | Shopify intake (webhooks + `shopify-orders-sync`) | Orders per store in the store's currency, rep/sponsor attribution, refunds, volume from ByDesign (`volume_source`) |
| `shopify_sync_cursors` | `shop_domain` | Shopify re-sync | Where the last re-sync stopped |
| `shopify_sync_failures` | `shop_domain` + `shopify_order_id` | Shopify intake | Orders to retry first on the next run |
| `shopify_store_secrets` | `store_key` + `kind` | admin / scripts | Store Admin tokens and webhook secrets, AES-256-GCM encrypted (`SHOPIFY_SECRETS_KEY`) |

Every synced row has `run_id` and `synced_at`, so screens can show "Updated nightly · as of …".

## Nightly order (`src/server/sync/index.ts`)

1. `genealogyJob` (root `SYNC_ROOT_REP_DID`) → 2. `repsJob` → 3. `volumesJob` → 4. `commissionsJob` →
5. `ranksJob` → 6. `orderLinksJob` → 7. `reconcileJob` (sample of `SYNC_RECONCILE_SAMPLE` reps; checks volumes
and commissions live against ByDesign, writes `sync_drift`, alerts).

Delta (hourly, optional): `volumesJob` (recent periods) + `orderLinksJob`. One shared lock (Redis), so runs
never overlap.

## Not in the schema yet

- **Subscriptions** (all statuses): waits for F7 (NetFi source not available; ByDesign sandbox has no
  autoships to type against).
- **Leg per edge** (left/right on each binary link): ByDesign doesn't expose it (F5 finding). Open question
  to New U.
- **Admin-managed stores**: store list is env-only today; a `stores` table comes with the store admin page.

## Env

`DATABASE_URL`, `SYNC_ROOT_REP_DID` (no default: unset → 503), `REDIS_URL` (required when deployed),
`CRON_SECRET`, optional `SYNC_BYDESIGN_RATE_LIMIT` (default 2/s), `SYNC_NIGHTLY_AT` + `SYNC_TIMEZONE`,
`SYNC_ALERT_WEBHOOK_URL`, `SYNC_RECONCILE_SAMPLE`.
