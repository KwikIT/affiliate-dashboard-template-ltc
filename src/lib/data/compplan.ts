/**
 * New U Life Compensation Plan — Control Document v11.2 (July 2026).
 * Every number here is transcribed from the plan. Never invent rank names, thresholds or percentages.
 */

export interface Rank {
  idx: number;            // 0-based ladder position
  name: string;
  abbr: string;
  rankTypeID: number;
  wklq: number;           // Weak-leg team qualification volume (rolling 5 weeks)
  psLeft: number;         // Active personally sponsored reps required on left leg
  psRight: number;        // ... on right leg
  psActive: number;       // Total personally sponsored active reps required
  psCoach: number;        // PS reps paid as Coach or above
  psAmb: number;          // PS reps paid as Ambassador or above
}

export const RANKS: Rank[] = [
  { idx: 0,  name: "Associate",             abbr: "A",    rankTypeID: 5,  wklq: 0,         psLeft: 0, psRight: 0, psActive: 0,  psCoach: 0, psAmb: 0 },
  { idx: 1,  name: "Promoter",              abbr: "P",    rankTypeID: 10, wklq: 0,         psLeft: 1, psRight: 1, psActive: 0,  psCoach: 0, psAmb: 0 },
  { idx: 2,  name: "Executive Promoter",    abbr: "EP",   rankTypeID: 14, wklq: 2500,      psLeft: 1, psRight: 1, psActive: 0,  psCoach: 0, psAmb: 0 },
  { idx: 3,  name: "Coordinator",           abbr: "CO",   rankTypeID: 15, wklq: 5000,      psLeft: 2, psRight: 2, psActive: 0,  psCoach: 0, psAmb: 0 },
  { idx: 4,  name: "Executive Coordinator", abbr: "EC",   rankTypeID: 19, wklq: 7500,      psLeft: 2, psRight: 2, psActive: 0,  psCoach: 0, psAmb: 0 },
  { idx: 5,  name: "Coach",                 abbr: "C",    rankTypeID: 20, wklq: 10000,     psLeft: 3, psRight: 3, psActive: 0,  psCoach: 0, psAmb: 0 },
  { idx: 6,  name: "Life Coach",            abbr: "LC",   rankTypeID: 25, wklq: 20000,     psLeft: 3, psRight: 3, psActive: 0,  psCoach: 0, psAmb: 0 },
  { idx: 7,  name: "Ambassador",            abbr: "AMB",  rankTypeID: 30, wklq: 50000,     psLeft: 3, psRight: 3, psActive: 8,  psCoach: 0, psAmb: 0 },
  { idx: 8,  name: "Diamond Ambassador",    abbr: "DAMB", rankTypeID: 35, wklq: 100000,    psLeft: 3, psRight: 3, psActive: 10, psCoach: 0, psAmb: 0 },
  { idx: 9,  name: "Double Diamond",        abbr: "DD",   rankTypeID: 40, wklq: 200000,    psLeft: 3, psRight: 3, psActive: 10, psCoach: 3, psAmb: 0 },
  { idx: 10, name: "Triple Diamond",        abbr: "TD",   rankTypeID: 45, wklq: 500000,    psLeft: 3, psRight: 3, psActive: 10, psCoach: 5, psAmb: 0 },
  { idx: 11, name: "Platinum Diamond",      abbr: "PD",   rankTypeID: 50, wklq: 1000000,   psLeft: 3, psRight: 3, psActive: 10, psCoach: 5, psAmb: 2 },
];

export const rankByName = (name: string): Rank => RANKS.find((r) => r.name === name) ?? RANKS[0];

/** Qualifications */
export const ACTIVE_PVQ = 140;            // Active = ≥140 PV-Q in the rolling 5-week qualification period
export const TEAM_COMM_PVQ_COACH = 280;   // Coach+ needs ≥280 PV-Q for Team Commissions
export const CYCLE_STRONG = 600;          // BCV per cycle, strong leg
export const CYCLE_WEAK = 400;            // BCV per cycle, weak leg
export const CYCLE_CAP = 600;             // cycles per period
export const CARRYOVER_CAP = 1_000_000;   // BCV per leg

/** Team Commissions — $ per cycle by Paid-As rank */
export function cycleValue(rankIdx: number): number {
  if (rankIdx <= 0) return 0;
  if (rankIdx === 1) return 15;           // Promoter
  if (rankIdx <= 4) return 20;            // EP, CO, EC
  return 30;                              // Coach and above (DD/TD/PD lift to 32/34/36 only at the cycle cap)
}

