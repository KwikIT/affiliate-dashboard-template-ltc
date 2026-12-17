// May this rep order for that one? The one place OBO decides it.
//
// The target must be in the payer's ByDesign downline (genealogy's findDownlineMember). The payer
// always comes from the session; the target usually comes from the URL, so it is never trusted.
// With blockedStatuses, a target whose rep status is on the list (or unknown) is refused too.
// Every refusal is logged.

import { log } from "@kwikit/bff-core";
import type { DownlineMember } from "@kwikit/bydesign-client/genealogy";
import type { TreeRule } from "./config";

// The member as the lookup returns it. status: the rep's status as ByDesign names it (BD01 RepStatusType),
// filled by the brand's lookup when it checks statuses; null or absent when unknown.
export type OboMember = DownlineMember & { status?: string | null };

export interface DownlineLookup {
  findDownlineMember(repDid: string, targetRepDid: string | null | undefined): Promise<OboMember | null>;
}

export type OboRefusal = "no_payer" | "self" | "not_in_downline" | "not_direct" | "tree_unknown" | "status_blocked" | "status_unknown";

export type OboAuthorization = { ok: true; member: OboMember } | { ok: false; reason: OboRefusal };

export interface AuthorizeOptions {
  treeRule?: TreeRule;
  // Rep statuses that can't be ordered for (e.g. "Suspended"). Matched ignoring case, spaces and dashes.
  // Empty or absent: statuses aren't checked. Set: a member with no status is refused (never guessed).
  blockedStatuses?: readonly string[];
}

// Case, spaces, dashes and underscores don't matter: "Pre-cancellation" = "pre cancellation" = "PRE_CANCELLATION".
export function normalizeStatus(status: string | null | undefined): string {
  return (status ?? "").toLowerCase().replace(/[\s_-]+/g, "");
}

// True when the status is on the blocked list. An unknown (empty) status is never "blocked" here:
// callers that check statuses refuse it separately as "status_unknown".
export function isBlockedStatus(status: string | null | undefined, blockedStatuses: readonly string[] | undefined): boolean {
  const value = normalizeStatus(status);
  return Boolean(value) && (blockedStatuses ?? []).some((blocked) => normalizeStatus(blocked) === value);
}

// Throws when the downline can't be loaded (upstream error): callers answer 502, never "allowed".
export async function authorizeObo(
  downline: DownlineLookup,
  payerRepDid: string | null | undefined,
  targetRepDid: string | null | undefined,
  { treeRule = "any", blockedStatuses }: AuthorizeOptions = {},
): Promise<OboAuthorization> {
  const payer = payerRepDid?.trim() || null;
  const target = targetRepDid?.trim() || null;
  const refuse = (reason: OboRefusal): OboAuthorization => {
    log("warn", "obo.refused", { reason, payerRepDid: payer, targetRepDid: target });
    return { ok: false, reason };
  };

  if (!payer) return refuse("no_payer");
  if (target === payer) return refuse("self");
  const member = await downline.findDownlineMember(payer, target);
  if (!member) return refuse("not_in_downline");
  if (treeRule === "direct") {
    // Without the parent we can't tell a direct recruit from a deeper one: refuse rather than guess.
    if (!member.parentRepDid) return refuse("tree_unknown");
    if (member.parentRepDid !== payer) return refuse("not_direct");
  }
  if (blockedStatuses?.length) {
    if (!member.status?.trim()) return refuse("status_unknown");
    if (isBlockedStatus(member.status, blockedStatuses)) return refuse("status_blocked");
  }
  return { ok: true, member };
}
