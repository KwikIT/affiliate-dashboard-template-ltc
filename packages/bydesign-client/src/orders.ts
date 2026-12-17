// A ByDesign order's lines (with the volume ByDesign recorded), the link from an external order
// (e.g. Shopify) to the ByDesign order, and a product's price rows (with their volumes).
// Shapes from the NewULife sandbox (discovery, 3 Nov 2026).
//
// VolumeN are ByDesign's raw volume columns. Which one is QV or CV is the brand's comp plan
// (NewULife: Volume1 = CV, Volume2 = QV), so it's mapped by the caller, not here.

import { BffError } from "@kwikit/bff-core";
import type { Endpoints } from "./endpoints";
import { asBool, asInt, asStr, pick, pickArray } from "./normalize";

export interface ByDesignVolumes {
  volume1: number | null;
  volume2: number | null;
  volume3: number | null;
  volume4: number | null;
}

export interface OrderLineItem extends ByDesignVolumes {
  orderId: number | null;
  orderDetailId: number | null;
  // Kit components point at their kit's line. Their volume is part of the kit, so don't add both.
  parentOrderDetailId: number | null;
  productId: string | null;
  description: string | null;
  quantity: number | null;
}

export interface IntegrationReference {
  id: number | null;
  orderId: number | null;
  // The external order's id as the order sync stored it.
  referenceId: string | null;
}

export interface InventoryPrice extends ByDesignVolumes {
  productId: string | null;
  rankPriceTypeId: number | null;
  rankTypeId: number | null;
  // e.g. "Wholesale".
  priceType: string | null;
  web: boolean;
  autoShip: boolean;
  // ISO dates without a time zone; "9999-12-31T00:00:00" means open-ended.
  startDate: string | null;
  endDate: string | null;
}

// ByDesign order ids and product ids are numeric strings; anything else can't build a path.
const ID_PATTERN = /^[0-9]{1,15}$/;
const REFERENCE_PATTERN = /^[A-Za-z0-9#_:/.-]{1,100}$/;

function assertId(name: string, value: string | number): string {
  const id = String(value);
  if (!ID_PATTERN.test(id)) throw new BffError("BAD_REQUEST", { detail: `invalid ${name}` });
  return id;
}

export function orderEndpoints({ get, asNum }: Endpoints) {
  const volumes = (raw: unknown, first: string): ByDesignVolumes => ({
    volume1: asNum(pick(raw, first)),
    volume2: asNum(pick(raw, "Volume2")),
    volume3: asNum(pick(raw, "Volume3")),
    volume4: asNum(pick(raw, "Volume4")),
  });

  // GET api/order/Order/{orderID}/LineItemDetails
  async function getOrderLineItems(orderId: string | number): Promise<OrderLineItem[]> {
    const raw = await get(`api/order/Order/${assertId("orderId", orderId)}/LineItemDetails`);
    return (Array.isArray(raw) ? raw : pickArray(raw, "Result")).map((line) => ({
      orderId: asInt(pick(line, "OrderID")),
      orderDetailId: asInt(pick(line, "OrderDetailID")),
      parentOrderDetailId: asInt(pick(line, "ParentOrderDetailID")) || null,
      productId: asStr(pick(line, "ProductID")),
      description: asStr(pick(line, "Description")),
      quantity: asNum(pick(line, "Quantity")),
      ...volumes(line, "Volume1"),
    }));
  }

  // GET api/order/IntegrationReference?orderId&referenceId
  // Pass referenceId to find the ByDesign order for an external order. Empty when there is none.
  async function getIntegrationReferences(query: { orderId?: string | number; referenceId?: string }): Promise<IntegrationReference[]> {
    if (query.orderId === undefined && !query.referenceId) throw new BffError("BAD_REQUEST", { detail: "orderId or referenceId required" });
    const orderId = query.orderId === undefined ? undefined : assertId("orderId", query.orderId);
    if (query.referenceId && !REFERENCE_PATTERN.test(query.referenceId)) throw new BffError("BAD_REQUEST", { detail: "invalid referenceId" });
    const raw = await get("api/order/IntegrationReference", { params: { orderId, referenceId: query.referenceId } });
    return (Array.isArray(raw) ? raw : pickArray(raw, "Result")).map((ref) => ({
      id: asInt(pick(ref, "ID")),
      orderId: asInt(pick(ref, "OrderID")),
      referenceId: asStr(pick(ref, "ReferenceID")),
    }));
  }

  // GET api/inventory/InventoryPrice?productID — every price row of a product (one per rank price
  // type, price type and date range). Cached: price rows change rarely.
  async function getInventoryPrices(productId: string): Promise<InventoryPrice[]> {
    const raw = await get("api/inventory/InventoryPrice", { params: { productID: assertId("productId", productId) }, cache: true });
    return (Array.isArray(raw) ? raw : pickArray(raw, "Result")).map((row) => ({
      productId: asStr(pick(row, "ProductID")),
      rankPriceTypeId: asInt(pick(row, "RankPriceTypeID")),
      rankTypeId: asInt(pick(row, "RankTypeID")),
      priceType: asStr(pick(row, "PriceType")),
      web: asBool(pick(row, "Web")),
      autoShip: asBool(pick(row, "AutoShip")),
      startDate: asStr(pick(row, "StartDate")),
      endDate: asStr(pick(row, "EndDate")),
      // Price rows name their first volume column "Volume", order lines "Volume1".
      ...volumes(row, "Volume"),
    }));
  }

  return { getOrderLineItems, getIntegrationReferences, getInventoryPrices };
}
