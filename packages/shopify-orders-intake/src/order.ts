// The order as we store it, read from Shopify's Admin GraphQL API.
//
// Webhook bodies are only a trigger: every event (create, update, cancel, refund) re-reads the
// order through the Admin API, so webhooks and the re-sync store exactly the same shape, and the
// fields webhooks don't carry (customer and order metafields) are always there.

import type { ShopMoney } from "@kwikit/shopify-admin-client";
import { legacyId } from "@kwikit/shopify-admin-client";
import type { AttributionKey } from "./config";

// Metafields the brand reads (attribution keys, volume fallback keys), fetched by alias.
export interface MetafieldRef {
  owner: "customer" | "order";
  namespace: string;
  key: string;
}

export interface AdminOrderNode {
  id: string;
  name: string;
  createdAt: string;
  processedAt: string | null;
  updatedAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  displayFinancialStatus: string | null;
  displayFulfillmentStatus: string | null;
  tags: string[];
  sourceName: string | null;
  totalPriceSet: ShopMoney;
  currentTotalPriceSet: ShopMoney | null;
  totalRefundedSet: ShopMoney | null;
  refunds: { id: string; createdAt: string; totalRefundedSet: ShopMoney | null }[];
  customAttributes: { key: string; value: string | null }[];
  customer: ({ id: string; defaultEmailAddress: { emailAddress: string | null } | null } & Record<string, unknown>) | null;
  lineItems: { nodes: AdminLineItem[] };
  [alias: string]: unknown;
}

interface AdminLineItem {
  sku: string | null;
  name: string;
  quantity: number;
  currentQuantity: number;
  originalUnitPriceSet: ShopMoney | null;
  variant: { id: string } | null;
  product: { id: string } | null;
}

export type OrderStatus = "open" | "paid" | "partially_refunded" | "refunded" | "cancelled" | "voided";

export interface IntakeLine {
  sku: string | null;
  name: string;
  quantity: number;
  // After refunds and edits removed units.
  currentQuantity: number;
  unitPrice: string | null;
  productId: string | null;
  variantId: string | null;
}

export interface IntakeRefund {
  id: string;
  createdAt: string;
  amount: string | null;
}

export interface IntakeOrder {
  shopDomain: string;
  shopifyOrderId: string;
  name: string;
  status: OrderStatus;
  financialStatus: string | null;
  fulfillmentStatus: string | null;
  currency: string;
  totalPrice: string;
  currentTotalPrice: string | null;
  totalRefunded: string;
  refunds: IntakeRefund[];
  customerId: string | null;
  customerEmail: string | null;
  tags: string[];
  sourceName: string | null;
  noteAttributes: { name: string; value: string }[];
  lines: IntakeLine[];
  // Values of the configured metafields, keyed "customer:ns.key" / "order:ns.key".
  metafields: Record<string, string | null>;
  createdAt: string;
  processedAt: string | null;
  updatedAt: string;
  cancelledAt: string | null;
  // The Admin API node as read, for audit and reconciliation.
  raw: AdminOrderNode;
}

const NAME = /^[A-Za-z0-9_-]{1,64}$/;

export function metafieldId(ref: MetafieldRef): string {
  return `${ref.owner}:${ref.namespace}.${ref.key}`;
}

export function metafieldRefsFor(keys: AttributionKey[]): MetafieldRef[] {
  return keys.flatMap((k): MetafieldRef[] =>
    k.from === "customer_metafield" ? [{ owner: "customer", namespace: k.namespace, key: k.key }]
      : k.from === "order_metafield" ? [{ owner: "order", namespace: k.namespace, key: k.key }]
        : [],
  );
}

