// NEWU's wiring for @kwikit/obo (order on behalf). The routes under /api/obo use these.

import { BffError } from "@kwikit/bff-core";
import type { Genealogy } from "@kwikit/bydesign-client/genealogy";
import { DEFAULT_ATTRIBUTE_NAMES, oboConfig, oboTreeRule, withOboAttribution, type AttributingStore, type DownlineLookup, type OboConfig, type OboMember, type TreeRule } from "@kwikit/obo";
import { byDesignClient } from "./bydesign/client";
import { createNewuGenealogy } from "./bydesign/downline";
import { repFacts } from "./bydesign/repFacts";
import { walletService } from "./wallet";

let shared: Genealogy | undefined;

// One genealogy per server instance, so the picker's search and the recipients check share its
// downline cache. Throws BffError NOT_CONFIGURED when the BYDESIGN_API_* env vars are missing.
export function oboGenealogy(): Genealogy {
  if (shared) return shared;
  shared = createNewuGenealogy(byDesignClient());
  return shared;
}

// A downline member with what BD01 adds: the sponsor (DownlineLookup sends no parent, so OBO_TREE_RULE=direct
// needs it), the rep status and the market. The member comes from the downline first, so BD01 is only ever
// called for someone already in it: one call per checked target, cached by the client.
export type NewuOboMember = OboMember & { market: string | null };

export function newuOboDownline(genealogy: Pick<Genealogy, "findDownlineMember"> = oboGenealogy(), bd = byDesignClient): DownlineLookup {
  return {
    async findDownlineMember(repDid, target) {
      const member = await genealogy.findDownlineMember(repDid, target);
      if (!member) return null;
      const facts = await repFacts(bd(), member.repDid);
      const result: NewuOboMember = {
        ...member,
        parentRepDid: member.parentRepDid ?? facts?.sponsorRepDid ?? null,
        status: facts?.status ?? null,
        market: facts?.market ?? null,
      };
      return result;
    },
  };
}

export function newuMemberMarket(member: OboMember): string | null {
  return (member as Partial<NewuOboMember>).market ?? null;
}

// Null when OBO_STORE_URL is unset: the picker still works, but recipients come back eligible: false.
// A malformed value throws instead of falling back, so a mistyped OBO_TREE_RULE=direct never becomes "any".
export function newuOboConfig(): OboConfig | null {
  try {
    return oboConfig();
  } catch (err) {
    throw new BffError("NOT_CONFIGURED", { upstream: "obo", detail: err instanceof Error ? err.message : "invalid OBO config" });
  }
}

// OBO attribution on ingest (the orders intake's store, wrapped): an allowed OBO order is credited to the
// recipient (rep_source "obo"); a refused or unverifiable one gets no rep rather than the payer's.
// Needs only ByDesign (and OBO_TREE_RULE), not OBO_STORE_URL. The genealogy is created on first use, so
// a missing BYDESIGN_API_* only fails OBO orders (503, Shopify retries), never the rest of the intake.
//
// The recipient's wallet uuid → RepDID comes from the wallet service's verified linkage (ORDS
// WALLET_GATEWAY_REP_PATH, checked against ByDesign DistributorUUID / email). Without that linkage, OBO
// orders are stored with no rep ("incomplete"); the intake fills it on a later event or re-sync.
export function withNewuOboAttribution<S extends AttributingStore>(store: S): S {
  let treeRule: TreeRule;
  try {
    treeRule = oboTreeRule();
  } catch (err) {
    throw new BffError("NOT_CONFIGURED", { upstream: "obo", detail: err instanceof Error ? err.message : "invalid OBO_TREE_RULE" });
  }
  let walletLinked = false;
  try {
    walletLinked = walletService().status().repDidForWallet;
  } catch {
    // Misconfigured wallet: OBO orders stay "incomplete" instead of failing the intake.
  }
  return withOboAttribution(store, {
    resolveRecipientRepDid: walletLinked ? (uuid: string) => walletService().repDidForWallet(uuid) : undefined,
    names: DEFAULT_ATTRIBUTE_NAMES,
    // Created on first use (see above). Adds the sponsor from BD01, so OBO_TREE_RULE=direct works here too.
    downline: { findDownlineMember: (repDid: string, target: string | null | undefined) => newuOboDownline().findDownlineMember(repDid, target) },
    treeRule,
  });
}
