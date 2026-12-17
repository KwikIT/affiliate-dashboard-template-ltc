// The intake: verified webhooks and an admin-triggered re-sync, both storing orders the same way.
//
//   webhook ─ verify (HMAC of the store it names) ─ order id ─┐
//   re-sync ─ one Admin API page, cursor saved after it ──────┼─ Admin API read ─ attribute ─ upsert
//   retry ─── orders an earlier page couldn't store ──────────┘  └─ volume (after the response) ─ setVolume

import { BffError, log } from "@kwikit/bff-core";
import { legacyId, toGid, type ShopifyAdminClient } from "@kwikit/shopify-admin-client";
import { attributeOrder } from "./attribution";
import type { AttributionConfig, IntakeStore } from "./config";
import { mapAdminOrder, metafieldRefsFor, orderFields, type AdminOrderNode, type IntakeOrder, type MetafieldRef } from "./order";
import type { OrderStore } from "./store";
import { verifyWebhook, type HeaderReader } from "./verify";
import { volumeInput, type VolumeResolver } from "./volume";

// Topics to subscribe each store to. Anything else is acknowledged and ignored.
export const ORDER_TOPICS = ["orders/create", "orders/updated", "orders/cancelled", "refunds/create"] as const;

const DEFAULT_PAGE_SIZE = 10;

export interface OrdersIntakeOptions {
  // A list, or a function that resolves it per call: intakeStores({ secrets }) when tokens and webhook
  // secrets are stored encrypted, so a change applies without a restart.
  stores: IntakeStore[] | (() => Promise<IntakeStore[]>);
  adminClientFor: (store: IntakeStore) => ShopifyAdminClient;
  store: OrderStore;
  attribution: AttributionConfig;
  // byDesignVolume(). Without one, orders are stored with no volume.
  volume?: VolumeResolver;
  // Extra order metafields to read and store, as "namespace.key". Never a source of volume.
  orderMetafields?: string[];
  flowToken?: string | null;
  pageSize?: number;
}

export interface WebhookResult {
  status: number;
  body: { ok: boolean; reason?: string; shopifyOrderId?: string };
  // Volume lookup to run after responding (Shopify waits 5 s at most). Next: after(background).
  background?: () => Promise<void>;
}

export interface SyncPageResult {
  ingested: number;
  // Recorded for retryFailedOrders; the cursor still moves on.
  failed: number;
  hasMore: boolean;
  cursor: string | null;
}

export interface RetryResult {
  retried: number;
  // Still failing, kept for the next run.
  failed: number;
}

