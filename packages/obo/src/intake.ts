// OBO attribution on ingest: wraps the orders intake's store so each order's OBO attributes are decided
// (attributeOboOrder) before it is written. Structural types only: no dependency on the intake package.
//
//   - not an OBO order (or EBO): the intake's own attribution, unchanged;
//   - "allowed": rep = the recipient, rep_source = OBO_REP_SOURCE (the payer stays in the note attributes);
//   - "rejected" / "incomplete": no rep. The order paid by A for someone else is never credited to A
//     by the buyer's metafield, and an empty rep can still be filled by a later event or re-sync;
//   - the lookup throws (ByDesign or wallet down): rethrown, so the webhook answers 503 and Shopify retries.
//     The intake keeps an attribution once stored, so a guess here would be permanent.

import { log } from "@kwikit/bff-core";
import { readOboAttributes, type NoteAttribute } from "./attributes";
import type { OboAttributeNames, TreeRule } from "./config";
import { OBO_REP_SOURCE } from "./orders";
import type { DownlineLookup } from "./authorize";
import { attributeOboOrder, type OboValidation } from "./validate";

export interface OboOrderLike {
  shopifyOrderId?: string;
  noteAttributes: readonly NoteAttribute[];
}

export interface RepAttribution {
  repDid: string | null;
  repSource: string | null;
}

export interface AttributingStore {
  upsertOrder(order: OboOrderLike, attribution: RepAttribution): Promise<boolean>;
}

export interface OboAttributionOptions {
  names: OboAttributeNames;
  downline: DownlineLookup;
  // Brand hook, as in validateObo. Unset: OBO orders get no rep ("incomplete") until the brand has one.
  resolveRecipientRepDid?: (walletUuid: string) => Promise<string | null>;
  treeRule?: TreeRule;
}

export function withOboAttribution<S extends AttributingStore>(store: S, options: OboAttributionOptions): S {
  return {
    ...store,
    async upsertOrder(order: OboOrderLike, attribution: RepAttribution) {
      const outcome = await decide(order, options);
      if (outcome.result !== "skipped") {
        log(outcome.result === "allowed" ? "info" : "warn", "obo.attribution", {
          shopifyOrderId: order.shopifyOrderId ?? null,
          result: outcome.result,
          reason: outcome.reason,
        });
      }
      return store.upsertOrder(order, oboAttribution(attribution, outcome));
    },
  };
}

// The attribution to store for an order, given the intake's own and the OBO decision.
export function oboAttribution<A extends RepAttribution>(attribution: A, outcome: OboValidation): A {
  if (outcome.result === "skipped") return attribution;
  if (outcome.result === "allowed") return { ...attribution, repDid: outcome.recipientRepDid, repSource: OBO_REP_SOURCE };
  return { ...attribution, repDid: null, repSource: null };
}

async function decide(order: OboOrderLike, options: OboAttributionOptions): Promise<OboValidation> {
  const { names, downline, resolveRecipientRepDid, treeRule } = options;
  if (!resolveRecipientRepDid) {
    const read = readOboAttributes(order.noteAttributes, names);
    if (read.kind === "obo" && read.attributes.type === "obo") return { result: "incomplete", reason: "no wallet to RepDID lookup configured" };
  }
  return attributeOboOrder(order.noteAttributes, names, {
    downline,
    treeRule,
    // Only reached for EBO / non-OBO orders, which never resolve a wallet.
    resolveRecipientRepDid: resolveRecipientRepDid ?? (async () => null),
  });
}
