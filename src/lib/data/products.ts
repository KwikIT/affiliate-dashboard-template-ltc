/**
 * Product catalog. Names and retail prices follow newulife.com / shop-us.newulife.com and the brand guide
 * product families. Volumes (QV/CV) and flat amounts are prototype values shaped by the comp plan:
 * SomaDerm carries 140 QV / 84 CV (the plan's "84/140 Volume" item) and 140 PV-Q is the Active threshold.
 */
export type ProductFamily =
  | "SomaDerm" | "SomaDerm+" | "SomaNight" | "MLT" | "NeuraVie" | "Fortress" | "Rose & Cole" | "Untypical" | "Packs" | "Bundles";

export interface Product {
  sku: string;
  name: string;
  family: ProductFamily;
  short: string;
  /** Distributor (wholesale) price */
  price: number;
  /** Customer retail price */
  retail: number;
  /** Subscribe & Save price */
  autoship: number;
  qv: number;
  cv: number;
  /** Retail profit flat amount (RP) */
  rp: number;
  /** PACK flat amount for enrollment packs */
  pack?: number;
  /** PACK2 flat amount for First Order Bonus */
  pack2?: number;
  size: string;
  tone: string; // accent used for product tiles — from the brand guide product-line palette
}

export const PRODUCTS: Product[] = [
  { sku: "10100", name: "SomaDerm® Gel", family: "SomaDerm", short: "Transdermal hormone support gel", price: 149.99, retail: 169.99, autoship: 139.99, qv: 140, cv: 84, rp: 45, pack2: 20, size: "4.3 oz pump", tone: "#005575" },
  { sku: "10360", name: "SomaDerm+ AWE", family: "SomaDerm+", short: "Recovery and mobility support", price: 89.00, retail: 109.00, autoship: 89.00, qv: 84, cv: 50, rp: 25, pack2: 10, size: "2 oz tube", tone: "#150148" },
  { sku: "10363", name: "SomaDerm & SomaDerm+ AWE Combo", family: "Bundles", short: "Gel plus AWE recovery", price: 220.00, retail: 240.00, autoship: 210.00, qv: 210, cv: 126, rp: 60, pack2: 25, size: "2 items", tone: "#005575" },
  { sku: "11909", name: "SomaNight", family: "SomaNight", short: "Better sleep — wake up refreshed", price: 100.00, retail: 116.00, autoship: 95.00, qv: 95, cv: 57, rp: 30, pack2: 15, size: "30 servings", tone: "#004D23" },
  { sku: "11912", name: "SomaDerm & SomaNight Subscription Exclusive", family: "Bundles", short: "Gel and SomaNight, save $30 monthly", price: 210.00, retail: 235.00, autoship: 210.00, qv: 225, cv: 135, rp: 65, pack2: 25, size: "2 items", tone: "#004D23" },
  { sku: "10639", name: "M*L*T™ Raspberry Lemonade", family: "MLT", short: "Elevated energy — reclaim your vitality", price: 89.00, retail: 109.00, autoship: 99.00, qv: 85, cv: 51, rp: 25, pack2: 15, size: "30 stick packs", tone: "#ED764A" },
  { sku: "10640", name: "M*L*T™ Tropical Punch", family: "MLT", short: "Elevated energy — reclaim your vitality", price: 89.00, retail: 109.00, autoship: 99.00, qv: 85, cv: 51, rp: 25, pack2: 15, size: "30 stick packs", tone: "#FABB13" },
  { sku: "10720", name: "NeurAVIE®", family: "NeuraVie", short: "Enhanced mood — regain your spark", price: 79.00, retail: 94.00, autoship: 74.00, qv: 75, cv: 45, rp: 20, pack2: 10, size: "60 capsules", tone: "#9F64A8" },
  { sku: "01024871", name: "Fortress", family: "Fortress", short: "Immune support with elderberry and probiotics", price: 49.99, retail: 59.99, autoship: 46.99, qv: 45, cv: 27, rp: 15, pack2: 5, size: "30 servings", tone: "#91C36C" },
  { sku: "10167", name: "Rose & Cole Cleanse Facial Wash", family: "Rose & Cole", short: "Daily cleanser matched to your DermaType®", price: 32.00, retail: 38.00, autoship: 30.00, qv: 30, cv: 18, rp: 10, size: "150 ml", tone: "#C81829" },
  { sku: "10412", name: "Rose & Cole Intense Revive Advanced Serum", family: "Rose & Cole", short: "Advanced serum with SomaTech®", price: 62.50, retail: 75.00, autoship: 59.00, qv: 60, cv: 36, rp: 20, size: "30 ml", tone: "#943466" },
  { sku: "10413", name: "Rose & Cole Revitalize Eye Cream", family: "Rose & Cole", short: "Targeted eye-area care", price: 36.25, retail: 44.00, autoship: 34.00, qv: 35, cv: 21, rp: 12, size: "15 ml", tone: "#E91A6D" },
  { sku: "10414", name: "Rose & Cole Preserve Dynamic Complex", family: "Rose & Cole", short: "Daily moisture complex", price: 41.50, retail: 49.00, autoship: 39.00, qv: 40, cv: 24, rp: 12, size: "50 ml", tone: "#C81829" },
  { sku: "10820", name: "Rose & Cole Essentials Kit", family: "Rose & Cole", short: "Cleanse, serum and complex", price: 125.00, retail: 149.00, autoship: 119.00, qv: 120, cv: 72, rp: 40, pack2: 20, size: "3 items", tone: "#943466" },
  { sku: "10910", name: "Untypical Daily Balance", family: "Untypical", short: "Everyday wellness, the Untypical way", price: 69.00, retail: 84.00, autoship: 65.00, qv: 65, cv: 39, rp: 20, pack2: 10, size: "30 servings", tone: "#1A1A1A" },
  { sku: "01030871", name: "6-Month SomaDerm® & M*L*T™ Maintenance Pack", family: "Bundles", short: "Six months of gel and M*L*T, volume allocated monthly", price: 699.00, retail: 799.00, autoship: 699.00, qv: 840, cv: 504, rp: 150, pack2: 60, size: "12 items", tone: "#005575" },
  { sku: "20010", name: "Associate Pack", family: "Packs", short: "Enrollment pack — SomaDerm and M*L*T", price: 199.00, retail: 199.00, autoship: 199.00, qv: 210, cv: 126, rp: 0, pack: 20, pack2: 20, size: "3 items", tone: "#8EBFE4" },
  { sku: "20020", name: "Promoter Pack", family: "Packs", short: "Enrollment pack — the core four", price: 499.00, retail: 499.00, autoship: 499.00, qv: 560, cv: 336, rp: 0, pack: 60, pack2: 40, size: "7 items", tone: "#003460" },
  { sku: "20030", name: "Coach Pack", family: "Packs", short: "Enrollment pack — full product line", price: 999.00, retail: 999.00, autoship: 999.00, qv: 1200, cv: 720, rp: 0, pack: 120, pack2: 80, size: "14 items", tone: "#0F60F4" },
];

export const PRODUCT_BY_SKU: Record<string, Product> = Object.fromEntries(PRODUCTS.map((p) => [p.sku, p]));
export const FAMILIES: ProductFamily[] = ["SomaDerm", "SomaDerm+", "SomaNight", "MLT", "NeuraVie", "Fortress", "Rose & Cole", "Untypical", "Packs", "Bundles"];
/** Products a distributor or customer would reorder (not packs). */
export const REORDER_SKUS = PRODUCTS.filter((p) => p.family !== "Packs").map((p) => p.sku);
export const ENROLL_PACKS = PRODUCTS.filter((p) => p.family === "Packs");
