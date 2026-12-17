// Scope predicates as Drizzle WHERE clauses. Map each column role to the table's column once:
//
//   const orderScope = { rep: shopifyOrders.repDid, sponsor: shopifyOrders.sponsorRepDid, noteAttributes: shopifyOrders.noteAttributes };
//   db.select().from(shopifyOrders).where(scopeWhere(ownOrders(scope), orderScope));
//
// Combine with the route's own filters through and(...). A predicate whose column isn't mapped throws:
// that's a wiring bug, and silently dropping the filter would leak every rep's rows.

import { eq, inArray, sql, type Column, type SQL } from "drizzle-orm";
import type { ScopeColumn, ScopePredicate } from "../predicates";

export type ScopeColumns = { rep: Column } & Partial<Record<Exclude<ScopeColumn, "rep">, Column>>;

export function scopeWhere(predicate: ScopePredicate, columns: ScopeColumns): SQL {
  switch (predicate.kind) {
    case "none":
      return sql`false`;
    case "eq":
      return eq(column(columns, predicate.column), predicate.value);
    case "in":
      return inArray(column(columns, predicate.column), predicate.values);
    case "contains":
      return sql`${column(columns, predicate.column)} @> ${JSON.stringify(predicate.value)}::jsonb`;
  }
}

function column(columns: ScopeColumns, role: ScopeColumn): Column {
  const found = columns[role];
  if (!found) throw new Error(`scopeWhere: no column mapped for "${role}"`);
  return found;
}
