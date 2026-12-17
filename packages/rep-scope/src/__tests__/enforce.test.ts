import { describe, expect, it } from "vitest";
import { findUnscopedFiles } from "../enforce";

const files = [
  { path: "src/app/api/orders/route.ts", source: `import { ownOrders } from "@kwikit/rep-scope";\nimport { scopeWhere } from "@kwikit/rep-scope/drizzle";\ndb.select().from(shopifyOrders)` },
  { path: "src/app/api/report/route.ts", source: `import { shopifyOrders } from "x";\ndb.select().from(shopifyOrders).where(eq(shopifyOrders.repDid, id))` },
  { path: "src/server/sync.ts", source: `db.insert(shopifyOrders)` },
  { path: "src/app/api/health/route.ts", source: `return Response.json({ ok: true })` },
  { path: "src/app/api/other/route.ts", source: `const shopifyOrdersCount = 1` },
];

describe("findUnscopedFiles", () => {
  it("flags files that touch a rep-keyed table without importing rep-scope", () => {
    expect(findUnscopedFiles(files, { tables: ["shopifyOrders"], allow: ["server/sync.ts"] })).toEqual(["src/app/api/report/route.ts"]);
  });

  it("flags allowed files too when they're not on the list", () => {
    expect(findUnscopedFiles(files, { tables: ["shopifyOrders"] })).toEqual(["src/app/api/report/route.ts", "src/server/sync.ts"]);
  });

  it("needs a table", () => {
    expect(() => findUnscopedFiles(files, { tables: [] })).toThrow();
  });
});
