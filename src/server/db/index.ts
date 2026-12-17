// The app's Postgres database (Drizzle + node-postgres), one pool per server instance.
// Tables come from drizzle.config.ts's schema list; migrations live in ./drizzle.

import { BffError } from "@kwikit/bff-core";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

let shared: NodePgDatabase | undefined;

// Throws BffError NOT_CONFIGURED when DATABASE_URL is unset.
export function db(): NodePgDatabase {
  if (shared) return shared;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new BffError("NOT_CONFIGURED", { upstream: "database" });
  // Serverless: a few connections per instance. Use the provider's pooled URL in production.
  shared = drizzle(new Pool({ connectionString: url, max: 5 }));
  return shared;
}
