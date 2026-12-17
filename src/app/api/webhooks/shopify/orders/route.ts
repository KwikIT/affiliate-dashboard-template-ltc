// POST /api/webhooks/shopify/orders — Shopify order webhooks for every configured store.
// Topics: orders/create, orders/updated, orders/cancelled, refunds/create (see the
// integrate-shopify-orders skill). Public: Shopify can't sign in, so the HMAC is the check.

import { after } from "next/server";
import { BffError, log } from "@kwikit/bff-core";
import { ordersIntake } from "@/server/bff/ordersIntake";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  // The exact bytes Shopify signed; parsing first would change them.
  const raw = await req.text();
  try {
    const result = await ordersIntake().handleWebhook(raw, (name) => req.headers.get(name));
    if (result.background) after(result.background);
    return Response.json(result.body, { status: result.status });
  } catch (err) {
    // Not configured (no store or no DATABASE_URL): 503, so Shopify keeps the event and retries.
    const code = err instanceof BffError ? err.code : "INTERNAL";
    log("error", "orders_intake.unavailable", { code });
    return Response.json({ ok: false, reason: "unavailable" }, { status: 503 });
  }
}
