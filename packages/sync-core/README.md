# @kwikit/sync-core

The sync layer: a local copy of ByDesign data for the screens that would hammer ByDesign if they were live
(team views, history, period summaries), and the nightly job that keeps the copy honest.

- **Schema** (`@kwikit/sync-core/drizzle`): `sync_reps`, `sync_downline`, `sync_periods`, `sync_volumes`,
  `sync_ranks`, `sync_commissions`, `sync_order_links`, plus `sync_runs` (run log) and `sync_drift`
  (reconciliation findings). Shipped as migrations through the app's drizzle config. Periods are keyed on
  ByDesign's identifiers, never on dates. `extra` (jsonb) is the brand extension point.
- **Runner** (`createSyncRunner`): jobs run under one distributed lock (`@kwikit/shared-state`); a second
  run is refused and logged. Every run is logged with counts and failures; an alert hook fires on anything
  that isn't clean. ByDesign calls share one rate limit across instances.
- **Jobs**: `genealogyJob`, `repsJob`, `volumesJob`, `commissionsJob`, `ranksJob` (brand fetch),
  `orderLinksJob`. Each is a thin loop over `@kwikit/bydesign-client` that writes values unchanged.
  **No recalculation**: a test scans the package for arithmetic on comp values.
- **Reconciliation** (`reconcileJob` with `volumesCheck`, `commissionsCheck`, `downlineCheck`): compares a
  sample against ByDesign every night, records drift, corrects nothing.
- **Read helpers** (`createSyncReader`): every read goes through `@kwikit/rep-scope` (403 outside the
  rep's scope; team reads use the live downline).
- **Cron guard** (`authorizeCron`): constant-time check of the scheduler's bearer secret.

Brand-specific parts stay in the brand repo: which screens are live or synced, tenant endpoints
(`api/Personal/*`, e.g. the rank summary), the rep list, the period calendar and the schedule.

The skill is [integrate-sync-layer](SKILL.md). The AVA review is in [AVA-REVIEW.md](AVA-REVIEW.md).
