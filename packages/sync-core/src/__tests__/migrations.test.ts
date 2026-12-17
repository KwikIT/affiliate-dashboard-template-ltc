import { describe, expect, it } from "vitest";
import { freshDb, migrationSql } from "./helpers";

describe("schema migrations", () => {
  it("generates migration SQL for every sync table", async () => {
    const sql = (await migrationSql()).join("\n");
    for (const table of ["sync_runs", "sync_reps", "sync_downline", "sync_periods", "sync_volumes", "sync_ranks", "sync_commissions", "sync_order_links", "sync_drift"]) {
      expect(sql).toContain(`CREATE TABLE "${table}"`);
    }
  });

  it("a fresh database migrates to the current schema in one pass", async () => {
    const { client } = await freshDb();
    const { rows } = await client.query<{ table_name: string }>("select table_name from information_schema.tables where table_schema = 'public' order by 1");
    expect(rows.map((row) => row.table_name)).toEqual([
      "sync_commissions", "sync_downline", "sync_drift", "sync_order_links", "sync_periods", "sync_ranks", "sync_reps", "sync_runs", "sync_volumes",
    ]);
  });

  it("keys periods on ByDesign identifiers, not dates", async () => {
    const sql = (await migrationSql()).join("\n");
    expect(sql).toMatch(/"period_key" text PRIMARY KEY/);
    expect(sql).not.toMatch(/"period_(start|end)" (date|timestamp)/);
  });
});
