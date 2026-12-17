import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { createSharedState } from "@kwikit/shared-state";
import type { ByDesignClient, Commissions, RepInfo, VolumeEntry } from "@kwikit/bydesign-client";
import { createGenealogy, type DownlineSourceRow } from "@kwikit/bydesign-client/genealogy";
import { scopeConfig, scopeFor } from "@kwikit/rep-scope";
import * as schema from "../drizzle/schema";
import { createDrizzleSyncStore } from "../drizzle/store";
import type { JobContext } from "../runner";

// The migration SQL drizzle-kit generates for the schema (what `npm run db:generate` writes), from an empty DB.
let generated: Promise<string[]> | undefined;
export function migrationSql(): Promise<string[]> {
  generated ??= import("drizzle-kit/api").then(({ generateDrizzleJson, generateMigration }) =>
    generateMigration(generateDrizzleJson({}), generateDrizzleJson({ ...schema })));
  return generated;
}

// A fresh Postgres (PGlite) migrated to the current schema.
export async function freshDb() {
  const client = new PGlite();
  for (const statement of await migrationSql()) await client.exec(statement);
  const db = drizzle(client);
  return { db, client, store: createDrizzleSyncStore(db) };
}

export function ctxFor(store: ReturnType<typeof createDrizzleSyncStore>, overrides: Partial<JobContext> = {}): JobContext {
  return { runId: 1, mode: "full", store, signal: new AbortController().signal, throttle: async () => {}, ...overrides };
}

export function memoryState() {
  return createSharedState();
}

// A's downline: B1, B2 (direct), B3 under B1. C has its own downline (C1).
export const TREE: Record<string, DownlineSourceRow[]> = {
  A: [
    { RepDID: "B1", RepName: "One, B", ParentRepDID: "A" },
    { RepDID: "B2", RepName: "Two, B", ParentRepDID: "A" },
    { RepDID: "B3", RepName: "Three, B", ParentRepDID: "B1" },
  ],
  C: [{ RepDID: "C1", RepName: "One, C", ParentRepDID: "C" }],
  ROOT: [
    { RepDID: "A", RepName: "Rep, A" }, { RepDID: "B1", RepName: "One, B" }, { RepDID: "B2", RepName: "Two, B" },
    { RepDID: "B3", RepName: "Three, B" }, { RepDID: "C", RepName: "Rep, C" }, { RepDID: "C1", RepName: "One, C" },
  ],
};

export function genealogy(tree = TREE) {
  return createGenealogy({ source: async (repDid) => tree[repDid] ?? [], cacheTtlMs: 0 });
}

export function scopeOf(repDid: string, admins = "") {
  return scopeFor(repDid, { genealogy: genealogy(), config: scopeConfig({ REP_SCOPE_ADMIN_REP_DIDS: admins }) });
}

// Values chosen to catch any rounding, summing or float noise on the way to the database.
export function volumeReport(repDid: string): VolumeEntry[] {
  const seed = repDid.length;
  return [
    {
      volumeTypeId: 1, description: "Weekly Volume", planType: "Weekly", periodStart: "2026-11-21T00:00:00", periodEnd: "2026-11-27T00:00:00",
      volumes: [{ column: "Volume1", label: "CV", value: 1234.5678 + seed }, { column: "Volume2", label: "QV", value: 0.1 }],
    },
    {
      volumeTypeId: 1, description: "Weekly Volume", planType: "Weekly", periodStart: "2026-11-28T00:00:00", periodEnd: "2026-12-04T00:00:00",
      volumes: [{ column: "Volume1", label: "CV", value: -15.25 }, { column: "Volume2", label: "QV", value: 0 }],
    },
    {
      volumeTypeId: 2, description: "Monthly Volume", planType: "Monthly", periodStart: "2026-10-01T00:00:00", periodEnd: "2026-10-31T00:00:00",
      volumes: [{ column: "Volume1", label: "CV", value: 99999999.99 }],
    },
  ];
}

export function commissions(): Commissions {
  return {
    bonusRuns: [
      { bonusRunId: 812, description: "Weekly 11/21/2026 - 11/27/2026", periodStart: "2026-11-21", periodEnd: "2026-11-27", paidDate: "2026-12-01", checkNumber: null, status: "Paid", amount: 210.33, totalEarned: 410.1, currencyCode: "USD", isOfficial: true, isProjected: false },
      { bonusRunId: -2, description: "Current week", periodStart: null, periodEnd: null, paidDate: null, checkNumber: null, status: null, amount: 12.5, totalEarned: null, currencyCode: "USD", isOfficial: false, isProjected: true },
    ],
    bonusTypes: [
      { bonusRunId: 812, description: "Team Commissions", amount: 150.03, totalEarned: null, currencyCode: "USD" },
      { bonusRunId: 812, description: "Team Commissions", amount: 60.3, totalEarned: null, currencyCode: "USD" },
      { bonusRunId: null, description: "Lifetime", amount: 9000.01, totalEarned: null, currencyCode: "USD" },
    ],
  };
}

export function repInfo(repDid: string): RepInfo {
  return {
    RepID: 1, RepDID: repDid, FirstName: "First", LastName: `Last ${repDid}`, Email: `${repDid}@example.com`, BillCountry: "US",
    SponsorRepDID: "A", SponsorRepCount: 0, RankTypeID: 20, RepStatusTypeID: 1, RepStatusType: "Active", UplineRepDID: "A",
    JoinDate: "2026-08-13T00:00:00", RepTypeID: 1, RenewalDate: "8/13/2027 12:00:00 AM", DefaultLocaleID: 1, PreferredCulture: 1,
    HasTaxID: true, RepEntityType: "Individual", LinkedCustomerDID: "",
  };
}

// A fake ByDesign client answering from the fixtures above, counting calls; `fail` makes a rep's calls throw.
export function fakeClient(fail: Set<string> = new Set()) {
  const calls: string[] = [];
  const guard = (repDid: string, what: string) => {
    calls.push(`${what}:${repDid}`);
    if (fail.has(repDid)) throw Object.assign(new Error("down"), {});
  };
  const client = {
    async getRepInfo(repDid: string) { guard(repDid, "info"); return repInfo(repDid); },
    async getVolumeReport(repDid: string) { guard(repDid, "volume"); return volumeReport(repDid); },
    async getCommissions(repDid: string) { guard(repDid, "commissions"); return commissions(); },
    async getIntegrationReferences({ referenceId }: { referenceId?: string }) {
      calls.push(`ref:${referenceId}`);
      return referenceId === "#1001" ? [{ id: 1, orderId: 555001, referenceId: "#1001" }] : [];
    },
  } satisfies Partial<ByDesignClient>;
  return { client, calls };
}
