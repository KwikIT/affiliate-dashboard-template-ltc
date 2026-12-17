// What the app's routes call: one subscriptions service per server instance, built from the brand's
// source. Every read takes the request's rep scope (@kwikit/rep-scope) and returns only subscriptions
// whose `repDid` that scope may see. The source is asked for the scoped reps only, and its answer is
// filtered again, so a source bug can't leak another rep's customers.
//
// Read-only: there are no pause / resume / cancel methods until the upstream offers them and the client
// decides reps may use them (see SKILL.md).

import { BffError, log } from "@kwikit/bff-core";
import { assertInScope, type RepScope } from "@kwikit/rep-scope";
import { unavailableSubscriptionSource } from "./sources/unavailable";
import type { Subscription, SubscriptionSource, SubscriptionStatus } from "./types";

export interface SubscriptionsServiceDeps {
  // Omitted: the placeholder source (not live; the page stays hidden).
  source?: SubscriptionSource;
  now?: () => number;
}

export interface SubscriptionsStatus {
  // Which source is wired, and whether it's a live one.
  source: string;
  live: boolean;
  // Always false in this version: no write actions exist.
  actions: boolean;
}

export interface TeamOptions {
  // Include the rep's own subscriptions in the team list (default true: the usual "organisation report").
  includeSelf?: boolean;
}

export function createSubscriptionsService(deps: SubscriptionsServiceDeps = {}) {
  const source = deps.source ?? unavailableSubscriptionSource;
  const now = deps.now ?? Date.now;

  async function fetchFor(scope: RepScope, repDids: readonly string[], view: string): Promise<Subscription[]> {
    if (repDids.length === 0) return [];
    const allowed = new Set(repDids);
    const started = now();
    try {
      const rows = await source.listForReps(repDids);
      const visible = rows.filter((row) => allowed.has(row.repDid));
      const level = visible.length < rows.length ? "warn" : "info";
      log(level, "subscriptions.list", {
        repDid: scope.self,
        source: source.name,
        view,
        reps: repDids.length,
        count: visible.length,
        outOfScope: rows.length - visible.length,
        durationMs: now() - started,
      });
      return visible;
    } catch (err) {
      const code = err instanceof BffError ? err.code : "INTERNAL";
      log("error", "subscriptions.list", { repDid: scope.self, source: source.name, view, code, durationMs: now() - started });
      throw err instanceof BffError ? err : new BffError("INTERNAL", { upstream: source.name });
    }
  }

  // The signed-in rep's own subscriptions (they own it as a rep, not their customers'). Rep-scope "own".
  async function mine(scope: RepScope): Promise<Subscription[]> {
    const rows = await fetchFor(scope, [scope.self], "mine");
    return rows.filter((row) => row.owner.type === "rep" && row.owner.id === scope.self);
  }

  // Subscriptions across the rep's organisation: their downline reps and those reps' customers (per
  // the tree rule in rep-scope), plus the rep's own and their own customers unless includeSelf is false.
  // Throws when the downline can't be loaded: never an empty list instead.
  async function team(scope: RepScope, options: TeamOptions = {}): Promise<Subscription[]> {
    const downline = [...(await scope.downlineIds())];
    const repDids = options.includeSelf === false ? downline : [scope.self, ...downline];
    return fetchFor(scope, repDids, "team");
  }

  // One subscription, if the rep may see it (their own, or in their downline). NOT_FOUND when the
  // source has none; FORBIDDEN (logged by rep-scope) when it belongs to someone outside the scope.
  async function get(scope: RepScope, id: string): Promise<Subscription> {
    const key = id?.trim();
    if (!key) throw new BffError("BAD_REQUEST", { detail: "subscription id is required" });
    const sub = await source.get(key);
    if (!sub) throw new BffError("NOT_FOUND");
    await assertInScope(scope, sub.repDid, "downline");
    return sub;
  }

  // For GET /api/subscriptions/status: config only, no upstream call.
  function status(): SubscriptionsStatus {
    return { source: source.name, live: source.live, actions: false };
  }

  return { mine, team, get, status };
}

export type SubscriptionsService = ReturnType<typeof createSubscriptionsService>;

// Counts per status, for the summary tiles. Every status is present, zero when none.
export function countByStatus(rows: readonly Subscription[]): Record<SubscriptionStatus, number> {
  const counts: Record<SubscriptionStatus, number> = { active: 0, paused: 0, payment_failed: 0, cancelled: 0, unknown: 0 };
  for (const row of rows) counts[row.status]++;
  return counts;
}
