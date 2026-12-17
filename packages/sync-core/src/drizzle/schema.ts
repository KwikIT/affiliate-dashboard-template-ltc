// Postgres tables of the sync layer: a local copy of what ByDesign reports, for the screens that would
// hammer ByDesign if they were live (team views, history, period summaries).
//
// Rules the schema encodes:
// - Periods are keyed on ByDesign's own identifiers (bonus run id; volume type + period as sent), never on
//   dates we derive: tenants differ (weekly vs monthly calendars). Dates are kept as the text ByDesign sent.
// - Values (volumes, amounts, ranks) are ByDesign's, written unchanged. Nothing here is computed.
// - Every synced row records the run that wrote it (run_id) and when (synced_at), for "data as of".
// - Brand extension point: `extra` (jsonb) on reps, periods, ranks and commissions for brand fields the
//   standard shape lacks. Typed brand columns go in a brand table keyed the same way (see SKILL.md).
//
// List this file in the app's drizzle.config.ts schema, then `npm run db:generate` and `npm run db:migrate`.

import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, numeric, pgTable, primaryKey, serial, text, timestamp } from "drizzle-orm/pg-core";

const syncedAt = () => timestamp("synced_at", { withTimezone: true }).notNull().defaultNow();
const runId = () => integer("run_id");
const extra = () => jsonb("extra").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`);

// One row per job run: the run log. status: running | ok | partial | failed | aborted | refused.
export const syncRuns = pgTable(
  "sync_runs",
  {
    id: serial("id").primaryKey(),
    job: text("job").notNull(),
    // full | delta | backfill | reconcile
    mode: text("mode").notNull(),
    status: text("status").notNull(),
    lockToken: text("lock_token"),
    counts: jsonb("counts").$type<{ fetched: number; written: number; failed: number; skipped: number; drift?: number }>(),
    // First failures only (capped), e.g. [{ repDid, code }]. Never bodies or messages from upstream.
    failures: jsonb("failures").$type<{ repDid?: string; key?: string; code: string }[]>(),
    errorCode: text("error_code"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("sync_runs_job_idx").on(t.job, t.startedAt)],
);

// Rep profiles (BD01 rep info), selected fields only: rep info also carries tax and bank details.
export const syncReps = pgTable("sync_reps", {
  repDid: text("rep_did").primaryKey(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  email: text("email"),
  country: text("country"),
  sponsorRepDid: text("sponsor_rep_did"),
  uplineRepDid: text("upline_rep_did"),
  // Lifetime rank as ByDesign reports it.
  rankTypeId: integer("rank_type_id"),
  statusTypeId: integer("status_type_id"),
  status: text("status"),
  repTypeId: integer("rep_type_id"),
  // As sent, e.g. "2026-08-13T00:00:00".
  joinDate: text("join_date"),
  extra: extra(),
  syncedAt: syncedAt(),
  runId: runId(),
}, (t) => [index("sync_reps_sponsor_idx").on(t.sponsorRepDid), index("sync_reps_upline_idx").on(t.uplineRepDid)]);

// Genealogy snapshot: each root's downline exactly as the brand's downline source returned it.
// Display only (team lists, history). Access decisions stay on live genealogy (rep-scope).
export const syncDownline = pgTable(
  "sync_downline",
  {
    rootRepDid: text("root_rep_did").notNull(),
    memberRepDid: text("member_rep_did").notNull(),
    // Only when the source sends it.
    parentRepDid: text("parent_rep_did"),
    firstName: text("first_name"),
    lastName: text("last_name"),
    syncedAt: syncedAt(),
    runId: runId(),
  },
  (t) => [primaryKey({ columns: [t.rootRepDid, t.memberRepDid] }), index("sync_downline_member_idx").on(t.memberRepDid)],
);

// Periods as ByDesign identifies them. kind: bonus_run | volume | a brand kind (e.g. rank_period).
export const syncPeriods = pgTable("sync_periods", {
  periodKey: text("period_key").primaryKey(),
  kind: text("kind").notNull(),
  // ByDesign's id for the period when it has one (bonus run id), else null.
  bydesignId: text("bydesign_id"),
  // e.g. "Weekly" / "Monthly", when known.
  calendar: text("calendar"),
  description: text("description"),
  // As sent.
  periodStart: text("period_start"),
  periodEnd: text("period_end"),
  isOfficial: boolean("is_official"),
  isProjected: boolean("is_projected"),
  extra: extra(),
  syncedAt: syncedAt(),
  runId: runId(),
}, (t) => [index("sync_periods_kind_idx").on(t.kind, t.periodStart)]);

// Volume report: one row per rep, period and volume column, value as ByDesign sent it.
export const syncVolumes = pgTable(
  "sync_volumes",
  {
    repDid: text("rep_did").notNull(),
    periodKey: text("period_key").notNull(),
    column: text("column").notNull(),
    volumeTypeId: integer("volume_type_id"),
    label: text("label"),
    value: numeric("value").notNull(),
    syncedAt: syncedAt(),
    runId: runId(),
  },
  (t) => [primaryKey({ columns: [t.repDid, t.periodKey, t.column] }), index("sync_volumes_period_idx").on(t.periodKey)],
);

// Rank per rep and period, as the tenant's rank endpoint reports it. `values` holds the endpoint's other
// fields unchanged (e.g. last committed rank); never a rank we worked out.
export const syncRanks = pgTable(
  "sync_ranks",
  {
    repDid: text("rep_did").notNull(),
    periodKey: text("period_key").notNull(),
    rankTypeId: integer("rank_type_id"),
    rank: text("rank"),
    values: jsonb("values").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    extra: extra(),
    syncedAt: syncedAt(),
    runId: runId(),
  },
  (t) => [primaryKey({ columns: [t.repDid, t.periodKey] }), index("sync_ranks_period_idx").on(t.periodKey)],
);

// Commissions: bonus runs (kind "run") and bonus types (kind "type") per rep, amounts as sent.
// bonus_run_key is ByDesign's bonus run id as text ("" for lifetime aggregates without one).
export const syncCommissions = pgTable(
  "sync_commissions",
  {
    repDid: text("rep_did").notNull(),
    kind: text("kind").notNull(),
    bonusRunKey: text("bonus_run_key").notNull(),
    description: text("description").notNull(),
    // 0, or 1, 2… when ByDesign sends the same description twice in one run (both rows are kept).
    seq: integer("seq").notNull().default(0),
    // The period row for this bonus run, when there is a run id.
    periodKey: text("period_key"),
    amount: numeric("amount").notNull(),
    totalEarned: numeric("total_earned"),
    currency: text("currency"),
    status: text("status"),
    paidDate: text("paid_date"),
    extra: extra(),
    syncedAt: syncedAt(),
    runId: runId(),
  },
  (t) => [primaryKey({ columns: [t.repDid, t.kind, t.bonusRunKey, t.description, t.seq] }), index("sync_commissions_period_idx").on(t.periodKey)],
);

// Shopify order → ByDesign order, from ByDesign's integration references. status: linked | not_found.
export const syncOrderLinks = pgTable(
  "sync_order_links",
  {
    shopDomain: text("shop_domain").notNull(),
    shopifyOrderId: text("shopify_order_id").notNull(),
    referenceId: text("reference_id").notNull(),
    bydesignOrderId: text("bydesign_order_id"),
    repDid: text("rep_did"),
    status: text("status").notNull(),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
    runId: runId(),
  },
  (t) => [primaryKey({ columns: [t.shopDomain, t.shopifyOrderId] }), index("sync_order_links_rep_idx").on(t.repDid), index("sync_order_links_bd_idx").on(t.bydesignOrderId)],
);

// Reconciliation findings. Never applied: someone reads them and decides (see SKILL.md).
// kind: missing_local | missing_remote | mismatch.
export const syncDrift = pgTable(
  "sync_drift",
  {
    id: serial("id").primaryKey(),
    runId: integer("run_id").notNull(),
    check: text("check").notNull(),
    repDid: text("rep_did").notNull(),
    itemKey: text("item_key").notNull(),
    kind: text("kind").notNull(),
    local: text("local"),
    remote: text("remote"),
    detectedAt: timestamp("detected_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sync_drift_run_idx").on(t.runId)],
);