/** Retail Commissions — % of QV on personally sponsored customers' orders, by CV-Q tier, plus product credits */
export const RETAIL_TIERS = [
  { min: 0,    max: 599.99,  pct: 0.20, credits: 0 },
  { min: 600,  max: 1999.99, pct: 0.25, credits: 50 },
  { min: 2000, max: 3999.99, pct: 0.30, credits: 100 },
  { min: 4000, max: Infinity, pct: 0.35, credits: 200 },
];
export function retailTier(cvq: number) {
  return RETAIL_TIERS.find((t) => cvq >= t.min && cvq <= t.max) ?? RETAIL_TIERS[0];
}

/** Coaching Bonus — differential % of PACK by Paid-As rank (Executive Promoter and above) */
export function coachingPct(rankIdx: number): number {
  switch (rankIdx) {
    case 2: return 0.10;  // Executive Promoter
    case 3: return 0.15;  // Coordinator
    case 4: return 0.20;  // Executive Coordinator
    case 5: return 0.25;  // Coach
    case 6: return 0.20;  // Life Coach
    case 7: return 0.05;  // Ambassador
    default: return rankIdx >= 8 ? 0.05 : 0;
  }
}

/** Matching Bonus — % of downline Team Commissions by sponsorship level, by Paid-As rank */
export function matchingPcts(rankIdx: number): number[] {
  switch (rankIdx) {
    case 3: case 4: return [0.10];
    case 5: return [0.15, 0.10];
    case 6: return [0.15, 0.10, 0.05];
    case 7: return [0.15, 0.10, 0.05, 0.05];
    default: return rankIdx >= 8 ? [0.15, 0.10, 0.05, 0.05, 0.05] : [];
  }
}

/** Monthly bonuses */
export const CORE_BONUS = { ps: 5, psQV: 125, maxRankIdx: 6, flat: 150, extra: 250, extraPS: 2 };
export const POOL_PCT = 0.005; // Velocity, Leadership and Presidential pools each set aside 0.5% of CCV
export function leadershipShares(rankIdx: number): number { return rankIdx >= 7 ? 9 : rankIdx === 6 ? 6 : rankIdx === 5 ? 3 : 0; }
export function presidentialShares(rankIdx: number): number { return rankIdx === 8 ? 2 : rankIdx === 9 ? 3 : rankIdx === 10 ? 4 : rankIdx === 11 ? 6 : 0; }

/** Payout mechanics */
export const CHECK_FEE = 1.5;
export const MIN_CHECK = 20;

/** Enrollment packs — PACK flat dollar amounts from the plan */
export const PACKS = { Associate: 20, Promoter: 60, Coach: 120 } as const;

/** New U Rewards (Autoship Loyalty) */
export const LOYALTY_TIERS = [
  { status: "Member",   months: 0,  perks: ["Standard autoship pricing"] },
  { status: "Bronze",   months: 3,  perks: ["Free shipping on autoship", "Early access to promotions"] },
  { status: "Silver",   months: 6,  perks: ["Free shipping", "25 product credits each order", "Birthday gift"] },
  { status: "Gold",     months: 9,  perks: ["Free shipping", "50 product credits each order", "Gold bonus product twice a year"] },
  { status: "Platinum", months: 12, perks: ["Free shipping", "75 product credits each order", "Platinum bonus product quarterly", "Priority support line"] },
] as const;
export const LOYALTY_MIN_QV = 140;  // a qualifying autoship order must carry more than 140 QV
export const LOYALTY_STRIKES = 3;   // 3 missed months in 12 resets the streak

export const BONUS_TYPES = [
  { key: "retail",     name: "Retail Commissions",  period: "Weekly",  tree: "Sponsorship", clawback: true },
  { key: "firstOrder", name: "First Order Bonus",   period: "Weekly",  tree: "Sponsorship", clawback: true },
  { key: "coaching",   name: "Coaching Bonus",      period: "Weekly",  tree: "Sponsorship", clawback: true },
  { key: "team",       name: "Team Commissions",    period: "Weekly",  tree: "Placement",   clawback: false },
  { key: "matching",   name: "Matching Bonus",      period: "Weekly",  tree: "Sponsorship", clawback: true },
  { key: "core",       name: "Core Bonus",          period: "Monthly", tree: "Sponsorship", clawback: false },
  { key: "velocity",   name: "Velocity Pool",       period: "Monthly", tree: "—",           clawback: false },
  { key: "leadership", name: "Leadership Pool",     period: "Monthly", tree: "—",           clawback: false },
  { key: "presidential", name: "Presidential Pool", period: "Monthly", tree: "—",           clawback: false },
] as const;
export type BonusKey = (typeof BONUS_TYPES)[number]["key"];
