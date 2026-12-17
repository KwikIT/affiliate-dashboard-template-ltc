import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { sql } from "drizzle-orm";
import { jsonb, pgTable, serial, text } from "drizzle-orm/pg-core";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_ATTRIBUTE_NAMES as NAMES } from "../config";
import { placedForMeWhere, placedForOthersWhere } from "../drizzle";
import { withOboAttribution, type AttributingStore, type OboAttributionOptions, type OboOrderLike, type RepAttribution } from "../intake";
import { OBO_REP_SOURCE } from "../orders";
import { failingDownline, scope, testDownline } from "./helpers";

const WALLETS: Record<string, string> = { "uuid-r2": "R2", "uuid-x1": "X1" };

function oboOrder(id: string, payer: string, uuid: string | null, extra: { name: string; value: string }[] = []): OboOrderLike {
  const attrs = [
    { name: NAMES.type, value: "obo" },
    { name: NAMES.payerRepDid, value: payer },
    { name: NAMES.recipientName, value: "Wei Li" },
    ...(uuid ? [{ name: NAMES.recipientUuid, value: uuid }] : []),
    ...extra,
  ];
  return { shopifyOrderId: id, noteAttributes: attrs };
}

// The intake's own attribution: the buyer's apex.rep_id, i.e. the payer on an OBO order.
const BUYER = (repDid: string): RepAttribution & { sponsorRepDid: string | null } => ({ repDid, repSource: "customer_metafield:apex.rep_id", sponsorRepDid: "SP" });

function recording(options: Partial<OboAttributionOptions> = {}) {
  const written: { order: OboOrderLike; attribution: RepAttribution }[] = [];
  const inner: AttributingStore & { other(): string } = {
    async upsertOrder(order, attribution) {
      written.push({ order, attribution });
      return true;
    },
    other: () => "kept",
  };
  const store = withOboAttribution(inner, {
    names: NAMES,
    downline: testDownline().genealogy,
    resolveRecipientRepDid: async (uuid) => WALLETS[uuid] ?? null,
    ...options,
  });
  return { store, written };
}

describe("withOboAttribution", () => {
  it("credits an allowed OBO order to the recipient and keeps the rest of the attribution", async () => {
    const { store, written } = recording();
    await store.upsertOrder(oboOrder("1", "PAYER", "uuid-r2"), BUYER("PAYER"));
    expect(written[0].attribution).toEqual({ repDid: "R2", repSource: OBO_REP_SOURCE, sponsorRepDid: "SP" });
  });

  it("leaves non-OBO and EBO orders to the intake", async () => {
    const { store, written } = recording();
    await store.upsertOrder({ noteAttributes: [] }, BUYER("A"));
    await store.upsertOrder({ noteAttributes: [{ name: NAMES.type, value: "ebo" }, { name: NAMES.payerRepDid, value: "A" }, { name: NAMES.sponsorId, value: "S" }] }, BUYER("A"));
    expect(written.map((w) => w.attribution.repDid)).toEqual(["A", "A"]);
  });

  it.each([
    ["outside the downline", oboOrder("2", "PAYER", "uuid-x1")],
    ["unlinked wallet", oboOrder("3", "PAYER", "uuid-unknown")],
    ["missing recipient", oboOrder("4", "PAYER", null)],
    ["conflicting payer", oboOrder("5", "PAYER", "uuid-r2", [{ name: NAMES.payerRepDid, value: "OTHER" }])],
  ])("gives no rep when OBO isn't allowed (%s), never the payer", async (_case, order) => {
    const { store, written } = recording();
    await store.upsertOrder(order, BUYER("PAYER"));
    expect(written[0].attribution).toMatchObject({ repDid: null, repSource: null, sponsorRepDid: "SP" });
  });

  it("gives no rep without a wallet lookup, and never calls ByDesign for it", async () => {
    const source = vi.fn(async () => null);
    const { store, written } = recording({ resolveRecipientRepDid: undefined, downline: { findDownlineMember: source } });
    await store.upsertOrder(oboOrder("6", "PAYER", "uuid-r2"), BUYER("PAYER"));
    expect(written[0].attribution).toMatchObject({ repDid: null, repSource: null });
    expect(source).not.toHaveBeenCalled();
  });

  it("throws (so the webhook retries) when ByDesign or the wallet lookup is down, and writes nothing", async () => {
    const down = recording({ downline: failingDownline() });
    await expect(down.store.upsertOrder(oboOrder("7", "PAYER", "uuid-r2"), BUYER("PAYER"))).rejects.toThrow();
    const wallet = recording({ resolveRecipientRepDid: async () => { throw new Error("wallet down"); } });
    await expect(wallet.store.upsertOrder(oboOrder("8", "PAYER", "uuid-r2"), BUYER("PAYER"))).rejects.toThrow();
    expect([...down.written, ...wallet.written]).toEqual([]);
  });

  it("keeps the store's other methods", () => {
    expect(recording().store.other()).toBe("kept");
  });

  it("respects the direct-only rule", async () => {
    const { store, written } = recording({ treeRule: "direct", resolveRecipientRepDid: async () => "R3" });
    await store.upsertOrder(oboOrder("9", "PAYER", "uuid-r3"), BUYER("PAYER"));
    expect(written[0].attribution.repDid).toBeNull();
  });
});

