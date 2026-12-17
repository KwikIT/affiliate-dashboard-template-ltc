// Volume from ByDesign, the source of truth for comp values.
//
// 1. The ByDesign order behind the Shopify order (found through IntegrationReference): the volume
//    ByDesign recorded on its lines.
// 2. Else product volume from InventoryPrice rows, per SKU × quantity: only when every row that
//    applies on the order date agrees. ByDesign keeps one row per rank price type; when they
//    differ, which one counts depends on the buyer, so no volume is better than a guess.
//
// Which raw column is QV or CV is the brand's comp plan, so it's config.

import type { ByDesignClient, ByDesignVolumes, InventoryPrice } from "@kwikit/bydesign-client";
import type { Volume, VolumeInput, VolumeResolver } from "./volume";

type VolumeColumn = keyof ByDesignVolumes;

export interface ByDesignVolumeOptions {
  client: Pick<ByDesignClient, "getIntegrationReferences" | "getOrderLineItems" | "getInventoryPrices">;
  columns: { qv: VolumeColumn; cv: VolumeColumn };
  // What the order sync stores as IntegrationReference.ReferenceID: Shopify's numeric order id or
  // the order name ("#1440"). Unconfirmed for a brand until checked against a synced order.
  referenceId: "order_id" | "order_name";
  // Narrows the price rows used for the product fallback. Unset: every row valid on the date.
  // priceType can depend on the order, e.g. autoship orders use an "AutoShip" price type.
  inventory?: { priceType?: string | ((input: VolumeInput) => string | undefined); rankPriceTypeId?: number } | false;
}

export function byDesignVolume(options: ByDesignVolumeOptions): VolumeResolver {
  const { client, columns } = options;
  const pickVolume = (row: ByDesignVolumes) => ({ qv: row[columns.qv] ?? 0, cv: row[columns.cv] ?? 0 });

  async function fromOrder(input: VolumeInput): Promise<Volume | null> {
    const referenceId = options.referenceId === "order_name" ? input.orderName : input.shopifyOrderId;
    const refs = (await client.getIntegrationReferences({ referenceId })).filter((r) => r.referenceId === referenceId && r.orderId);
    const orderIds = [...new Set(refs.map((r) => r.orderId!))];
    // Two ByDesign orders for one Shopify order: don't pick one.
    if (orderIds.length !== 1) return null;
    const lines = await client.getOrderLineItems(orderIds[0]);
    if (!lines.length) return null;
    // Kit components carry the kit's volume again; count top-level lines only.
    const top = lines.filter((l) => !l.parentOrderDetailId);
    const sum = top.reduce((acc, l) => { const v = pickVolume(l); return { qv: acc.qv + v.qv, cv: acc.cv + v.cv }; }, { qv: 0, cv: 0 });
    return { ...round(sum), source: "bydesign_order", detail: { byDesignOrderId: orderIds[0], referenceId, lines: top.length } };
  }

  async function fromInventory(input: VolumeInput): Promise<Volume | null> {
    if (options.inventory === false || !input.lines.length) return null;
    const { priceType, rankPriceTypeId } = options.inventory ?? {};
    const filter = { priceType: typeof priceType === "function" ? priceType(input) : priceType, rankPriceTypeId };
    const day = input.orderedAt.slice(0, 10);
    let qv = 0;
    let cv = 0;
    for (const line of input.lines) {
      if (!line.sku || !/^[0-9]{1,15}$/.test(line.sku)) return null;
      const rows = (await client.getInventoryPrices(line.sku)).filter((r) => applies(r, day, filter));
      const distinct = new Set(rows.map((r) => JSON.stringify(pickVolume(r))));
      if (distinct.size !== 1) return null;
      const unit = pickVolume(rows[0]);
      qv += unit.qv * line.quantity;
      cv += unit.cv * line.quantity;
    }
    // Which rows were used, for reconciliation (the filter, never a price).
    const detail = { skus: input.lines.map((l) => l.sku), priceType: filter.priceType ?? null, rankPriceTypeId: filter.rankPriceTypeId ?? null };
    return { ...round({ qv, cv }), source: "bydesign_inventory", detail };
  }

  return async (input) => (await fromOrder(input)) ?? (await fromInventory(input));
}

function applies(row: InventoryPrice, day: string, filter: { priceType?: string; rankPriceTypeId?: number }): boolean {
  if (filter.priceType && row.priceType !== filter.priceType) return false;
  if (filter.rankPriceTypeId !== undefined && row.rankPriceTypeId !== filter.rankPriceTypeId) return false;
  const start = row.startDate?.slice(0, 10) ?? "0000-00-00";
  const end = row.endDate?.slice(0, 10) ?? "9999-12-31";
  return start <= day && day <= end;
}

// Volumes are decimals; keep 4 places so float sums don't show 59.99999.
function round(v: { qv: number; cv: number }) {
  return { qv: Math.round(v.qv * 10_000) / 10_000, cv: Math.round(v.cv * 10_000) / 10_000 };
}
