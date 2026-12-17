// The signed-in rep's volume on each binary leg this week, and this week's Team Commissions, live from
// ByDesign (the blue hero on the dashboard). Ported from newulife-backoffice (API06, commit c4f72fb).
//
// Leg volume: Personal/Organization/Summary, called once per leg (leg=left, leg=right). ActiveTotal is
// the leg's volume over the date window. The window is the current commission week: Saturday to today.
// ByDesign's volume weeks run Saturday to Friday (e.g. "Volume Week 08/01/2026 thru 08/07/2026").
//
// Team Commissions: the "Team Commissions" bonus of the newest weekly run in
// api/Extranet/Commissions/Commissions. That's the current week's projected run (-2) in production;
// in the sandbox it's the 07/25/2026 run.
//
// Not available from any endpoint we can call (still mock data on the page):
// - Carry-in from previous weeks.
// - The number of cycles paid (GetEarningsByCommissionPeriod is denied to our API account).

import type { ByDesignClient, Commissions } from "@kwikit/bydesign-client";
import { byDesignClient } from "./client";
import { getOrganizationSummary } from "./personal";

export interface CurrentVolumes {
  // YYYY-MM-DD, inclusive.
  startDate: string;
  endDate: string;
  left: number;
  right: number;
  // Null when ByDesign has no Team Commissions run for the rep yet.
  teamCommissions: { period: string; amount: number } | null;
}

const SATURDAY = 6;

// "Team Commission" is the older name of the same bonus, seen on older runs.
const TEAM_COMMISSIONS = /^Team Commissions?$/i;

// Rejects with BffError NOT_CONFIGURED when ByDesign env vars are missing.
export async function loadCurrentVolumes(repDID: string, client?: ByDesignClient, today = new Date()): Promise<CurrentVolumes> {
  const bd = client ?? byDesignClient();
  const { startDate, endDate } = commissionWeek(today);
  const window = { startDate, endDate, treeType: "Binary" as const };

  const [left, right, commissions] = await Promise.all([
    getOrganizationSummary(bd, repDID, { ...window, leg: "left" }),
    getOrganizationSummary(bd, repDID, { ...window, leg: "right" }),
    bd.getCommissions(repDID),
  ]);

  return { startDate, endDate, left: left.ActiveTotal ?? 0, right: right.ActiveTotal ?? 0, teamCommissions: latestTeamCommissions(commissions) };
}

// The Team Commissions bonus of the run with the latest period end. Runs without a parsable period
// (monthly runs, labelled "June 2026") never carry Team Commissions, so they're skipped.
export function latestTeamCommissions(commissions: Commissions): CurrentVolumes["teamCommissions"] {
  const runs = new Map(commissions.bonusRuns.map((run) => [run.bonusRunId, run]));
  let latest: { period: string; amount: number; end: string } | null = null;

  for (const bonus of commissions.bonusTypes) {
    const run = runs.get(bonus.bonusRunId);
    if (!run?.periodEnd || !TEAM_COMMISSIONS.test(bonus.description.trim())) continue;
    if (!latest || run.periodEnd > latest.end) {
      latest = { period: run.description, amount: bonus.amount, end: run.periodEnd };
    }
  }
  return latest && { period: latest.period, amount: latest.amount };
}

// Saturday on or before `today`, through `today` (UTC dates).
export function commissionWeek(today: Date): { startDate: string; endDate: string } {
  const daysSinceSaturday = (today.getUTCDay() - SATURDAY + 7) % 7;
  const start = new Date(today.getTime() - daysSinceSaturday * 86_400_000);
  return { startDate: isoDate(start), endDate: isoDate(today) };
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
