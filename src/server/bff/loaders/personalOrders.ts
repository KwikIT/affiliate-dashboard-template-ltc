// API27 · GET /orders/personal: the signed-in rep's own orders, live from Shopify.
//
// Ported from NEWU (newulife-backoffice, 1ame4r2z899-Reusable-Shopify-Client) onto
// @kwikit/shopify-admin-client: the queries and their types live here, next to the loader, since they
// select this widget's fields. The worked example in the integrate-shopify-admin skill.
//
// Scope: Shopify is asked for the customer with the rep's sign-in email only, so a rep can't
// see anyone else's orders through this loader.
//
// Not filled yet, by design (other tickets):
// - QV / CV per order and line: ByDesign (BD33 / BD34). Sent as null; the FE shows "—".
// - Next autoship: NetFi (F7). Sent as null.

import { createCache } from "@kwikit/bff-core";
import { legacyId, searchValue, type ShopMoney, type ShopifyAdminClient, type ShopifyPage } from "@kwikit/shopify-admin-client";
import type { OrderRow, OrderRowItem } from "@/app/(app)/orders/_shared/rows";
import type { OrderStatus, OrderType } from "@/lib/data/types";
import { shopifyAdmin } from "../shopify";

// Safety cap: personal order histories are small, and the FE filters and pages them client-side.
const MAX_ORDERS = 200;
const ORDERS_PAGE_SIZE = 20;
const CACHE_TTL_MS = 30_000;

export interface ShopifyOrder {
  id: string;
  // Display number, e.g. "#1440".
  name: string;
  createdAt: string;
  cancelledAt: string | null;
  tags: string[];
  // Channel that created the order, e.g. "web", "shopify_draft_order" or a subscription app.
  sourceName: string | null;
  displayFinancialStatus: string | null;
  displayFulfillmentStatus: string;
  subtotalPriceSet: ShopMoney | null;
  totalShippingPriceSet: ShopMoney;
  totalTaxSet: ShopMoney | null;
  totalPriceSet: ShopMoney;
  shippingAddress: {
    name: string | null;
    address1: string | null;
    address2: string | null;
    city: string | null;
    provinceCode: string | null;
    zip: string | null;
    countryCodeV2: string | null;
  } | null;
  fulfillments: { trackingInfo: { company: string | null; number: string | null; url: string | null }[] }[];
  transactions: {
    kind: string;
    status: string;
    gateway: string | null;
    // Only set for card payments, e.g. { company: "Visa", number: "•••• •••• •••• 4242" }.
    paymentDetails: { company?: string | null; number?: string | null } | null;
  }[];
  lineItems: {
    nodes: { sku: string | null; name: string; quantity: number; originalUnitPriceSet: ShopMoney }[];
  };
}

const CUSTOMER_BY_EMAIL = `
  query CustomerByEmail($query: String!) {
    customers(first: 1, query: $query) { nodes { id } }
  }`;

// Estimated cost with first = 20: about 20 × (25 line items + 3 fulfillments + 3 transactions) ≈ 650.
const CUSTOMER_ORDERS = `
  query CustomerOrders($customerId: ID!, $first: Int!, $after: String) {
    customer(id: $customerId) {
      orders(first: $first, after: $after, sortKey: CREATED_AT, reverse: true) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id name createdAt cancelledAt tags sourceName
          displayFinancialStatus displayFulfillmentStatus
          subtotalPriceSet { shopMoney { amount currencyCode } }
          totalShippingPriceSet { shopMoney { amount } }
          totalTaxSet { shopMoney { amount } }
          totalPriceSet { shopMoney { amount currencyCode } }
          shippingAddress { name address1 address2 city provinceCode zip countryCodeV2 }
          fulfillments(first: 3) { trackingInfo(first: 1) { company number url } }
          transactions(first: 3) { kind status gateway paymentDetails { ... on CardPaymentDetails { company number } } }
          lineItems(first: 25) { nodes { sku name quantity originalUnitPriceSet { shopMoney { amount } } } }
        }
      }
    }
  }`;