export function createOrdersIntake(options: OrdersIntakeOptions) {
  const refs: MetafieldRef[] = [
    ...metafieldRefsFor([...options.attribution.rep, ...(options.attribution.sponsor ?? [])]),
    ...(options.orderMetafields ?? []).map((spec) => {
      const [namespace, key] = spec.split(".");
      return { owner: "order" as const, namespace, key };
    }),
  ];
  const fields = orderFields(refs);
  const ORDER_QUERY = `query IntakeOrder($id: ID!) { order(id: $id) { ${fields} } }`;
  const PAGE_QUERY = `query IntakeOrders($first: Int!, $after: String, $query: String) {
    orders(first: $first, after: $after, query: $query, sortKey: CREATED_AT) { pageInfo { hasNextPage endCursor } nodes { ${fields} } } }`;

  const loadStores = typeof options.stores === "function" ? options.stores : async () => options.stores as IntakeStore[];
  const storeByKey = async (key: string) => {
    const found = (await loadStores()).find((s) => s.key === key || s.shopDomain === key);
    if (!found) throw new BffError("BAD_REQUEST", { upstream: "shopify", detail: `unknown store ${key}` });
    return found;
  };

  async function save(store: IntakeStore, node: AdminOrderNode): Promise<IntakeOrder> {
    const order = mapAdminOrder(store.shopDomain, node, refs);
    const attribution = await attributeOrder(order, options.attribution);
    const written = await options.store.upsertOrder(order, attribution);
    log("info", "orders_intake.ingested", {
      store: store.key, shopifyOrderId: order.shopifyOrderId, status: order.status, attributed: Boolean(attribution.repDid), written,
    });
    return order;
  }

  // Looks the volume up and stores it. Errors are logged, never thrown: the re-sync retries.
  async function attachVolume(order: IntakeOrder): Promise<void> {
    if (!options.volume) return;
    try {
      const volume = await options.volume(volumeInput(order));
      if (volume) await options.store.setVolume(order.shopDomain, order.shopifyOrderId, volume);
      log("info", "orders_intake.volume", { shopifyOrderId: order.shopifyOrderId, source: volume?.source ?? "none" });
    } catch (err) {
      log("warn", "orders_intake.volume_failed", { shopifyOrderId: order.shopifyOrderId, code: err instanceof BffError ? err.code : "INTERNAL" });
    }
  }

  async function readAndSave(store: IntakeStore, shopifyOrderId: string): Promise<IntakeOrder | null> {
    const data = await options.adminClientFor(store).query<{ order: AdminOrderNode | null }>(ORDER_QUERY, { id: toGid("Order", shopifyOrderId) });
    return data.order ? save(store, data.order) : null;
  }

  // One order, read fresh from the Admin API. Null when Shopify has no such order.
  async function ingestOrder(storeKey: string, shopifyOrderId: string): Promise<IntakeOrder | null> {
    return readAndSave(await storeByKey(storeKey), shopifyOrderId);
  }

  async function handleWebhook(raw: string, header: HeaderReader): Promise<WebhookResult> {
    const verified = verifyWebhook(raw, header, await loadStores(), { flowToken: options.flowToken });
    if (!verified.ok) {
      log("warn", "orders_intake.webhook_rejected", { reason: verified.reason });
      return { status: 401, body: { ok: false, reason: verified.reason } };
    }
    const { store, topic, via } = verified;
    // Flow posts have no topic header; they're order events by definition.
    if (via === "hmac" && !(ORDER_TOPICS as readonly string[]).includes(topic ?? "")) return { status: 200, body: { ok: true, reason: "ignored_topic" } };

    let payload: unknown;
    try {
      payload = JSON.parse(via === "flow" ? sanitizeFlowJson(raw) : raw);
    } catch {
      // AVA stored unparseable bodies as stub orders. A signed body that isn't JSON is a bug to look at.
      log("warn", "orders_intake.webhook_bad_json", { store: store.key });
      return { status: 400, body: { ok: false, reason: "invalid_json" } };
    }
    const shopifyOrderId = orderIdFrom(payload, topic);
    if (!shopifyOrderId) return { status: 400, body: { ok: false, reason: "no_order_id" } };

    try {
      const order = await readAndSave(store, shopifyOrderId);
      if (!order) return { status: 200, body: { ok: true, reason: "order_not_found", shopifyOrderId } };
      return { status: 200, body: { ok: true, shopifyOrderId }, background: () => attachVolume(order) };
    } catch (err) {
      // Shopify retries non-2xx answers (for up to 48 h), so a Shopify or database outage heals itself.
      log("error", "orders_intake.webhook_failed", { store: store.key, shopifyOrderId, code: err instanceof BffError ? err.code : "INTERNAL" });
      return { status: 503, body: { ok: false, reason: "retry_later", shopifyOrderId } };
    }
  }

  // One page of the re-sync. The cursor is saved after the page is stored, so a crash resumes from
  // the last finished page; re-reading an order is harmless (upsert on shop + order id).
  // `since` (YYYY-MM-DD) starts a new pass; without it, the saved pass continues.
  // An order that fails is recorded and the cursor moves on; retryFailedOrders picks it up next run.
  async function syncPage(storeKey: string, { since }: { since?: string } = {}): Promise<SyncPageResult> {
    const store = await storeByKey(storeKey);
    if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new BffError("BAD_REQUEST", { detail: "since must be YYYY-MM-DD" });
    const saved = await options.store.getSyncCursor(store.shopDomain);
    const pass = since ? { cursor: null, since } : { cursor: saved?.cursor ?? null, since: saved?.since ?? null };
    const data = await options.adminClientFor(store).query<{ orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: AdminOrderNode[] } }>(PAGE_QUERY, {
      first: options.pageSize ?? DEFAULT_PAGE_SIZE,
      after: pass.cursor,
      query: pass.since ? `created_at:>=${pass.since}` : null,
    });
    let ingested = 0;
    let failed = 0;
    for (const node of data.orders.nodes) {
      try {
        await attachVolume(await save(store, node));
        ingested++;
      } catch (err) {
        failed++;
        const shopifyOrderId = legacyId(node.id) ?? node.id;
        const code = err instanceof BffError ? err.code : "INTERNAL";
        log("error", "orders_intake.sync_order_failed", { store: store.key, shopifyOrderId, code });
        // If this can't be written either, it throws: the cursor isn't saved and the page is read again.
        await options.store.recordSyncFailure(store.shopDomain, shopifyOrderId, code);
      }
    }
    const { hasNextPage, endCursor } = data.orders.pageInfo;
    // A finished pass clears the cursor, so the next run starts over.
    await options.store.setSyncCursor(store.shopDomain, hasNextPage ? { cursor: endCursor, since: pass.since } : { cursor: null, since: null });
    return { ingested, failed, hasMore: hasNextPage, cursor: hasNextPage ? endCursor : null };
  }

  // Orders earlier re-sync pages couldn't store, read fresh from the Admin API and stored. Run it at the
  // start of every sync run. A stored (or since deleted) order is cleared; a failure stays, attempts + 1.
  async function retryFailedOrders(storeKey: string, { limit = 100 }: { limit?: number } = {}): Promise<RetryResult> {
    const store = await storeByKey(storeKey);
    const pending = await options.store.listSyncFailures(store.shopDomain, limit);
    let failed = 0;
    for (const { shopifyOrderId } of pending) {
      try {
        const order = await readAndSave(store, shopifyOrderId);
        if (order) await attachVolume(order);
        await options.store.clearSyncFailure(store.shopDomain, shopifyOrderId);
      } catch (err) {
        failed++;
        const code = err instanceof BffError ? err.code : "INTERNAL";
        log("error", "orders_intake.retry_order_failed", { store: store.key, shopifyOrderId, code });
        await options.store.recordSyncFailure(store.shopDomain, shopifyOrderId, code);
      }
    }
    return { retried: pending.length, failed };
  }

  // Retries orders without volume, and replaces product-level volume once ByDesign has the order.
  async function resolveVolumes(storeKey: string, { limit = 100 }: { limit?: number } = {}): Promise<number> {
    const store = await storeByKey(storeKey);
    const orders = await options.store.listOrdersNeedingVolume(store.shopDomain, limit);
    for (const order of orders) await attachVolume(order);
    return orders.length;
  }

  return { handleWebhook, ingestOrder, syncPage, retryFailedOrders, resolveVolumes };
}

