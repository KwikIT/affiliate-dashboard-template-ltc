// The OBO listings as Drizzle WHERE clauses, on top of @kwikit/rep-scope/drizzle. Map the columns once:
//
//   const cols = { rep: shopifyOrders.repDid, repSource: shopifyOrders.repSource, noteAttributes: shopifyOrders.noteAttributes };
//   db.select().from(shopifyOrders).where(placedForOthersWhere(scope, config.attributes, cols));
//   db.select().from(shopifyOrders).where(placedForMeWhere(scope, cols));

import { and, eq, type Column, type SQL } from "drizzle-orm";
import type { RepScope } from "@kwikit/rep-scope";
import { scopeWhere } from "@kwikit/rep-scope/drizzle";
import type { OboAttributeNames } from "../config";
import { placedForMe, placedForOthers } from "../orders";

export interface OboColumns {
  rep: Column;
  repSource: Column;
  noteAttributes: Column;
}

export function placedForOthersWhere(scope: RepScope, names: OboAttributeNames, columns: OboColumns): SQL {
  return scopeWhere(placedForOthers(scope, names), columns);
}

export function placedForMeWhere(scope: RepScope, columns: OboColumns): SQL {
  const { predicate, repSource } = placedForMe(scope);
  return and(scopeWhere(predicate, columns), eq(columns.repSource, repSource)) as SQL;
}