export interface PersonalOrdersRep {
  repId: string;
  // The rep's sign-in email. Null when the IdP sent none: then no Shopify customer can be matched.
  email: string | null;
  name: string;
}

export interface PersonalOrders {
  totals: {
    // Lifetime, over the orders below (cancelled orders left out).
    count: number;
    lastOrder: string | null;
    // The shop's currency (all of a customer's orders are in it), e.g. "HKD". Null with no orders.
    currency: string | null;
    nextAutoship: string | null;
  };
  statusCounts: Record<OrderStatus, number>;
  // Newest first; cancelled orders left out.
  orders: OrderRow[];
}

const cache = createCache({ ttlMs: CACHE_TTL_MS });

// Rejects with BffError NOT_CONFIGURED when Shopify env vars are missing.
export async function loadPersonalOrders(rep: PersonalOrdersRep, client?: ShopifyAdminClient): Promise<PersonalOrders> {
  if (!rep.email) return emptyPersonalOrders();
  const email = rep.email.trim().toLowerCase();
  // Tests pass their own client; they shouldn't share the module cache.
  if (client) return fetchPersonalOrders(client, { ...rep, email });
  const shopify = shopifyAdmin();
  return cache.get(`personal-orders:${email}`, () => fetchPersonalOrders(shopify, { ...rep, email }));
}

async function fetchPersonalOrders(shopify: ShopifyAdminClient, rep: PersonalOrdersRep & { email: string }): Promise<PersonalOrders> {
  const { customers } = await shopify.query<{ customers: { nodes: { id: string }[] } }>(CUSTOMER_BY_EMAIL, {
    query: `email:${searchValue(rep.email)}`,
  });
  const customerId = customers.nodes[0]?.id;
  // No Shopify customer yet means the rep hasn't ordered: an empty history, not an error.
  if (!customerId) return emptyPersonalOrders();

  const orders: ShopifyOrder[] = [];
  let after: string | null = null;
  do {
    const data: { customer: { orders: ShopifyPage<ShopifyOrder> } | null } = await shopify.query(CUSTOMER_ORDERS, {
      customerId, first: ORDERS_PAGE_SIZE, after,
    });
    // Deleted between the two queries: treat like no customer.
    if (!data.customer) break;
    orders.push(...data.customer.orders.nodes);
    after = data.customer.orders.pageInfo.hasNextPage ? data.customer.orders.pageInfo.endCursor : null;
  } while (after && orders.length < MAX_ORDERS);

  const today = new Date().toISOString();
  const rows = orders
    .filter((order) => !order.cancelledAt)
    .slice(0, MAX_ORDERS)
    .map((order) => toOrderRow(order, rep, today));

  // Totals come from the orders themselves (a count, never a money sum): Shopify's customer counters (numberOfOrders, amountSpent)
  // didn't match the customer's order list on NEWU's store (2 vs 11 orders).
  return {
    totals: {
      count: rows.length,
      lastOrder: rows[0]?.date ?? null,
      currency: rows[0]?.currency ?? null,
      nextAutoship: null,
    },
    statusCounts: countStatuses(rows),
    orders: rows,
  };
}

export function emptyPersonalOrders(): PersonalOrders {
  return {
    totals: { count: 0, lastOrder: null, currency: null, nextAutoship: null },
    statusCounts: countStatuses([]),
    orders: [],
  };
}

