/** Filter axes and row shapes shared by the overview's server page and its client component (plain module: no "use client"). */
export const PERIODS = [7, 30, 90, 365] as const;
export const LEGS = ["both", "left", "right"] as const;
export const TREES = ["personal", "binary"] as const;
export const MARKETS = ["All", "US", "Canada", "Mexico", "Japan", "Philippines"] as const;
export const keyOf = (days: number, leg: string, tree: string, market: string) => `${days}|${leg}|${tree}|${market}`;

export interface OrgSummaryRow {
  total: number; active: number; activeLeft: number; activeRight: number; totalLeft: number; totalRight: number;
  earners: number; onSubscription: number; notOnSubscription: number;
  orders: number; orderVolume: number; orderSales: number; newReps: number;
  /** Count per RANKS index */
  byRank: number[];
  mix: { family: string; qv: number; orders: number; sales: number; share: number }[];
}
export interface PersonRow {
  id: string; name: string; rank: number; pvq: number; active: boolean; autoship: string | null; lastOrderDate: string | null;
  leg: "left" | "right"; personal: boolean; market: string; joinDate: string; level: number; customers: number; earned: number;
}