// Orders shaped like the intake's shopify_orders (only the columns the listings use).
const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  repDid: text("rep_did"),
  repSource: text("rep_source"),
  noteAttributes: jsonb("note_attributes").$type<{ name: string; value: string }[]>().notNull(),
});
const columns = { rep: orders.repDid, repSource: orders.repSource, noteAttributes: orders.noteAttributes };

describe("the two listings on a real Postgres, after ingest", () => {
  let db: ReturnType<typeof drizzle>;

  beforeAll(async () => {
    db = drizzle(new PGlite());
    await db.execute(sql`create table orders (id serial primary key, name text not null, rep_did text, rep_source text, note_attributes jsonb not null)`);
    const sink: AttributingStore = {
      async upsertOrder(order, attribution) {
        await db.insert(orders).values({ name: order.shopifyOrderId!, repDid: attribution.repDid, repSource: attribution.repSource, noteAttributes: [...order.noteAttributes] as { name: string; value: string }[] });
        return true;
      },
    };
    const ingest = withOboAttribution(sink, { names: NAMES, downline: testDownline().genealogy, resolveRecipientRepDid: async (uuid) => WALLETS[uuid] ?? null });
    await ingest.upsertOrder({ shopifyOrderId: "payer-own", noteAttributes: [] }, BUYER("PAYER"));
    await ingest.upsertOrder(oboOrder("payer-for-r2", "PAYER", "uuid-r2"), BUYER("PAYER"));
    await ingest.upsertOrder(oboOrder("payer-for-x1-refused", "PAYER", "uuid-x1"), BUYER("PAYER"));
    await ingest.upsertOrder({ shopifyOrderId: "r2-own", noteAttributes: [] }, BUYER("R2"));
    await ingest.upsertOrder({ shopifyOrderId: "x1-own", noteAttributes: [] }, BUYER("X1"));
  });

  async function names(where: ReturnType<typeof placedForMeWhere>) {
    return (await db.select({ name: orders.name }).from(orders).where(where)).map((r) => r.name).sort();
  }

  it("placed for others: every order the rep paid for someone else, refused ones included", async () => {
    expect(await names(placedForOthersWhere(scope("PAYER"), NAMES, columns))).toEqual(["payer-for-r2", "payer-for-x1-refused"]);
    expect(await names(placedForOthersWhere(scope("R2"), NAMES, columns))).toEqual([]);
  });

  it("placed for me: only allowed OBO orders credited to the recipient, not their own orders", async () => {
    expect(await names(placedForMeWhere(scope("R2"), columns))).toEqual(["payer-for-r2"]);
    expect(await names(placedForMeWhere(scope("X1"), columns))).toEqual([]);
    expect(await names(placedForMeWhere(scope("PAYER"), columns))).toEqual([]);
  });
});
