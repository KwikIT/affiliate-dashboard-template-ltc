import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { and, eq, sql } from "drizzle-orm";
import { jsonb, pgTable, serial, text } from "drizzle-orm/pg-core";
import { beforeAll, describe, expect, it } from "vitest";
import { scopeWhere } from "../drizzle";
import { downlineOrders, ownOrders, placedForOthers, referredOrders, type ScopePredicate } from "../predicates";
import { config, flatGenealogy, scopeOf } from "./helpers";
import { scopeFor } from "../scope";

// A rep-keyed table shaped like the intake's shopify_orders (only the columns scope uses).
const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  status: text("status").notNull(),
  repDid: text("rep_did"),
  sponsorRepDid: text("sponsor_rep_did"),
  noteAttributes: jsonb("note_attributes").$type<{ name: string; value: string }[]>().notNull(),
});
const columns = { rep: orders.repDid, sponsor: orders.sponsorRepDid, noteAttributes: orders.noteAttributes };
const payer = (repDid: string) => [{ name: "__obo_payer_rep_did", value: repDid }, { name: "__netfi_obo_type", value: "obo" }];

const ROWS = [
  { name: "a-own", status: "paid", repDid: "A", sponsorRepDid: null, noteAttributes: [] },
  { name: "a-own-refunded", status: "refunded", repDid: "A", sponsorRepDid: null, noteAttributes: [] },
  { name: "a-referred", status: "paid", repDid: null, sponsorRepDid: "A", noteAttributes: [] },
  { name: "a-for-b2", status: "paid", repDid: "B2", sponsorRepDid: null, noteAttributes: payer("A") },
  { name: "b1-own", status: "paid", repDid: "B1", sponsorRepDid: null, noteAttributes: [] },
  { name: "b3-own", status: "paid", repDid: "B3", sponsorRepDid: "B1", noteAttributes: [] },
  { name: "c-own", status: "paid", repDid: "C", sponsorRepDid: null, noteAttributes: [] },
  { name: "c1-for-a", status: "paid", repDid: "A2", sponsorRepDid: "C", noteAttributes: payer("C") },
];

let db: ReturnType<typeof drizzle>;

beforeAll(async () => {
  db = drizzle(new PGlite());
  await db.execute(sql`create table orders (id serial primary key, name text not null, status text not null, rep_did text, sponsor_rep_did text, note_attributes jsonb not null)`);
  await db.insert(orders).values(ROWS);
});

async function names(predicate: ScopePredicate, extra?: ReturnType<typeof eq>) {
  const where = extra ? and(scopeWhere(predicate, columns), extra) : scopeWhere(predicate, columns);
  const rows = await db.select({ name: orders.name }).from(orders).where(where);
  return rows.map((row) => row.name).sort();
}

describe("predicates on a real Postgres", () => {
  it("own orders", async () => {
    expect(await names(ownOrders(scopeOf("A")))).toEqual(["a-own", "a-own-refunded"]);
  });

  it("referred orders", async () => {
    expect(await names(referredOrders(scopeOf("A")))).toEqual(["a-referred"]);
  });

  it("orders placed for others", async () => {
    expect(await names(placedForOthers(scopeOf("A")))).toEqual(["a-for-b2"]);
    expect(await names(placedForOthers(scopeOf("A"), "__custom_payer"))).toEqual([]);
  });

  it("downline orders, per the tree rule", async () => {
    expect(await names(await downlineOrders(scopeOf("A")))).toEqual(["a-for-b2", "b1-own", "b3-own"]);
    expect(await names(await downlineOrders(scopeOf("A", { REP_SCOPE_TREE_RULE: "direct" })))).toEqual(["a-for-b2", "b1-own"]);
  });

  it("an empty downline matches nothing", async () => {
    const empty = scopeFor("A", { genealogy: flatGenealogy().genealogy, config: config({ REP_SCOPE_TREE_RULE: "direct" }) });
    const predicate = await downlineOrders(empty);
    expect(predicate.kind).toBe("none");
    expect(await names(predicate)).toEqual([]);
  });

  it("composes with the route's own filters", async () => {
    expect(await names(ownOrders(scopeOf("A")), eq(orders.status, "paid"))).toEqual(["a-own"]);
  });

  it("rep A's predicates never return rep C's rows, and the other way round", async () => {
    const shapes = [ownOrders, referredOrders, (s: ReturnType<typeof scopeOf>) => placedForOthers(s)];
    for (const shape of shapes) {
      const forA = await names(shape(scopeOf("A")));
      const forC = await names(shape(scopeOf("C")));
      expect(forA.filter((name) => forC.includes(name))).toEqual([]);
      expect(forA.some((name) => name.startsWith("c"))).toBe(false);
    }
  });

  it("throws when a column isn't mapped, instead of dropping the filter", () => {
    expect(() => scopeWhere(referredOrders(scopeOf("A")), { rep: orders.repDid })).toThrow(/sponsor/);
  });
});
