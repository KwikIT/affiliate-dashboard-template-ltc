---
name: integrate-sync-layer
description: Use when an affiliate dashboard screen needs ByDesign data for a whole team, history or period summaries (too many calls to be live), when setting up the nightly sync and reconciliation for a tenant, when running a first backfill, when reading the drift report, or when a synced number disagrees with ByDesign.
---

# Integrate the sync layer

## Why this exists

Some screens must be live: a rep checking today's volume expects today's number. Others would hammer
ByDesign if they were live: a team view is one call per member, a history page one call per period. The sync
layer is a local copy of ByDesign data for the second kind, plus a nightly job that checks the copy against
ByDesign.

AVA has no such layer. Every AVA screen is either live or **computed from local orders**: its dashboard runs
~8 order queries per request and adds volumes up itself, and those totals disagreed with ByDesign (returns,
adjustments and comp-plan rules ByDesign applies never reached AVA's orders). Reps saw two different numbers
for the same thing. Hence the rule below.

## The rule: never recalculate

ByDesign is the source of truth for volume, rank and commissions. The sync **copies** its numbers:

- A job writes each value exactly as the client returned it. No summing, averaging, rounding, pro-rating,
  currency conversion or "filling in" a missing value.
- Read helpers return rows; they don't aggregate. If a screen needs a total, it comes from a ByDesign report
  that has the total (e.g. NEWU's `Personal/Organization/Summary`), synced as its own row.
- No total available? Ask ByDesign or the client for one. Don't add rows up "just for display".
- `no-recalculation.test.ts` scans the package and fails on arithmetic over comp values. Keep the same rule
  in brand jobs (`ranksJob` fetches, `extra` hooks): copy fields, never derive them.

## Before you start: what to ask the client

Four answers decide whether the sync is safe to run. Each one is config (env in the brand repo), with a safe
default or no default at all. Never copy another brand's values, and never guess one for a new tenant: leave it
unset until the client answers.

| Question | Why it matters | Where it goes (NEWU wiring) |
|---|---|---|
| **What is ByDesign's API rate limit for our account?** | The backfill and the nightly call ByDesign once per rep per job. Too fast and ByDesign throttles or blocks the account for every screen, live ones included | `SYNC_BYDESIGN_RATE_LIMIT` (calls per second, shared by every instance through Redis). Default **2**: slow but safe. Raise it only to the number ByDesign confirms |
| **When does ByDesign close (commit) a period, and in which time zone?** | Run the nightly before the close and you copy a projection, then reconciliation reports drift every night | `SYNC_NIGHTLY_AT` (HH:MM) + `SYNC_TIMEZONE` (IANA, e.g. `America/Denver`), with an hourly cron. Default unset: every scheduled call runs the nightly, so the daily cron in `vercel.json` must be set after the close (UTC) |
| **Which RepDID is at the top of the tree?** | The genealogy snapshot starts there, and every other job syncs the reps under it. A wrong root syncs part of the company, or none | `SYNC_ROOT_REP_DID`. **No default**: unset, the sync answers 503 `NOT_CONFIGURED` and does nothing |
| **Who gets sync alerts, and where?** | A failed or partial night, or drift, needs a person. Nobody reads logs at 3 AM | `SYNC_ALERT_WEBHOOK_URL` (https; Slack and Teams incoming webhooks accept the `{ text }` body). Default unset: alerts are only logged (`sync.alert`) |

Record the answers in the ticket and in the deployment's env. Also ask the comp-plan questions in Step 2.

## Step 1: decide live or sync, per screen

| Question | Live | Sync |
|---|---|---|
| Whose data? | The signed-in rep's own | A team, a downline member list, many reps |
| How fresh must it be? | Minutes (today's volume, "am I active") | Yesterday is fine (history, team views, recognition) |
| ByDesign calls per page view | 1–3 | One per member or per period |
| What if ByDesign is down? | Error with retry | Last night's data with "as of" |

When in doubt: own numbers live, everyone else's numbers synced. Show `reader.freshness(job)` as
"Updated nightly · as of …" on every synced screen.

**Worked example (NEWU).** The decision is the brand's and lives in the brand repo; this is NEWU's
(epic 869feuywb, "Architecture"):

| Screen | Data | Live / sync | Source |
|---|---|---|---|
| Dashboard hero (leg volume this week), rank climb, staying qualified | Own volume, rank progress | Live | `currentVolumes.ts`, `rankProgress.ts` |
| Commissions summary, weekly table, bonus breakdown | Own commissions | Live (short cache); sync for history pages | `getCommissions` / `commissionsJob` |
| Volume totals, rolling five weeks | Own volume history | Sync | `volumesJob` |
| Organization overview, rank spread, at-risk, team growth, leg builders | Team KPIs | Sync | Tenant reports (`Personal/Organization/*`) as brand jobs; `teamVolumes`, `teamRanks` |
| Downline tree, 3D explorer, distributor groups | Downline | Sync (snapshot) for display; **access always live** (rep-scope) | `genealogyJob`, `downlineSnapshot` |
| Distributor detail | One member's profile and numbers | Sync | `profile`, `volumes(scope, { repDid })` |
| Personal and customer orders | Orders | Local DB (Shopify intake), not this package | integrate-shopify-orders |
| Recognition | Ranks of many reps | Sync | `ranksJob` |

## Step 2: pick the reports and cadence for the tenant

Besides the four answers above, ask:

| Question | Why it matters |
|---|---|
| Which period calendars does the comp plan use (weekly, monthly, both)? | Which periods the screens show; keys stay ByDesign's either way |
| How many reps, and how big is the biggest downline? | Backfill time and the lock TTL. Size it with `npm run bydesign:downline` |
| Which tenant reports carry team totals (rank summary, org summary)? | Those become brand jobs (`ranksJob` or a custom `SyncJob`) |

Default cadence:

| Job | Nightly (full) | Hourly (delta, optional) |
|---|---|---|
| `genealogyJob` (company root) | yes | if new recruits must show the same day |
| `repsJob` | yes | no |
| `volumesJob` | yes (full history) | yes, `recentPeriods: 2` |
| `commissionsJob` | yes | no (runs are committed weekly/monthly) |
| `ranksJob` (brand fetch) | yes | optional |
| `orderLinksJob` | yes | yes |
| `reconcileJob` | yes, last | no |

## Step 3: wire it

1. Dependencies in the app: `@kwikit/sync-core` and `@kwikit/shared-state` (workspaces), both in
   `transpilePackages` in `next.config.ts`.
2. Add `"./packages/sync-core/src/drizzle/schema.ts"` to `schema` in `drizzle.config.ts`, then
   `npm run db:generate` and commit the migration. A fresh database is then current with one command:
   `npm run db:migrate`. Never `drizzle-kit push`.
3. Build the runner and the jobs once. NEWU's real wiring is the worked example:
   [`src/server/sync/index.ts`](../../src/server/sync/index.ts) (jobs, rep list, order links, alerts),
   [`src/server/sync/config.ts`](../../src/server/sync/config.ts) (the env above) and
   [`src/app/api/cron/sync/route.ts`](../../src/app/api/cron/sync/route.ts). In short:

```ts
// src/server/sync/index.ts (brand repo)
import { createSyncRunner, genealogyJob, repsJob, volumesJob, commissionsJob, ranksJob, reconcileJob, volumesCheck, commissionsCheck, type SyncJob } from "@kwikit/sync-core";
import { createDrizzleSyncStore, createSyncReader, syncDownline } from "@kwikit/sync-core/drizzle";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { sharedState } from "@/server/sharedState";             // see use-shared-state
import { byDesignClient } from "@/server/bff/bydesign/client";
import { createNewuGenealogy } from "@/server/bff/bydesign/downline";
import { getRankSummary } from "@/server/bff/bydesign/personal";
import { notifySlack } from "@/server/alerts";                  // the brand's alert channel

const COMPANY_ROOT = process.env.SYNC_ROOT_REP_DID!;           // the rep at the top of the tree
const store = createDrizzleSyncStore(db());
const bydesign = byDesignClient();
const genealogy = createNewuGenealogy(bydesign, { cacheTtlMs: 0 }); // the sync always reads fresh

// Every rep = the company root's snapshot (written by genealogyJob, which runs first).
const everyone = async () => (await db().select({ id: syncDownline.memberRepDid }).from(syncDownline)
  .where(eq(syncDownline.rootRepDid, COMPANY_ROOT))).map((row) => row.id);

export const runner = createSyncRunner({
  state: sharedState,
  store,
  rateLimit: { limit: Number(process.env.SYNC_BYDESIGN_RATE_LIMIT ?? 2), windowMs: 1_000 }, // ask ByDesign
  alert: (a) => notifySlack(`Sync ${a.job} ${a.status} (run ${a.runId})`),
});

export const nightly: SyncJob[] = [
  genealogyJob({ roots: [COMPANY_ROOT], loadDownline: genealogy.loadDownline }),
  repsJob({ reps: everyone, client: bydesign }),
  volumesJob({ reps: everyone, client: bydesign }),
  commissionsJob({ reps: everyone, client: bydesign }),
  ranksJob({
    reps: everyone,
    // Tenant endpoint: map field by field, never compute.
    fetch: async (repDid) => {
      const s = await getRankSummary(bydesign, repDid);
      // RankSummary has no period id: its period label as sent is the key.
      return { ranks: [{ periodKey: `rank:${s.CurrentPeriodDescription}`, rankTypeId: null, rank: s.CurrentPeriodRank || null, values: { ...s } }] };
    },
  }),
  reconcileJob({ reps: everyone, sampleSize: 25, checks: [volumesCheck(bydesign), commissionsCheck(bydesign)] }),
];

export const reader = createSyncReader(db());
```

4. The scheduled route (Vercel Cron: `vercel.json` → `"crons": [{ "path": "/api/cron/sync", "schedule": "0 9 * * *" }]`,
   UTC, after the tenant's commit time):

```ts
// src/app/api/cron/sync/route.ts
import { authorizeCron } from "@kwikit/sync-core";
export const maxDuration = 800;                                // seconds; the plan's limit
export async function GET(request: Request) {
  if (!authorizeCron(request.headers.get("authorization"), process.env.CRON_SECRET)) return new Response(null, { status: 401 });
  const report = await runner.run(nightly, { mode: "full" });
  return Response.json({ status: report.status, runs: report.runs.map(({ job, status, counts }) => ({ job, status, counts })) });
}
```

   A run longer than the host's function limit belongs in a worker (or split jobs across cron entries;
   they share the lock, so they never overlap).

5. Read in routes, always with the request's scope:

```ts
const scope = requestScope(await getSession());               // integrate-scope
const rows = await reader.teamVolumes(scope, { periodKeys: [week] });
const asOf = await reader.freshness("volumes");
```

   `volumes`, `ranks`, `profile`, `downlineSnapshot` take `{ repDid }` and answer 403 outside the scope;
   `commissions` is own-only by default; `teamVolumes`/`teamRanks`/`teamProfiles` use the live downline;
   `runs` and `drift` are admin only. Add the sync tables to the app's rep-scope tripwire test, with
   `src/server/sync/` in `allow` (jobs run without a session).

## Step 4: the first backfill

Run it against the **sandbox** first, from a scratch database.

```bash
# 1. A scratch Postgres and Redis (Docker, or a Neon branch + Upstash)
docker run -d --name sync-pg -e POSTGRES_PASSWORD=pg -p 5433:5432 postgres:16
docker run -d --name sync-redis -p 6380:6379 redis:7
# 2. .env.local: sandbox BYDESIGN_API_*, DATABASE_URL=postgres://postgres:pg@localhost:5433/postgres,
#    REDIS_URL=redis://localhost:6380, SYNC_ROOT_REP_DID=<a sandbox rep with a downline>
npm run db:migrate
# 3. Run the nightly once, in backfill mode
npm run sync:run -- backfill
```

`scripts/sync-run.mts` (add `"sync:run": "tsx --conditions=@kwikit/source --env-file-if-exists=.env.local scripts/sync-run.mts"`):

```ts
import { runner, nightly } from "../src/server/sync";
const mode = (process.argv[2] ?? "full") as "full" | "delta" | "backfill";
const report = await runner.run(nightly, { mode });
console.table(report.runs.map(({ job, status, counts, errorCode }) => ({ job, status, ...counts, errorCode })));
process.exit(report.status === "ok" ? 0 : 1);
```

Then check, in order:

1. `select job, status, counts, failures from sync_runs order by id;` Every job `ok`. A `partial` lists the
   reps that failed and their code (`UPSTREAM_RATE_LIMITED` → lower the limit; `NOT_FOUND` → the rep list
   holds a non-rep).
2. Pick a sandbox rep and compare by eye with the ByDesign back office: one week's volume, one bonus run's
   amount, the downline count. They must match to the cent.
3. Run it again: the same counts, no duplicates (`select count(*) from sync_volumes;` unchanged).
4. Start a second run while the first is running: it must print `refused`.
5. Time it. Total time ÷ reps tells you the production backfill duration and the lock TTL you need.

## Step 5: read the drift report

`reconcileJob` picks `sampleSize` reps each night, fetches them live and compares. Findings go to
`sync_drift` (admin: `reader.drift(scope)`), the run's `counts.drift` is set and the alert fires.

| `kind` | Means | Usually |
|---|---|---|
| `mismatch` | Same item, different value | ByDesign changed it after the sync (adjustment, late order, period still open) |
| `missing_local` | ByDesign has it, we don't | New period since the sync, or a failed rep in the last run |
| `missing_remote` | We have it, ByDesign doesn't | ByDesign removed or re-keyed it (voided run, history window) |

`item_key` is `<periodKey>|<column>` (volumes), `<kind>|<bonusRunId>|<description>|<seq>` (commissions) or the
member RepDID (downline). What to do:

- **A few mismatches on the open period**: expected. Pass `ignorePeriod` to `volumesCheck` for periods still moving.
- **Drift that persists after the next nightly**: the job is wrong (wrong endpoint, wrong column mapping,
  delta skipping a period). Fix the job, then re-sync the rep. Never edit synced rows by hand.
- **Drift on many reps at once**: ByDesign recalculated (a commit or a correction run). Run a full sync.
- **Never** auto-correct from the reconciliation: drift is a signal, and copying it silently hides the bug.

## Gotchas

- **Period keys are ByDesign's.** Bonus runs: `run:<BonusRunID>` (negative ids are uncalculated runs, e.g.
  `-2` = this week's projection). Volume rows have no id: `vol:<VolumeTypeID>:<start>:<end>` from the dates
  as sent. Don't build periods from your own date math: tenants run weekly and monthly calendars.
- **The volume report is the whole history** (~800 rows a rep). Full runs take it all; delta runs keep
  `recentPeriods`.
- **Commissions are replaced per rep** each run (ByDesign returns the full list). A run ByDesign voids
  disappears locally too.
- **Genealogy snapshot ≠ scope.** `sync_downline` is for display. Who may see whom is always rep-scope's
  live (cached) genealogy, so a rep removed from a downline loses access at once, not tomorrow.
- **Rep info carries tax and bank fields.** `repsJob` keeps a fixed list of profile fields. Don't put rep
  info into `extra` wholesale.
- **One lock for every sync job** (default `"sync"`), so a delta never overlaps the nightly. A refused run is
  normal when schedules touch; many refusals mean a run is stuck or too long.
- **Rate limits.** The throttle is shared through Redis; with the memory backend every instance has its own.
- **Brand columns.** Put brand fields in `extra` (copied, never computed). For typed columns, add a brand table
  keyed the same way (`rep_did`, `period_key`) in the brand's schema file.
