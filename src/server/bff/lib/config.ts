// NetFi settings, read from env vars. ByDesign's live in @kwikit/bydesign-client, Shopify's in
// @kwikit/shopify-admin-client.
// Deployed: the Vercel project's Environment Variables. Locally: .env.local.
//
// Each getter returns null when its upstream isn't configured,
// so callers can report "not configured" instead of crashing.

import { requireHttps } from "@kwikit/bff-core";

type Env = Record<string, string | undefined>;

export interface NetFiConfig {
  baseUrl: string;
  token: string;
}

// NetFi's API and auth scheme aren't documented yet (F7), so a bearer token is assumed.
export function netFiConfig(env: Env = process.env): NetFiConfig | null {
  const baseUrl = env.NETFI_API_BASE_URL;
  const token = env.NETFI_API_TOKEN;
  if (!baseUrl || !token) return null;

  return { baseUrl: requireHttps("NetFi base URL", baseUrl), token };
}
