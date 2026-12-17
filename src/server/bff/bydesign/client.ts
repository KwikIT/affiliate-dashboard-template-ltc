// The ByDesign client the app's pages use: one per server instance, so its cache is shared across requests.
//
// Throttled on our side (Rron, Q10): at most BYDESIGN_RATE_LIMIT calls per second (default 5) across every
// instance (shared state: Redis when REDIS_URL is set). 429 and 5xx are retried with backoff and Retry-After
// by bff-core. The nightly sync has its own budget (SYNC_BYDESIGN_RATE_LIMIT, key "bydesign") on top of
// this one, and runs off-peak (see src/server/sync/config.ts).

import { BffError, log } from "@kwikit/bff-core";
import { BYDESIGN_UPSTREAM, byDesignConfig, createByDesignClient, type ByDesignClient } from "@kwikit/bydesign-client";
import { ThrottleTimeoutError } from "@kwikit/shared-state";
import { sharedState } from "@/server/sharedState";

type Env = Record<string, string | undefined>;

const DEFAULT_RATE_LIMIT = 5;
// A page waits at most this long for a slot, then answers "rate limited" instead of hanging.
const MAX_WAIT_MS = 5_000;

let shared: ByDesignClient | undefined;

// Throws BffError NOT_CONFIGURED when the BYDESIGN_API_* env vars are missing, or BYDESIGN_RATE_LIMIT is invalid.
export function byDesignClient(): ByDesignClient {
  if (shared) return shared;
  const config = byDesignConfig();
  if (!config) throw new BffError("NOT_CONFIGURED", { upstream: BYDESIGN_UPSTREAM });
  shared = createByDesignClient(config, { throttle: byDesignThrottle() });
  return shared;
}

export function byDesignRateLimit(env: Env = process.env): number {
  const raw = env.BYDESIGN_RATE_LIMIT?.trim();
  if (!raw) return DEFAULT_RATE_LIMIT;
  if (!/^\d+$/.test(raw) || Number(raw) < 1) {
    throw new BffError("NOT_CONFIGURED", { upstream: BYDESIGN_UPSTREAM, detail: "BYDESIGN_RATE_LIMIT must be a whole number ≥ 1" });
  }
  return Number(raw);
}

// No free slot in time: UPSTREAM_RATE_LIMITED (the page says "try again"). The shared state itself failing
// (Redis down) doesn't block ByDesign: logged, and the call goes ahead.
export function byDesignThrottle(env: Env = process.env, state = () => sharedState()): () => Promise<void> {
  const limit = byDesignRateLimit(env);
  return async () => {
    try {
      await state().throttle("bydesign-live", { limit, windowMs: 1_000, maxWaitMs: MAX_WAIT_MS });
    } catch (err) {
      if (err instanceof ThrottleTimeoutError) throw new BffError("UPSTREAM_RATE_LIMITED", { upstream: BYDESIGN_UPSTREAM, detail: "local throttle" });
      log("warn", "bydesign.throttle_unavailable", { cause: err instanceof Error ? err.name : "unknown" });
    }
  };
}
