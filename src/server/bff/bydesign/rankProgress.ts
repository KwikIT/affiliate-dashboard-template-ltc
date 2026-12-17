// The signed-in rep's ranks and what each rank still needs, live from ByDesign ("Your climb to …" card).
// Ported from newulife-backoffice (API04, commit c4f72fb).
//
// Sources:
// - Requirements per rank: Personal/Rep/RankProgressRequirements (every rank, lowest first).
// - Paid-as rank: Personal/Rep/RankSummary (CurrentPeriodRank, a rank name).
// - Lifetime rank: rep info (RankTypeID). RankSummary.HighestRank came back empty in the sandbox.
// - Weekly and five-week leg volume: api/commissions/volumeReport. ByDesign sends two rows per week:
//   "Volume Week … thru …" (that week) and "Qualification Volume … thru …" (the rolling five weeks).
//
// Rank thresholds (weaker-leg QV per rank) stay in lib/data/compplan.ts: they match ByDesign's
// "Required" values, and the page needs them for every rank, not only the ones ByDesign lists.

import type { ByDesignClient, VolumeEntry } from "@kwikit/bydesign-client";
import { RANKS } from "@/lib/data/compplan";
import { byDesignClient } from "./client";
import { getRankProgressRequirements, getRankSummary, type RankProgressRequirements } from "./personal";

export interface RankRequirement {
  // ByDesign's wording, e.g. "PS Active in Left Leg".
  label: string;
  have: number;
  need: number;
  met: boolean;
}

export interface RankProgress {
  // Index into RANKS. Null when ByDesign has no paid-as rank for the current period.
  paidAsRankIdx: number | null;
  lifetimeRankIdx: number | null;
  // Bonus period the paid-as rank is for, e.g. "07/25/2026 - 07/31/2026".
  period: string | null;
  // Weaker-leg QV over the rolling five weeks, read from the rank requirements. Null when no rank lists it.
  weakerLegQv: number | null;
  // Requirements by RANKS index. Ranks ByDesign doesn't list are missing.
  requirements: Record<number, RankRequirement[]>;
  // QV per leg over the newest rolling five weeks. Null when ByDesign has no qualification volume yet.
  legQv: { left: number; right: number } | null;
  // Up to the five newest volume weeks, newest first. Dates as YYYY-MM-DD.
  rollingWeeks: { startDate: string; endDate: string; left: number; right: number }[];
}

// The requirement that carries the rep's weaker-leg volume. ByDesign words it differently per rank:
// "Weak Leg Team Qualification Volume (WKL-Q)", "GV in LVL during a 5-week Rolling Period".
const WEAKER_LEG_QV = /WKL-Q|GV in LVL/i;

const ROLLING_WEEKS = 5;

// Rejects with BffError NOT_CONFIGURED when ByDesign env vars are missing.
export async function loadRankProgress(repDID: string, client?: ByDesignClient): Promise<RankProgress> {
  const bd = client ?? byDesignClient();
  const [ranks, summary, rep, volumes] = await Promise.all([
    getRankProgressRequirements(bd, repDID),
    getRankSummary(bd, repDID),
    bd.getRepInfo(repDID),
    bd.getVolumeReport(repDID),
  ]);

  const qualification = newest(volumes, "Qualification Volume")[0];
  return {
    paidAsRankIdx: rankIdxByName(summary.CurrentPeriodRank),
    lifetimeRankIdx: rankIdxByTypeId(rep.RankTypeID),
    period: summary.CurrentPeriodDescription || null,
    weakerLegQv: weakerLegQv(ranks),
    requirements: requirementsByRank(ranks),
    legQv: qualification ? legs(qualification) : null,
    rollingWeeks: newest(volumes, "Volume Week").slice(0, ROLLING_WEEKS).map((week) => ({
      startDate: (week.periodStart ?? "").slice(0, 10),
      endDate: (week.periodEnd ?? "").slice(0, 10),
      ...legs(week),
    })),
  };
}

// Rows of one kind ("Volume Week" or "Qualification Volume") that have dates, newest first.
function newest(rows: VolumeEntry[], kind: string): VolumeEntry[] {
  return rows
    .filter((row) => row.description.startsWith(kind) && row.periodEnd)
    .sort((a, b) => b.periodEnd!.localeCompare(a.periodEnd!));
}

// LV and RV are the left and right leg columns.
function legs(row: VolumeEntry): { left: number; right: number } {
  const column = (name: string) => row.volumes.find((v) => v.column === name)?.value ?? 0;
  return { left: column("LV"), right: column("RV") };
}

function requirementsByRank(ranks: RankProgressRequirements[]): Record<number, RankRequirement[]> {
  const byRank: Record<number, RankRequirement[]> = {};
  for (const rank of ranks) {
    const idx = rankIdxByTypeId(rank.RankTypeId);
    if (idx === null) continue;
    byRank[idx] = (rank.Requirements ?? [])
      // Required 0 marks an informational row (e.g. "Organic Rank"), not something to reach.
      .filter((r) => r.Required > 0)
      .map((r) => ({ label: r.AgentDescription, have: r.Value, need: r.Required, met: r.IsAchieved }));
  }
  return byRank;
}

function weakerLegQv(ranks: RankProgressRequirements[]): number | null {
  for (const rank of ranks) {
    const requirement = rank.Requirements?.find((r) => WEAKER_LEG_QV.test(r.AgentDescription));
    if (requirement) return requirement.Value;
  }
  return null;
}

function rankIdxByTypeId(rankTypeId: number): number | null {
  return RANKS.find((r) => r.rankTypeID === rankTypeId)?.idx ?? null;
}

function rankIdxByName(name: string): number | null {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return null;
  return RANKS.find((r) => r.name.toLowerCase() === wanted)?.idx ?? null;
}
