// An in-memory source for development, demos and tests, until the brand's real source exists.
// It takes raw records (any shape the normalisers read) so it exercises the same path a live source
// will. Not live by default: a mock must never pass for real data in production.

import { normalizeSubscription, type SubscriptionFields } from "../normalize";
import type { Subscription, SubscriptionSource } from "../types";

export interface MockSourceOptions {
  // Raw records, as an upstream would send them.
  records: readonly unknown[];
  fields?: SubscriptionFields;
  // Shown in logs and status(). Default "mock".
  name?: string;
  // Only for demos that should show the page. Default false.
  live?: boolean;
}

export function createMockSubscriptionSource(options: MockSourceOptions): SubscriptionSource {
  const name = options.name ?? "mock";
  const rows: Subscription[] = [];
  for (const record of options.records) {
    const sub = normalizeSubscription(record, { source: name, fields: options.fields });
    if (sub) rows.push(sub);
  }
  const byId = new Map(rows.map((row) => [row.id, row]));

  return {
    name,
    live: options.live ?? false,
    async listForReps(repDids) {
      const wanted = new Set(repDids);
      return rows.filter((row) => wanted.has(row.repDid)).map(copy);
    },
    async get(id) {
      const row = byId.get(id);
      return row ? copy(row) : null;
    },
  };
}

function copy(row: Subscription): Subscription {
  return structuredClone(row);
}
