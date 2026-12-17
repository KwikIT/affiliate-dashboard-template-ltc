// Reachability check for each upstream, served by /api/health/upstreams.
//
// That route is public, so the result holds status and latency only, never the data a check read.
// - ByDesign: reads BD01 for BYDESIGN_HEALTH_REP_DID.
// - Shopify: runs the cheapest GraphQL query.
// - NetFi: only reports whether it's configured, since no endpoint is known yet (F7).

import { BffError, type ErrorCode } from "@kwikit/bff-core";
import { byDesignConfig, createByDesignClient } from "@kwikit/bydesign-client";
import { createShopifyAdminClient, shopifyAdminConfig } from "@kwikit/shopify-admin-client";
import { netFiConfig } from "./lib/config";

type Env = Record<string, string | undefined>;

export type UpstreamStatus =
  | { status: "ok"; latencyMs: number }
  | { status: "error"; code: ErrorCode; latencyMs: number }
  | { status: "not_configured" }
  | { status: "unchecked" };

// Fail fast: a health check shouldn't wait through retries.
const CHECK_OPTIONS = { timeoutMs: 5_000, retries: 0 };

const NOT_CONFIGURED: UpstreamStatus = { status: "not_configured" };

export async function checkUpstreams(env: Env = process.env) {
  const [bydesign, shopify] = await Promise.all([checkByDesign(env), checkShopify(env)]);
  const netfi = checkNetFi(env);

  const upstreams = { bydesign, shopify, netfi };
  const ok = Object.values(upstreams).every((upstream) => upstream.status !== "error");

  return { ok, upstreams };
}

async function checkByDesign(env: Env): Promise<UpstreamStatus> {
  const config = byDesignConfig(undefined, env);
  const healthRepDID = env.BYDESIGN_HEALTH_REP_DID;
  if (!config || !healthRepDID) return NOT_CONFIGURED;

  // No cache, so every check really calls ByDesign.
  const client = createByDesignClient(config, { cacheTtlMs: 0, ...CHECK_OPTIONS });
  return timed(() => client.getRepInfo(healthRepDID));
}

async function checkShopify(env: Env): Promise<UpstreamStatus> {
  let config;
  try {
    config = shopifyAdminConfig(env);
  } catch {
    // A malformed domain or API version: report it like a failed check, not a crash.
    return { status: "error", code: "NOT_CONFIGURED", latencyMs: 0 };
  }
  if (!config) return NOT_CONFIGURED;

  const client = createShopifyAdminClient(config, CHECK_OPTIONS);
  return timed(() => client.ping());
}

function checkNetFi(env: Env): UpstreamStatus {
  return netFiConfig(env) ? { status: "unchecked" } : NOT_CONFIGURED;
}

// Runs one check and reports its outcome and duration. The check's result is discarded.
async function timed(check: () => Promise<unknown>): Promise<UpstreamStatus> {
  const startedAt = Date.now();
  try {
    await check();
    return { status: "ok", latencyMs: Date.now() - startedAt };
  } catch (err) {
    const code = err instanceof BffError ? err.code : "INTERNAL";
    return { status: "error", code, latencyMs: Date.now() - startedAt };
  }
}