// The order selection, with one aliased metafield field per configured key. Names are validated,
// so config can't inject GraphQL. Cost per order ≈ 1 + 50 lines + 20 refunds, so keep pages ~10.
export function orderFields(refs: MetafieldRef[]): string {
  const unique = [...new Map(refs.map((r) => [metafieldId(r), r])).values()];
  for (const r of unique) if (!NAME.test(r.namespace) || !NAME.test(r.key)) throw new Error(`invalid metafield ${metafieldId(r)}`);
  const alias = (r: MetafieldRef) => `mf_${unique.indexOf(r)}: metafield(namespace: "${r.namespace}", key: "${r.key}") { value }`;
  const customerMf = unique.filter((r) => r.owner === "customer").map(alias).join(" ");
  const orderMf = unique.filter((r) => r.owner === "order").map(alias).join(" ");
  return `
    id name createdAt processedAt updatedAt cancelledAt cancelReason
    displayFinancialStatus displayFulfillmentStatus tags sourceName
    totalPriceSet { shopMoney { amount currencyCode } }
    currentTotalPriceSet { shopMoney { amount currencyCode } }
    totalRefundedSet { shopMoney { amount currencyCode } }
    refunds(first: 20) { id createdAt totalRefundedSet { shopMoney { amount currencyCode } } }
    customAttributes { key value }
    customer { id defaultEmailAddress { emailAddress } ${customerMf} }
    ${orderMf}
    lineItems(first: 50) { nodes { sku name quantity currentQuantity originalUnitPriceSet { shopMoney { amount } } variant { id } product { id } } }`;
}

export function mapAdminOrder(shopDomain: string, node: AdminOrderNode, refs: MetafieldRef[]): IntakeOrder {
  const unique = [...new Map(refs.map((r) => [metafieldId(r), r])).values()];
  const metafields: Record<string, string | null> = {};
  unique.forEach((r, i) => {
    const holder = r.owner === "customer" ? node.customer : node;
    const field = holder?.[`mf_${i}`] as { value?: string | null } | null | undefined;
    metafields[metafieldId(r)] = blank(field?.value);
  });
  const id = legacyId(node.id) ?? node.id;
  return {
    shopDomain,
    shopifyOrderId: id,
    name: node.name,
    status: orderStatus(node),
    financialStatus: blank(node.displayFinancialStatus)?.toLowerCase() ?? null,
    fulfillmentStatus: blank(node.displayFulfillmentStatus)?.toLowerCase() ?? null,
    currency: node.totalPriceSet.shopMoney.currencyCode ?? "",
    totalPrice: node.totalPriceSet.shopMoney.amount,
    currentTotalPrice: node.currentTotalPriceSet?.shopMoney.amount ?? null,
    totalRefunded: node.totalRefundedSet?.shopMoney.amount ?? "0",
    refunds: node.refunds.map((r) => ({ id: legacyId(r.id) ?? r.id, createdAt: iso(r.createdAt), amount: r.totalRefundedSet?.shopMoney.amount ?? null })),
    customerId: node.customer ? legacyId(node.customer.id) : null,
    customerEmail: blank(node.customer?.defaultEmailAddress?.emailAddress)?.toLowerCase() ?? null,
    tags: node.tags.map((t) => t.trim()).filter(Boolean),
    sourceName: blank(node.sourceName),
    noteAttributes: node.customAttributes.map((a) => ({ name: a.key, value: a.value ?? "" })),
    lines: node.lineItems.nodes.map((li) => ({
      sku: blank(li.sku),
      name: li.name,
      quantity: li.quantity,
      currentQuantity: li.currentQuantity,
      unitPrice: li.originalUnitPriceSet?.shopMoney.amount ?? null,
      productId: li.product ? legacyId(li.product.id) : null,
      variantId: li.variant ? legacyId(li.variant.id) : null,
    })),
    metafields,
    createdAt: iso(node.createdAt),
    processedAt: node.processedAt ? iso(node.processedAt) : null,
    updatedAt: iso(node.updatedAt),
    cancelledAt: node.cancelledAt ? iso(node.cancelledAt) : null,
    raw: node,
  };
}

// One status a dashboard can filter on. Cancelled wins: a cancelled order may also be refunded.
export function orderStatus(node: Pick<AdminOrderNode, "cancelledAt" | "displayFinancialStatus">): OrderStatus {
  if (node.cancelledAt) return "cancelled";
  switch (node.displayFinancialStatus) {
    case "REFUNDED": return "refunded";
    case "PARTIALLY_REFUNDED": return "partially_refunded";
    case "VOIDED": return "voided";
    case "PAID": case "PARTIALLY_PAID": return "paid";
    default: return "open";
  }
}

// One timestamp format whatever the store: Postgres hands back "…T10:00:00.000Z".
function iso(value: string): string {
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toISOString();
}

function blank(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
