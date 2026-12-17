// Which rep an order belongs to (and who sponsored it), from the keys the brand configured.
// Rewritten from AVA, which matched buyers by email by default and invented pending users for the rest.

import { log } from "@kwikit/bff-core";
import { describeKey, type AttributionConfig, type AttributionKey } from "./config";
import { metafieldId, type IntakeOrder } from "./order";

export interface Attribution {
  repDid: string | null;
  // Which key matched, e.g. "customer_metafield:ns.rep_id", or "email" when email matching is on.
  repSource: string | null;
  sponsorRepDid: string | null;
  sponsorSource: string | null;
}

// The default RepDID shape when the brand doesn't set repDidPattern. Anything else is ignored, not stored.
const REP_DID = /^[A-Za-z0-9-]{1,32}$/;

export async function attributeOrder(order: IntakeOrder, config: AttributionConfig): Promise<Attribution> {
  const pattern = config.repDidPattern ?? REP_DID;
  const rep = firstMatch(order, config.rep, pattern);
  const sponsor = firstMatch(order, config.sponsor ?? [], pattern);
  let repDid = rep?.value ?? null;
  let repSource = rep ? describeKey(rep.key) : null;

  if (!repDid && config.emailMatch?.enabled && order.customerEmail) {
    const found = await config.emailMatch.findRepDidByEmail(order.customerEmail);
    if (found && pattern.test(found)) {
      repDid = found;
      repSource = "email";
    }
  }
  return { repDid, repSource, sponsorRepDid: sponsor?.value ?? null, sponsorSource: sponsor ? describeKey(sponsor.key) : null };
}

function firstMatch(order: IntakeOrder, keys: AttributionKey[], pattern: RegExp): { key: AttributionKey; value: string } | null {
  for (const key of keys) {
    const value = read(order, key);
    if (!value) continue;
    if (pattern.test(value)) return { key, value };
    log("warn", "orders_intake.attribution_invalid", { shopifyOrderId: order.shopifyOrderId, key: describeKey(key) });
  }
  return null;
}

function read(order: IntakeOrder, key: AttributionKey): string | null {
  switch (key.from) {
    case "customer_metafield":
    case "order_metafield":
      return order.metafields[metafieldId({ owner: key.from === "customer_metafield" ? "customer" : "order", namespace: key.namespace, key: key.key })]?.trim() || null;
    case "note_attribute": {
      // Repeated with different values = unclear: no attribution from this key.
      const values = new Set(order.noteAttributes.filter((a) => a.name === key.name).map((a) => a.value.trim()).filter(Boolean));
      return values.size === 1 ? [...values][0] : null;
    }
    case "tag": {
      const values = new Set(order.tags.filter((t) => t.startsWith(key.prefix)).map((t) => t.slice(key.prefix.length).trim()).filter(Boolean));
      return values.size === 1 ? [...values][0] : null;
    }
  }
}
