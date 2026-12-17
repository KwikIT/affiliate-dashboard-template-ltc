// Tripwire for rep scope (packages/rep-scope/SKILL.md, "Adding a new rep-keyed table").
// Fails when app code touches a rep-keyed table without importing rep-scope, or reads the RepDID straight
// off the session instead of through requestScope (src/server/scope.ts). Coarse on purpose: it catches
// the forgotten route. When it fires, scope the code; add to an allow list only with a reason.

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { findUnscopedFiles, type SourceFile } from "@kwikit/rep-scope";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..", "..");

// App source (routes, pages, loaders, server actions), tests excluded.
function appFiles(): SourceFile[] {
  return (readdirSync(join(ROOT, "src"), { recursive: true }) as string[])
    .filter((path) => /\.(ts|tsx)$/.test(path) && !/(^|\/)__tests__\//.test(path))
    .map((path) => {
      const full = join(ROOT, "src", path);
      return { path: relative(ROOT, full).split("\\").join("/"), source: readFileSync(full, "utf8") };
    });
}

// Tables keyed by a RepDID, as the code names them. Add new ones here.
const REP_KEYED_TABLES = ["shopifyOrders", "syncReps", "syncDownline", "syncVolumes", "syncRanks", "syncCommissions", "syncOrderLinks", "newuBinaryLegs", "newuSubscriptionOrders", "newuActiveSubscriptions"];

// Code that touches those tables for every rep, with no session.
const NO_SESSION = [
  "src/server/bff/ordersIntake.ts", // Shopify webhook and re-sync: writes orders, never reads them for a rep
  "src/server/sync/index.ts", // nightly ByDesign sync: writes the local copy for all reps
  "src/server/sync/binaryLegs.ts", // nightly binary legs job: writes every rep's leg
  "src/server/sync/subscriptions.ts", // nightly autoship jobs: write every rep's rows
  "src/server/sync/schema.ts", // the table definition itself
];

// Files that may read session.repDid directly.
const SESSION_REP_DID_ALLOWED = [
  "src/server/bff/loaders/rep.ts", // display-name fallback only, never a query
];

describe("rep scope tripwire", () => {
  const files = appFiles();

  it("finds the app source", () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files.some((f) => f.path === "src/server/scope.ts")).toBe(true);
  });

  it("every file that touches a rep-keyed table goes through rep-scope", () => {
    expect(findUnscopedFiles(files, { tables: REP_KEYED_TABLES, allow: NO_SESSION })).toEqual([]);
  });

  it("nothing reads the RepDID straight off the session", () => {
    const direct = files
      .filter((f) => !SESSION_REP_DID_ALLOWED.includes(f.path))
      .filter((f) => /\b(session|sessionUser)\.repDid\b/.test(f.source))
      .map((f) => f.path);
    expect(direct).toEqual([]);
  });

  it("the allow lists point at real files", () => {
    for (const path of [...NO_SESSION, ...SESSION_REP_DID_ALLOWED]) expect(files.map((f) => f.path)).toContain(path);
  });
});
