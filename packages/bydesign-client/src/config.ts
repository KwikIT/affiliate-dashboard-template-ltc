// ByDesign account settings, read from env vars.
//
// Returns null when ByDesign isn't configured, so callers can report "not configured"
// instead of crashing.

import { requireHttps } from "@kwikit/bff-core";

type Env = Record<string, string | undefined>;

export interface ByDesignConfig {
  // "default", or the market code when that market has its own account (e.g. "CN").
  market: string;
  // e.g. https://webapi.bydesign.com/<ClientName>, without a trailing slash.
  baseUrl: string;
  username: string;
  password: string;
}

// ByDesign account for a market.
// A market uses its own account only when BYDESIGN_<MARKET>_API_BASE_URL, _API_USERNAME and
// _API_PASSWORD are all set (e.g. a separate China instance). Otherwise it uses the default
// BYDESIGN_API_* account.
export function byDesignConfig(market?: string, env: Env = process.env): ByDesignConfig | null {
  const marketCode = market?.toUpperCase();
  const marketAccount = marketCode ? readAccount(env, `BYDESIGN_${marketCode}_API`) : null;
  const account = marketAccount ?? readAccount(env, "BYDESIGN_API");
  if (!account) return null;

  return {
    market: marketAccount ? marketCode! : "default",
    baseUrl: requireHttps("ByDesign base URL", account.baseUrl),
    username: account.username,
    password: account.password,
  };
}

// Reads <prefix>_BASE_URL, <prefix>_USERNAME and <prefix>_PASSWORD; null unless all three are set.
function readAccount(env: Env, prefix: string) {
  const baseUrl = env[`${prefix}_BASE_URL`];
  const username = env[`${prefix}_USERNAME`];
  const password = env[`${prefix}_PASSWORD`];
  if (!baseUrl || !username || !password) return null;

  return { baseUrl, username, password };
}
