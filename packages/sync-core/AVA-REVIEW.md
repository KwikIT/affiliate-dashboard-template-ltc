# AVA review: sync layer

What we did with AVA's data layer when building `@kwikit/sync-core`.

Reviewed from task LTC-3100 (the AVA repo itself was not available locally). Verdict: **new build**. AVA has
no sync layer, no scheduled jobs and no reconciliation: every screen is either live or computed from local
orders.

Verdicts: **reused**, **superseded**, **brand repo**, **left behind**, **other package** (as in the other reviews).

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `lib/sharedState.js` (Redis/in-memory KV, locks, rate limit) | other package | `@kwikit/shared-state`: the runner's lock and the ByDesign throttle |
| Schema under `server/src/db/schema/*`, applied with `drizzle-kit push` | superseded | Tables in `src/drizzle/schema.ts`, applied as migrations (`db:generate` → `db:migrate`), never `push` |
| `routes/dashboard.js` KPIs (~8 order queries per request, volume computed from local orders) | left behind | The cause of AVA disagreeing with ByDesign. Volumes, ranks and commissions are copied from ByDesign; read helpers never aggregate |
| A local tree built from order sponsorship | left behind | `sync_downline` is a snapshot of what the brand's downline source returns; access checks stay on live genealogy (rep-scope) |
| No reconciliation | superseded | `reconcileJob`: nightly sample compared with ByDesign, findings in `sync_drift`, no auto-correction |
| No run log, no locking | superseded | `sync_runs` and the runner's lock |