export type OrdersIntake = ReturnType<typeof createOrdersIntake>;

// orders/*: the order's own id. refunds/create: order_id. Flow: order_id, often a GID.
function orderIdFrom(payload: unknown, topic: string | null): string | null {
  if (!payload || typeof payload !== "object") return null;
  const body = payload as Record<string, unknown>;
  const order = body.order && typeof body.order === "object" ? (body.order as Record<string, unknown>) : body;
  const candidates = topic === "refunds/create" ? [body.order_id] : [order.admin_graphql_api_id, order.id, order.order_id];
  for (const c of candidates) {
    const id = typeof c === "number" ? String(c) : typeof c === "string" ? (legacyId(c) ?? c.trim()) : null;
    if (id && /^[0-9]{1,20}$/.test(id)) return id;
  }
  return null;
}

// Shopify Flow's Liquid templates leave empty values ("total": ,) and drop closing braces. Reused
// from AVA's ingestShopifyOrder.js, used on Flow posts only.
export function sanitizeFlowJson(raw: string): string {
  let s = raw.replace(/:\s*(?=[,}\]])/g, ": null").replace(/,(\s*[}\]])/g, "$1");
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (const c of s) {
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{") stack.push("}");
    else if (c === "[") stack.push("]");
    else if (c === "}" || c === "]") stack.pop();
  }
  while (stack.length) s += stack.pop();
  return s;
}
