/** Helpers shared by the commission routes. Pure functions — safe in server and client components. */
import type { PeriodStatus } from "@/lib/data/types";
import { fmtRange } from "@/lib/format";

/** Money colour for a bonus amount given the period it belongs to. */
export function moneyKind(amount: number, status: PeriodStatus): "credit" | "debit" | "refund" | "pending" {
  if (amount < 0) return "refund";
  if (status === "Paid") return "credit";
  return "pending";
}

/** Human label for a weekly period id (`W2026-09-26`) given its start/end. */
export const periodLabel = (start: string, end: string) => fmtRange(start, end);

export interface PeriodOption { id: string; label: string; status: PeriodStatus; kind: "weekly" | "monthly"; start: string; end: string }

export type SortDir = "asc" | "desc";

export function compare(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

/** Page numbers to show in a pager: first, last, and a window around the current page. */
export function pageWindow(page: number, pages: number, span = 2): (number | "…")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out: (number | "…")[] = [1];
  const lo = Math.max(2, page - span), hi = Math.min(pages - 1, page + span);
  if (lo > 2) out.push("…");
  for (let p = lo; p <= hi; p++) out.push(p);
  if (hi < pages - 1) out.push("…");
  out.push(pages);
  return out;
}
