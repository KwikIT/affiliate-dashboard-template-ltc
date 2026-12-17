// Query predicates for rep-keyed tables, so routes never write `WHERE rep_did = …` by hand.
//
// ORM-agnostic: each predicate is plain data naming a column role ("rep", "sponsor", "noteAttributes"),
// and the app maps roles to its columns. With Drizzle, "@kwikit/rep-scope/drizzle" turns one into a
// WHERE clause (scopeWhere). The value always comes from the scope, i.e. from the session.

import type { RepScope } from "./scope";

// Default note attribute where the storefront stamps the paying rep on an OBO order (see @kwikit/obo).
export const DEFAULT_PAYER_ATTRIBUTE = "__obo_payer_rep_did";

export type ScopeColumn = "rep" | "sponsor" | "noteAttributes";

export type ScopePredicate =
  // column = value
  | { kind: "eq"; column: "rep" | "sponsor"; value: string; shape: PredicateShape }
  // column IN values (never empty: an empty set becomes "none")
  | { kind: "in"; column: "rep"; values: string[]; shape: PredicateShape }
  // JSONB containment: column @> value
  | { kind: "contains"; column: "noteAttributes"; value: { name: string; value: string }[]; shape: PredicateShape }
  // Matches nothing.
  | { kind: "none"; shape: PredicateShape };

export type PredicateShape = "own" | "referred" | "placedForOthers" | "downline";

// Orders the rep placed themself (attributed to them on ingest).
export function ownOrders(scope: RepScope): ScopePredicate {
  return { kind: "eq", column: "rep", value: scope.self, shape: "own" };
}

// Orders from customers the rep referred (the rep is the order's sponsor).
export function referredOrders(scope: RepScope): ScopePredicate {
  return { kind: "eq", column: "sponsor", value: scope.self, shape: "referred" };
}

// Orders the rep paid for on behalf of someone else (OBO), matched on the storefront's payer attribute.
export function placedForOthers(scope: RepScope, payerAttribute: string = DEFAULT_PAYER_ATTRIBUTE): ScopePredicate {
  return { kind: "contains", column: "noteAttributes", value: [{ name: payerAttribute, value: scope.self }], shape: "placedForOthers" };
}

// Orders attributed to anyone in the rep's downline (per the tree rule), the rep excluded.
// Loads the downline (once per scope); throws when ByDesign fails.
export async function downlineOrders(scope: RepScope): Promise<ScopePredicate> {
  const ids = [...(await scope.downlineIds())];
  return ids.length ? { kind: "in", column: "rep", values: ids, shape: "downline" } : { kind: "none", shape: "downline" };
}