// Shopify order → the row every /orders page renders.
export function toOrderRow(order: ShopifyOrder, rep: PersonalOrdersRep, today: string): OrderRow {
  const address = order.shippingAddress;
  const tracking = order.fulfillments.flatMap((f) => f.trackingInfo).find((t) => t.number) ?? null;
  const items: OrderRowItem[] = order.lineItems.nodes.map((item) => ({
    sku: item.sku ?? "",
    name: item.name,
    qty: item.quantity,
    price: amount(item.originalUnitPriceSet),
    qv: null,
    cv: null,
  }));

  return {
    id: legacyId(order.id) ?? order.id,
    number: order.name.replace(/^#/, ""),
    date: order.createdAt,
    ageDays: Math.max(0, Math.floor((Date.parse(today) - Date.parse(order.createdAt)) / 86_400_000)),
    type: orderType(order),
    status: orderStatus(order),
    buyerId: rep.repId,
    buyerName: rep.name,
    buyerType: "rep",
    buyerMeta: `Distributor · ${rep.repId}`,
    buyerEmail: rep.email ?? "",
    buyerPhone: "",
    ownerRepId: rep.repId,
    ownerRepName: rep.name,
    leg: "",
    personal: false,
    level: 0,
    market: address?.countryCodeV2 ?? "",
    frequency: null,
    subtotal: amount(order.subtotalPriceSet),
    shipping: amount(order.totalShippingPriceSet),
    tax: amount(order.totalTaxSet),
    total: amount(order.totalPriceSet),
    // shopMoney: the shop's currency, as shown in Shopify admin.
    currency: order.totalPriceSet.shopMoney.currencyCode,
    qv: null,
    cv: null,
    items,
    shipTo: {
      line1: [address?.address1, address?.address2].filter(Boolean).join(", "),
      city: address?.city ?? "",
      state: address?.provinceCode ?? "",
      zip: address?.zip ?? "",
      country: address?.countryCodeV2 ?? "",
    },
    payment: payment(order),
    tracking: tracking?.number ?? null,
    carrier: tracking?.company ?? null,
  };
}

// Shopify has no "order type", so it's read from tags and the sales channel.
// TODO(API27): confirm against real NEWU orders how autoship and enrollment orders are marked.
export function orderType(order: Pick<ShopifyOrder, "tags" | "sourceName">): OrderType {
  const markers = [...order.tags, order.sourceName ?? ""].map((m) => m.toLowerCase());
  if (markers.some((m) => m.includes("enrollment") || m.includes("enrolment"))) return "Enrollment";
  if (markers.some((m) => m.includes("autoship") || m.includes("subscription"))) return "Autoship";
  return "Personal";
}

// Shopify's financial + fulfillment statuses → the FE's order stages.
export function orderStatus(
  order: Pick<ShopifyOrder, "cancelledAt" | "displayFinancialStatus" | "displayFulfillmentStatus">,
): OrderStatus {
  if (order.cancelledAt) return "Void";
  if (order.displayFinancialStatus === "REFUNDED") return "Returned";
  if (order.displayFulfillmentStatus === "FULFILLED" || order.displayFulfillmentStatus === "PARTIALLY_FULFILLED") return "Shipped";
  if (order.displayFinancialStatus === "PAID" || order.displayFinancialStatus === "PARTIALLY_REFUNDED") return "Posted";
  return "Processing";
}

function countStatuses(rows: OrderRow[]): Record<OrderStatus, number> {
  const counts: Record<OrderStatus, number> = { Processing: 0, Posted: 0, Shipped: 0, Returned: 0, Void: 0 };
  for (const row of rows) counts[row.status]++;
  return counts;
}

// The card from the first successful charge; the gateway name when it wasn't a card.
function payment(order: ShopifyOrder): { brand: string; last4: string } {
  const charges = order.transactions.filter((t) => t.status === "SUCCESS" && (t.kind === "SALE" || t.kind === "AUTHORIZATION" || t.kind === "CAPTURE"));
  const card = charges.find((t) => t.paymentDetails?.number);
  if (card) return { brand: card.paymentDetails?.company ?? "Card", last4: card.paymentDetails?.number?.replace(/\D/g, "").slice(-4) ?? "" };
  return { brand: charges[0]?.gateway ?? "—", last4: "" };
}

function amount(money: ShopMoney | null): number {
  return money ? Number(money.shopMoney.amount) : 0;
}
