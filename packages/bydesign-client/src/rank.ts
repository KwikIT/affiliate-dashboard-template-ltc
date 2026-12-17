// Rank progress: the requirement checklist for each rank, with achieved flags.
// Normalizer carried over from AVA (routes/reports.js: normalizeRequirement). Rank-level fields
// follow the documented RankProgressRequirementsViewModel.

import { assertRepDID, type Endpoints } from "./endpoints";
import { asBool, asInt, asStr, pick, pickArray } from "./normalize";

export interface RankRequirement {
  description: string;
  value: number | null;
  required: number | null;
  // 0–100. Computed from value/required only when ByDesign doesn't send it.
  percentage: number | null;
  isAchieved: boolean;
}

export interface RankProgress {
  rank: string | null;
  rankTypeId: number | null;
  progressPercentage: number | null;
  requirements: RankRequirement[];
}

export interface RankProgressQuery {
  localeId?: number;
  // "Monthly" or "Weekly".
  periodCalendar?: string;
  period?: "Current" | "Previous";
}

export function rankEndpoints({ get, asNum }: Endpoints) {
  function normalizeRequirement(raw: unknown): RankRequirement {
    const value = asNum(pick(raw, "Value", "CurrentValue", "Actual"));
    const required = asNum(pick(raw, "Required", "RequiredValue", "Goal"));
    let percentage = asNum(pick(raw, "Percentage", "ProgressPercentage", "PercentComplete"));
    if (percentage === null && value !== null && required !== null && required > 0) {
      percentage = Math.min(100, Math.round((value / required) * 1000) / 10);
    }
    return {
      description: asStr(pick(raw, "AgentDescription", "Description", "RequirementDescription")) ?? "Requirement",
      value,
      required,
      percentage,
      isAchieved: asBool(pick(raw, "IsAchieved", "Achieved", "IsMet")),
    };
  }

  function normalizeRankProgress(raw: unknown): RankProgress {
    return {
      rank: asStr(pick(raw, "Rank", "RankName", "RankDescription")),
      rankTypeId: asInt(pick(raw, "RankTypeId", "RankTypeID")),
      progressPercentage: asNum(pick(raw, "ProgressPercentage", "Percentage")),
      requirements: pickArray(raw, "Requirements").map(normalizeRequirement),
    };
  }

  // GET api/Commissions/RankProgressRequirements?repDID&localeID&periodCalendar&period
  // Not the tenant-customised Rep/RankProgressRequirements variant some tenants also expose.
  async function getRankProgress(repDID: string, query: RankProgressQuery = {}): Promise<RankProgress[]> {
    assertRepDID(repDID);
    const raw = await get("api/Commissions/RankProgressRequirements", {
      params: { repDID, localeID: query.localeId, periodCalendar: query.periodCalendar, period: query.period },
      cache: true,
    });
    return pickArray(raw, "Result").map(normalizeRankProgress);
  }

  return { getRankProgress, normalizeRankProgress, normalizeRequirement };
}
