import type { Metadata } from "next";
import { BffError, log } from "@kwikit/bff-core";
import { requireAuth } from "@/lib/auth";
import { CYCLE_STRONG, CYCLE_WEAK, RANKS, cycleValue } from "@/lib/data/compplan";
import { cx } from "@/lib/format";
import { loadCurrentVolumes, type CurrentVolumes } from "@/server/bff/bydesign/currentVolumes";
import { loadRankProgress, type RankProgress } from "@/server/bff/bydesign/rankProgress";
import { RankClimbCard } from "./RankClimbCard";
import { TeamCommissionsCard } from "./TeamCommissionsCard";
import type { Live, RankClimb, TeamCommissions } from "./shared";
import s from "./dashboard.module.css";

export const metadata: Metadata = { title: "Dashboard" };

// One widget's data, or a rep-safe message. Details go to the logs, never to the page.
async function live<T>(name: string, load: () => Promise<T>): Promise<Live<T>> {
  try {
    return { data: await load(), error: null };
  } catch (err) {
    const error = err instanceof BffError ? err : new BffError("INTERNAL");
    if (error.code !== "NOT_CONFIGURED") log("error", `${name}_failed`, { code: error.code });
    return { data: null, error: error.message };
  }
}

function rankClimb(rank: RankProgress): RankClimb {
  // No paid-as rank for the period means the rep is paid as Associate.
  const paidAsRankIdx = rank.paidAsRankIdx ?? 0;
  return {
    paidAsRankIdx,
    lifetimeRankIdx: rank.lifetimeRankIdx ?? paidAsRankIdx,
    weakerLegQv: rank.weakerLegQv ?? 0,
    legQv: rank.legQv ?? { left: 0, right: 0 },
    requirements: rank.requirements,
    rollingWeeks: rank.rollingWeeks.map((w) => ({ start: w.startDate, end: w.endDate, left: w.left, right: w.right })),
    ranks: RANKS.map((r) => ({ idx: r.idx, name: r.name, wklq: r.wklq })),
  };
}

function teamCommissions(volumes: CurrentVolumes, paidAsRankIdx: number): TeamCommissions {
  const amount = volumes.teamCommissions?.amount ?? 0;
  const perCycle = cycleValue(paidAsRankIdx);
  return {
    amount,
    // Team Commissions = cycles × the paid-as rank's cycle value.
    cycles: perCycle > 0 ? Math.round(amount / perCycle) : 0,
    cycleValue: perCycle,
    paidAsRankName: RANKS[paidAsRankIdx]?.name ?? RANKS[0].name,
    legVolumes: { left: volumes.left, right: volumes.right },
    cycle: { strong: CYCLE_STRONG, weak: CYCLE_WEAK },
  };
}

export default async function Page() {
  const { repDid } = await requireAuth();
  const [rank, volumes] = await Promise.all([
    live("rank_progress", () => loadRankProgress(repDid)),
    live("current_volumes", () => loadCurrentVolumes(repDid)),
  ]);

  const climb: Live<RankClimb> = rank.data ? { data: rankClimb(rank.data), error: null } : { data: null, error: rank.error };
  // The cycle value depends on the paid-as rank, so the hero needs both.
  const team: Live<TeamCommissions> = volumes.data && climb.data
    ? { data: teamCommissions(volumes.data, climb.data.paidAsRankIdx), error: null }
    : { data: null, error: volumes.error ?? climb.error };

  return (
    <main className={cx("nf-main", s.main)}>
      <TeamCommissionsCard {...team} />
      <RankClimbCard {...climb} />
    </main>
  );
}
