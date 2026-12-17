// Props for the dashboard widgets. Every number is live from ByDesign (see page.tsx); comp-plan
// constants (rank thresholds, cycle sizes and values) come from lib/data/compplan.ts.

/** One widget's data, or the rep-safe message to show instead. Exactly one of the two is set. */
export interface Live<T> {
  data: T | null;
  error: string | null;
}

export interface TeamCommissions {
  /** The newest Team Commissions run; 0 when ByDesign has none yet. */
  amount: number;
  /** Worked out from the amount and the paid-as rank's cycle value; ByDesign doesn't send it. */
  cycles: number;
  cycleValue: number;
  paidAsRankName: string;
  /** This commission week's volume on each binary leg. Carry-in isn't available, so it isn't included. */
  legVolumes: { left: number; right: number };
  /** Volume one cycle takes from each leg. */
  cycle: { strong: number; weak: number };
}

export interface RankRequirementLite { label: string; have: number; need: number; met: boolean }

export interface RankClimb {
  paidAsRankIdx: number;
  lifetimeRankIdx: number;
  /** Weaker-leg QV over the rolling five weeks. */
  weakerLegQv: number;
  /** QV per leg over the rolling five weeks. */
  legQv: { left: number; right: number };
  /** ByDesign's requirements, by index into `ranks`. Ranks ByDesign doesn't list are missing. */
  requirements: Record<number, RankRequirementLite[]>;
  /** Up to five volume weeks, newest first: volume that arrived on each leg. */
  rollingWeeks: { start: string; end: string; left: number; right: number }[];
  /** Every rank, lowest first, with its weaker-leg QV threshold. */
  ranks: { idx: number; name: string; wklq: number }[];
}
