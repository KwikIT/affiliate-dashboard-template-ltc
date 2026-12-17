// Volume (QV / CV) for an order. Never computed from a price.
//
// AVA stored cvCents = qvCents = amountCents: the order total, shown as volume until it had to be
// force-hidden. Here resolvers only ever see VolumeInput, which carries no money at all, so there
// is nothing to derive volume from by mistake. Volume comes from ByDesign only (byDesignVolume).

import type { IntakeOrder } from "./order";

export interface VolumeInput {
  shopDomain: string;
  shopifyOrderId: string;
  // e.g. "#1440".
  orderName: string;
  // ISO timestamp, to pick the price row valid on that day.
  orderedAt: string;
  lines: { sku: string | null; quantity: number }[];
  // The sales channel ("web", an app id…) and tags, so a brand can tell autoship orders apart.
  sourceName: string | null;
  tags: string[];
  // Only the metafields the brand configured, keyed "order:ns.key" / "customer:ns.key".
  metafields: Record<string, string | null>;
}

export type VolumeSource = "bydesign_order" | "bydesign_inventory";

export interface Volume {
  qv: number;
  cv: number;
  source: VolumeSource;
  // What was matched, for reconciliation, e.g. { byDesignOrderId: 5001 }.
  detail?: Record<string, unknown>;
}

// Null = this source has no volume for the order; throw = the source couldn't answer (retry later).
export type VolumeResolver = (input: VolumeInput) => Promise<Volume | null>;

// The fields of an order a resolver may see. Built field by field, so a price can't slip through.
export function volumeInput(order: IntakeOrder): VolumeInput {
  return {
    shopDomain: order.shopDomain,
    shopifyOrderId: order.shopifyOrderId,
    orderName: order.name,
    orderedAt: order.processedAt ?? order.createdAt,
    lines: order.lines.map((l) => ({ sku: l.sku, quantity: l.quantity })),
    sourceName: order.sourceName,
    tags: [...order.tags],
    metafields: { ...order.metafields },
  };
}

// The first resolver with an answer wins.
export function chainVolumeResolvers(...resolvers: VolumeResolver[]): VolumeResolver {
  return async (input) => {
    for (const resolve of resolvers) {
      const volume = await resolve(input);
      if (volume) return volume;
    }
    return null;
  };
}
