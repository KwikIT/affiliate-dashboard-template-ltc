// Is a bonus period committed? Only ByDesign says (Rron, Q11, control document v11.2):
// - ByDesign times are Eastern Time; the weekly period runs Saturday → Friday, the qualification period is a
//   rolling 5 weeks, monthly bonuses use the weeks in the month by period end date. None of this is
//   hard-coded here: periods are ByDesign's own ids and labels (sync-core periods.ts).
// - The commit day and time aren't documented, so a period is committed when the API says so:
//   IsCommittedPeriod on api/Personal/Rep/BonusVolumeResearch, or its bonus run in the Commissions API.
//
// Sandbox (F4, 2026-12-07): IsCommittedPeriod is a top-level boolean of BonusVolumeResearch's Value, and the
// route needs Type, BCQualID, VolumeTypeID, CompQualAgentID and PeriodType (404 without them); the values come
// from a GetBusinessSnapshotReport tile's DetailsLink. Typed call: getBonusVolumeResearch() in ./personal.ts.
// The tolerant reader below stays for callers that pass partial params.

import { assertRepDID, type ByDesignClient } from "@kwikit/bydesign-client";

export interface BonusVolumeResearchQuery {
  Type?: string | number;
  BCQualID?: string | number;
  VolumeTypeID?: string | number;
  CompQualAgentID?: string | number;
  PeriodType?: string | number;
  localeID?: number;
}

// True / false as ByDesign sends it, or null when the answer has no IsCommittedPeriod (unknown: show the
// period as pending, never as committed).
export async function isCommittedPeriod(bd: ByDesignClient, repDid: string, query: BonusVolumeResearchQuery = {}): Promise<boolean | null> {
  assertRepDID(repDid);
  const body = await bd.get<unknown>("api/Personal/Rep/BonusVolumeResearch", { params: { repDID: repDid, ...query } });
  return readIsCommitted(body);
}

// IsCommittedPeriod anywhere in the body (case-insensitive key). Several rows that disagree: null.
export function readIsCommitted(body: unknown): boolean | null {
  const found = new Set<boolean>();
  const walk = (value: unknown, depth: number) => {
    if (depth > 6 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) return value.forEach((v) => walk(v, depth + 1));
    for (const [key, v] of Object.entries(value)) {
      if (key.toLowerCase() === "iscommittedperiod") {
        const flag = typeof v === "boolean" ? v : v === 1 || v === "1" || v === "true" ? true : v === 0 || v === "0" || v === "false" ? false : null;
        if (flag !== null) found.add(flag);
      } else walk(v, depth + 1);
    }
  };
  walk(body, 0);
  return found.size === 1 ? [...found][0] : null;
}
