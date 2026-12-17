import { generateDataset } from "./generate";
import type { Dataset, Rep, Customer, Order, Autoship } from "./types";
export * from "./types";
export * from "./compplan";
export * from "./products";

let cached: Dataset | null = null;
let cachedDay = "";

/** The whole organization, generated once per process per day. Deterministic for a given day. */
export function getData(): Dataset {
  const day = new Date().toISOString().slice(0, 10);
  if (!cached || cachedDay !== day) { cached = generateDataset(new Date()); cachedDay = day; }
  return cached;
}

export function getMe(ds = getData()): Rep { return ds.reps.find((r) => r.id === ds.meId)!; }
export function repById(ds: Dataset): Record<string, Rep> { return Object.fromEntries(ds.reps.map((r) => [r.id, r])); }
export function customerById(ds: Dataset): Record<string, Customer> { return Object.fromEntries(ds.customers.map((c) => [c.id, c])); }
export function autoshipById(ds: Dataset): Record<string, Autoship> { return Object.fromEntries(ds.autoships.map((a) => [a.id, a])); }
export function ordersFor(ds: Dataset, buyerId: string): Order[] { return ds.orders.filter((o) => o.buyerId === buyerId); }
