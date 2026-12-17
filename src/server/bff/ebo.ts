// NEWU's wiring for @kwikit/ebo (enroll on behalf). POST /api/obo/enroll-link uses these.
//
// Client answers (Rron, 2026-12-03):
// - Sponsor: anyone in the acting rep's downline (REP_SCOPE_TREE_RULE=any), never a rep whose status is
//   Call Customer Service, Pre-cancellation or Suspended (REP_BLOCKED_STATUSES).
// - Target: today the enrollment app, https://enroll.newulife.com/?market=<ISO2>&repId=<sponsor>
//   (ENROLLMENT_BASE_URL + ENROLLMENT_LINK_STYLE=enroll-app). Enrollment moves to Shopify market by market:
//   set ENROLLMENT_BASE_URL_<CC> to that market's store page and it gets the store contract instead.
// - Duplicate email: one person must not hold both a customer and a distributor account. An email that
//   already has a store account is refused with "log in instead" (as on AVA).

import { BffError, log } from "@kwikit/bff-core";
import { cnFormatter, eboConfig, formatterRegistry, type EboConfig, type FormatterRegistry, type SponsorStatusCheck } from "@kwikit/ebo";
import { createShopifyAdminClient, searchValue, type ShopifyAdminClient } from "@kwikit/shopify-admin-client";
import { intakeStoresFromEnv, type IntakeStore } from "@kwikit/shopify-orders-intake";
import { byDesignClient } from "./bydesign/client";
import { blockedRepStatuses, repFacts } from "./bydesign/repFacts";

// Null when ENROLLMENT_BASE_URL is unset: the route answers 503 not configured.
// There is no admin enrollBaseUrl setting in this app yet; when there is, pass it here.
// A malformed URL or link style throws instead of sending reps to a broken page.
export function newuEboConfig(): EboConfig | null {
  try {
    return eboConfig();
  } catch (err) {
    throw new BffError("NOT_CONFIGURED", { upstream: "ebo", detail: err instanceof Error ? err.message : "invalid EBO config" });
  }
}

// The markets NEWU reps enroll customers in. Others use the package's default formatter.
export const newuEboFormatters: FormatterRegistry = formatterRegistry([cnFormatter]);

// The sponsor's status from BD01. Null (unknown rep) is refused by authorizeEbo.
export function newuSponsorStatus(): SponsorStatusCheck | null {
  const blockedStatuses = blockedRepStatuses();
  if (!blockedStatuses.length) return null;
  return {
    blockedStatuses,
    statusOf: async (repDid) => (await repFacts(byDesignClient(), repDid))?.status ?? null,
  };
}

const clients = new Map<string, ShopifyAdminClient>();

// True when the market's store already has a customer with this email. The store is SHOPIFY_STORES' key
// equal to the market (e.g. "us", "my"), else the only configured store. No store for the market: the check
// is skipped and logged (the enrollment app runs its own duplicate check). Throws when Shopify is down.
export async function newuEmailHasAccount(email: string, market: string): Promise<boolean> {
  let stores: IntakeStore[];
  try {
    stores = intakeStoresFromEnv();
  } catch (err) {
    throw new BffError("NOT_CONFIGURED", { upstream: "shopify", detail: err instanceof Error ? err.message : "invalid Shopify config" });
  }
  const store = stores.find((s) => s.key === market.toLowerCase()) ?? (stores.length === 1 ? stores[0] : undefined);
  if (!store) {
    log("warn", "ebo.email_check_skipped", { market, reason: "no store for market" });
    return false;
  }
  let client = clients.get(store.key);
  if (!client) {
    client = createShopifyAdminClient(store);
    clients.set(store.key, client);
  }
  const data = await client.query<{ customers: { nodes: { id: string }[] } }>(
    "query EboEmailTaken($q: String!) { customers(first: 1, query: $q) { nodes { id } } }",
    { q: `email:${searchValue(email.trim().toLowerCase())}` },
  );
  return data.customers.nodes.length > 0;
}
