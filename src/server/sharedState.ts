// The app's shared state (@kwikit/shared-state): locks and rate limits that every server instance sees.
// Redis when REDIS_URL is set (the same instance as session revocation, under its own key prefix),
// otherwise in memory: fine for `npm run dev`, wrong when deployed (each instance would hold "the" lock).

import { Redis } from "ioredis";
import { log } from "@kwikit/bff-core";
import { createSharedState, type SharedState } from "@kwikit/shared-state";

// Longer than the session store's bounds: sync jobs can wait a moment, a page can't.
const COMMAND_TIMEOUT_MS = 2_000;
const CONNECT_TIMEOUT_MS = 5_000;

let shared: SharedState | undefined;

export function sharedState(env = process.env): SharedState {
  if (shared) return shared;
  const prefix = `${env.REDIS_KEY_PREFIX || "nul-dashboard:"}state:`;
  if (env.REDIS_URL) {
    const client = new Redis(env.REDIS_URL, { commandTimeout: COMMAND_TIMEOUT_MS, connectTimeout: CONNECT_TIMEOUT_MS, maxRetriesPerRequest: 1 });
    client.on("error", (err) => log("error", "redis.error", { cause: err.name }));
    shared = createSharedState({ redis: client, prefix });
  } else {
    shared = createSharedState({ prefix });
  }
  return shared;
}
