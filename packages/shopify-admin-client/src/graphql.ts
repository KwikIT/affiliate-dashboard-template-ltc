// Small helpers every Shopify Admin query needs, whatever it asks for.

// One page of a connection, selected as `nodes { … } pageInfo { hasNextPage endCursor }`.
export interface ShopifyPage<T> {
  nodes: T[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

// Money as Shopify sends it in a *Set field, e.g. totalPriceSet { shopMoney { amount currencyCode } }.
// The amount is a decimal string in the shop's currency.
export interface ShopMoney {
  shopMoney: { amount: string; currencyCode?: string };
}

// Quotes a value for Shopify's search syntax (e.g. customers(query: …)), so spaces, ":" or quotes in
// user input can't change the query. Always use it for anything that didn't come from our own code.
export function searchValue(value: string): string {
  return `"${value.replace(/["\\]/g, "\\$&")}"`;
}

// The numeric id from a GraphQL id ("gid://shopify/Order/123" → "123"), or null when it isn't one.
// Numeric ids are what Shopify admin URLs, webhooks and REST use.
export function legacyId(gid: string | null | undefined): string | null {
  return /^gid:\/\/shopify\/[A-Za-z]+\/(\d+)$/.exec(gid?.trim() ?? "")?.[1] ?? null;
}

// The GraphQL id for a numeric id ("Order", "123" → "gid://shopify/Order/123").
export function toGid(type: string, id: string | number): string {
  return `gid://shopify/${type}/${id}`;
}
