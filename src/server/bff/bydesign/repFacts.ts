// What OBO and EBO need to know about one rep beyond the downline, from BD01 (api/user/rep/{repDID}/info):
// their status, their sponsor (NEWU's DownlineLookup sends no parent) and their market.
//
// New U's rule (Sam, Nov 18): a rep with status Call Customer Service, Pre-cancellation or Suspended can't be
// an OBO target or an EBO sponsor. REP_BLOCKED_STATUSES overrides the list (comma-separated; "none" turns
// the check off). Statuses are matched ignoring case, spaces and dashes (@kwikit/obo isBlockedStatus).

import { BffError } from "@kwikit/bff-core";
import type { ByDesignClient } from "@kwikit/bydesign-client";

type Env = Record<string, string | undefined>;

export const NEWU_BLOCKED_STATUSES: readonly string[] = ["Call Customer Service", "Pre-cancellation", "Suspended"];

export function blockedRepStatuses(env: Env = process.env): readonly string[] {
  const raw = env.REP_BLOCKED_STATUSES?.trim();
  if (!raw) return NEWU_BLOCKED_STATUSES;
  if (raw.toLowerCase() === "none") return [];
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

export interface RepFacts {
  status: string | null;
  // BD01 DistributorUUID: the rep's wallet uuid, when ByDesign has it (OQ-49: not confirmed for everyone).
  walletUuid: string | null;
  email: string | null;
  sponsorRepDid: string | null;
  // ISO 3166-1 alpha-2, upper case, or null when BillCountry isn't one we can map.
  market: string | null;
}

// Null when ByDesign doesn't know the rep (callers refuse: unknown is never "allowed").
// Throws on any other upstream failure: callers answer 502.
export async function repFacts(bd: ByDesignClient, repDid: string): Promise<RepFacts | null> {
  try {
    const info = await bd.getRepInfo(repDid);
    return {
      status: text(info.RepStatusType),
      walletUuid: text(info.DistributorUUID),
      email: text(info.Email),
      sponsorRepDid: text(info.SponsorRepDID),
      market: marketCode(info.BillCountry),
    };
  } catch (err) {
    if (err instanceof BffError && err.code === "NOT_FOUND") return null;
    throw err;
  }
}

// New U's markets (Q9 store list), by the codes and names ByDesign may send in BillCountry.
const MARKETS: Record<string, string> = {
  US: "US", USA: "US", "UNITED STATES": "US", "UNITED STATES OF AMERICA": "US",
  CA: "CA", CAN: "CA", CANADA: "CA",
  MY: "MY", MYS: "MY", MALAYSIA: "MY",
  SG: "SG", SGP: "SG", SINGAPORE: "SG",
  TH: "TH", THA: "TH", THAILAND: "TH",
  HK: "HK", HKG: "HK", "HONG KONG": "HK",
  TW: "TW", TWN: "TW", TAIWAN: "TW",
  JP: "JP", JPN: "JP", JAPAN: "JP",
  KR: "KR", KOR: "KR", KOREA: "KR", "SOUTH KOREA": "KR",
  AU: "AU", AUS: "AU", AUSTRALIA: "AU",
  NZ: "NZ", NZL: "NZ", "NEW ZEALAND": "NZ",
  DE: "DE", DEU: "DE", GERMANY: "DE",
  BE: "BE", BEL: "BE", BELGIUM: "BE",
  NL: "NL", NLD: "NL", NETHERLANDS: "NL",
  GB: "GB", GBR: "GB", UK: "GB", "UNITED KINGDOM": "GB",
  CN: "CN", CHN: "CN", CHINA: "CN",
};

export function marketCode(raw: string | null | undefined): string | null {
  const value = raw?.trim().toUpperCase().replace(/\s+/g, " ");
  return value ? (MARKETS[value] ?? null) : null;
}

function text(value: unknown): string | null {
  if (typeof value === "number") return String(value);
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
