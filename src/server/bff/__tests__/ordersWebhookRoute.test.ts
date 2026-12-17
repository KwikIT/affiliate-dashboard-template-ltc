// POST /api/webhooks/shopify/orders, end to end through the app's wiring (env config, Drizzle store), with
// the database swapped for an in-process Postgres. An unverified request is answered 401 and writes nothing.
import { createHmac } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { shopifyOrders, shopifyStoreSecrets, shopifySyncCursors, shopifySyncFailures } from "@kwikit/shopify-orders-intake/drizzle";

const database = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/server/db", () => ({ db: () => database.current }));

const SHOP = "brand-a.myshopify.com";
const SECRET = "test-webhook-secret";
const URL = "http://localhost/api/webhooks/shopify/orders";

type Db = { select: () => { from: (t: unknown) => Promise<unknown[]> } };
let POST: (req: Request) => Promise<Response>;

beforeAll(async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { pushSchema } = await import("drizzle-kit/api");
  const db = drizzle(new PGlite());
  const log = console.log;
  console.log = () => {};
  try {
    await (await pushSchema({ shopifyOrders, shopifySyncCursors, shopifySyncFailures, shopifyStoreSecrets }, db as never)).apply();
  } finally {
    console.log = log;
  }
  database.current = db;

  // One store from env, no encrypted secrets, no ByDesign, Flow off.
  for (const [name, value] of Object.entries({
    SHOPIFY_SHOP_DOMAIN: SHOP, SHOPIFY_ADMIN_ACCESS_TOKEN: "test-token", SHOPIFY_API_VERSION: "2026-07", SHOPIFY_WEBHOOK_SECRET: SECRET,
    SHOPIFY_STORES: "", SHOPIFY_SECRETS_KEY: "", SHOPIFY_FLOW_TOKEN: "", BYDESIGN_API_BASE_URL: "",
  })) vi.stubEnv(name, value);
  ({ POST } = await import("@/app/api/webhooks/shopify/orders/route"));
});

afterEach(() => vi.restoreAllMocks());
afterAll(() => vi.unstubAllEnvs());

const sign = (body: string, secret = SECRET) => createHmac("sha256", secret).update(body, "utf8").digest("base64");
const BODY = JSON.stringify({ id: 5001 });

function post(headers: Record<string, string>, body = BODY) {
  return POST(new Request(URL, { method: "POST", headers: { "Content-Type": "application/json", "X-Shopify-Topic": "orders/create", ...headers }, body }));
}

// Shopify answers that the order doesn't exist, so even a verified request writes nothing.
function watchShopify() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ data: { order: null } }));
}

async function rowCount() {
  const db = database.current as Db;
  return (await db.select().from(shopifyOrders)).length + (await db.select().from(shopifySyncFailures)).length;
}

describe("POST /api/webhooks/shopify/orders", () => {
  it.each([
    ["no HMAC", { "X-Shopify-Shop-Domain": SHOP }, BODY],
    ["a wrong HMAC", { "X-Shopify-Shop-Domain": SHOP, "X-Shopify-Hmac-Sha256": sign(BODY, "not-the-secret") }, BODY],
    ["a body changed after signing", { "X-Shopify-Shop-Domain": SHOP, "X-Shopify-Hmac-Sha256": sign(BODY) }, JSON.stringify({ id: 5002 })],
    ["an unknown shop", { "X-Shopify-Shop-Domain": "evil.myshopify.com", "X-Shopify-Hmac-Sha256": sign(BODY) }, BODY],
    ["a Flow bearer token while Flow is off", { "X-Shopify-Shop-Domain": SHOP, Authorization: "Bearer anything" }, BODY],
  ])("answers 401 to %s, without calling Shopify or writing", async (_case, headers, body) => {
    const fetch = watchShopify();
    const res = await post(headers, body);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ ok: false });
    expect(fetch).not.toHaveBeenCalled();
    expect(await rowCount()).toBe(0);
  });

  it("lets a correctly signed request through to Shopify (the control for the cases above)", async () => {
    const fetch = watchShopify();
    const res = await post({ "X-Shopify-Shop-Domain": SHOP, "X-Shopify-Hmac-Sha256": sign(BODY) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, reason: "order_not_found", shopifyOrderId: "5001" });
    expect(fetch).toHaveBeenCalledOnce();
    expect(String(fetch.mock.calls[0][0])).toBe(`https://${SHOP}/admin/api/2026-07/graphql.json`);
    expect(await rowCount()).toBe(0);
  });
});
