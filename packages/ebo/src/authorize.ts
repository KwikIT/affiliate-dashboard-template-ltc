// May this rep enroll a customer under that sponsor? The one place EBO decides it.
//
// The sponsor must be the acting rep or someone in their downline, as rep-scope sees it (ByDesign
// genealogy, with the scope's tree rule). The acting rep always comes from the request's scope (the
// session); the sponsor comes from the form, so it is never trusted. Every refusal is logged.
// Never guess a sponsor: anything that fails the check is refused.

import { log } from "@kwikit/bff-core";
import type { DownlineMember } from "@kwikit/bydesign-client/genealogy";
import { isBlockedStatus } from "@kwikit/obo";
import { canAccess, type RepScope } from "@kwikit/rep-scope";

export type EboRefusal = "no_sponsor" | "not_in_downline" | "sponsor_status_blocked" | "sponsor_status_unknown";

export interface SponsorStatusCheck {
  // Statuses that can't sponsor (e.g. "Suspended"); matched like @kwikit/obo's isBlockedStatus.
  blockedStatuses: readonly string[];
  // The sponsor's status as ByDesign names it, or null when unknown (refused: never guessed).
  // Throws when the lookup is down: callers answer 502.
  statusOf: (repDid: string) => Promise<string | null>;
}

// Proof the sponsor passed authorizeEbo for this acting rep. buildEnrollLink takes this, not a raw id.
export interface AuthorizedSponsor {
  readonly actingRepDid: string;
  readonly sponsorRepDid: string;
  // True when the acting rep sponsors the customer themself.
  readonly self: boolean;
}

export type EboAuthorization = { ok: true; sponsor: AuthorizedSponsor } | { ok: false; reason: EboRefusal };

// Throws when the downline can't be loaded (upstream error): callers answer 502, never "allowed".
// With statusCheck, a sponsor (the acting rep included) whose status is blocked or unknown is refused too.
export async function authorizeEbo(scope: RepScope, sponsorRepDid: string | null | undefined, statusCheck?: SponsorStatusCheck | null): Promise<EboAuthorization> {
  const sponsor = typeof sponsorRepDid === "string" ? sponsorRepDid.trim() : "";
  const refuse = (reason: EboRefusal): EboAuthorization => {
    log("warn", "ebo.refused", { reason, repDid: scope.self, sponsorRepDid: sponsor || null });
    return { ok: false, reason };
  };

  if (!sponsor) return refuse("no_sponsor");
  // "downline" access: the rep themself, or a member of their downline under the scope's tree rule.
  // Admins get nothing extra: an admin enrolls under their own downline like everyone else.
  if (!(await canAccess(scope, sponsor, "downline"))) return refuse("not_in_downline");
  if (statusCheck?.blockedStatuses.length) {
    const status = (await statusCheck.statusOf(sponsor))?.trim();
    if (!status) return refuse("sponsor_status_unknown");
    if (isBlockedStatus(status, statusCheck.blockedStatuses)) return refuse("sponsor_status_blocked");
  }
  return { ok: true, sponsor: { actingRepDid: scope.self, sponsorRepDid: sponsor, self: sponsor === scope.self } };
}

// What the sponsor picker needs from genealogy (createGenealogy in @kwikit/bydesign-client/genealogy).
export interface SponsorSearch {
  searchDownline(repDid: string, query: string | null | undefined): Promise<DownlineMember[]>;
}

// The sponsor picker's list: downline members matching the query that the scope allows (so the
// "direct" tree rule hides deeper reps here too). The acting rep is not in the list; the UI offers
// "myself" separately. Throws when ByDesign fails: show the error, never fall back to another list.
export async function searchSponsors(scope: RepScope, genealogy: SponsorSearch, query: string | null | undefined, { limit = 50 } = {}): Promise<DownlineMember[]> {
  const [members, allowed] = await Promise.all([genealogy.searchDownline(scope.self, query), scope.downlineIds()]);
  return members.filter((member) => allowed.has(member.repDid)).slice(0, limit);
}
