// The two OBO listings, built on @kwikit/rep-scope so the rep always comes from the request's scope
// (i.e. the session), never from a param.
//
//   - "Placed for others": orders the rep paid for, matched on the theme's payer attribute (JSONB
//     containment). Includes orders whose recipient was refused: the rep still paid for them.
//   - "Placed for me": orders attributed to the rep by OBO on ingest (withOboAttribution sets
//     rep = recipient and rep_source = OBO_REP_SOURCE). Only "allowed" orders, never a guess.
//
// ORM-agnostic: each returns rep-scope predicates. With Drizzle, "@kwikit/obo/drizzle" turns them into
// WHERE clauses (placedForOthersWhere, placedForMeWhere).

import { ownOrders, placedForOthers as payerPredicate, type RepScope, type ScopePredicate } from "@kwikit/rep-scope";
import { readOboAttributes, type NoteAttribute, type OboType } from "./attributes";
import type { OboAttributeNames } from "./config";

// rep_source written on orders that OBO attributed to the recipient.
export const OBO_REP_SOURCE = "obo";

export function placedForOthers(scope: RepScope, names: OboAttributeNames): ScopePredicate {
  return payerPredicate(scope, names.payerRepDid);
}

// Both parts must apply: the rep-scope predicate (rep = the scope's rep) and rep_source = OBO_REP_SOURCE.
export interface PlacedForMe {
  predicate: ScopePredicate;
  repSource: typeof OBO_REP_SOURCE;
}

export function placedForMe(scope: RepScope): PlacedForMe {
  return { predicate: ownOrders(scope), repSource: OBO_REP_SOURCE };
}

export interface PlacedOrderSummary {
  type: "OBO" | "EBO" | null;
  recipientName: string | null;
}

// Type and recipient for one listed order, read from the configured keys only (AVA's listing read
// __obo_type / obo_type, which the theme never writes, so its type column was always empty).
export function summarizePlacedOrder(
  noteAttributes: readonly NoteAttribute[] | null | undefined,
  names: OboAttributeNames,
  fallbackName: string | null = null,
): PlacedOrderSummary {
  const read = readOboAttributes(noteAttributes, names);
  if (read.kind !== "obo") return { type: null, recipientName: fallbackName };
  return { type: upper(read.attributes.type), recipientName: read.attributes.recipientName ?? fallbackName };
}

function upper(type: OboType): "OBO" | "EBO" {
  return type === "obo" ? "OBO" : "EBO";
}
