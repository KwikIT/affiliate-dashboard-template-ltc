// Is this webhook really from one of our stores? Checked on the raw body before anything is parsed
// or written. Ported from AVA's routes/webhooks.js, minus its "ingest anyway" path.

import { createHmac, timingSafeEqual } from "node:crypto";
import type { IntakeStore } from "./config";

export type HeaderReader = (name: string) => string | null | undefined;

export type Verification =
  | { ok: true; store: IntakeStore; via: "hmac" | "flow"; topic: string | null; webhookId: string | null }
  | { ok: false; reason: "unknown_shop" | "bad_signature" };

export interface VerifyOptions {
  // Shared bearer token for Shopify Flow's "Send HTTP request" action, which can't sign a body.
  // Unset (the default) means Flow posts are refused.
  flowToken?: string | null;
}

// The store comes from X-Shopify-Shop-Domain; the HMAC is then checked with *that* store's secret,
// so a header naming another store can't borrow its trust.
export function verifyWebhook(raw: string, header: HeaderReader, stores: IntakeStore[], options: VerifyOptions = {}): Verification {
  const domain = header("x-shopify-shop-domain")?.trim().toLowerCase();
  const store = domain ? stores.find((s) => s.shopDomain === domain) : undefined;
  if (!store) return { ok: false, reason: "unknown_shop" };

  const topic = header("x-shopify-topic")?.trim().toLowerCase() || null;
  const webhookId = header("x-shopify-webhook-id")?.trim() || null;
  if (hmacMatches(raw, header("x-shopify-hmac-sha256"), store.webhookSecret)) return { ok: true, store, via: "hmac", topic, webhookId };

  // Bearer header only: AVA also took ?token=, which ends up in access logs.
  const bearer = /^Bearer\s+(.+)$/i.exec(header("authorization")?.trim() ?? "")?.[1]?.trim();
  if (options.flowToken && bearer && safeEqual(bearer, options.flowToken)) return { ok: true, store, via: "flow", topic, webhookId };
  return { ok: false, reason: "bad_signature" };
}

// Shopify signs the exact bytes it sent: base64(HMAC-SHA256(secret, body)).
export function hmacMatches(raw: string, provided: string | null | undefined, secret: string): boolean {
  if (!provided || !secret) return false;
  const expected = createHmac("sha256", secret).update(raw, "utf8").digest("base64");
  return safeEqual(provided.trim(), expected);
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}
