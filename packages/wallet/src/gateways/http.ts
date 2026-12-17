// A wallet gateway behind an OAuth2 client-credentials HTTP API (AVA's setup: the dashboard never
// calls the wallet itself, a gateway mints the links). Hosts, paths and the token endpoint are config,
// so the same code serves any brand with that shape.
//
// - Token: client_credentials with HTTP Basic, cached until shortly before it expires (default 1 h),
//   dropped and fetched once more when the gateway answers 401.
// - SSO: GET <ssoPath> with {email} / {repDid} filled in, never retried (each call mints a link).
// - Rep lookup (optional): GET <repPath> with {uuid}, retried like any read.
// Bodies are never logged: they hold links (credentials) and identify wallet holders.

import { BffError, request, requireHttps, type ErrorCode } from "@kwikit/bff-core";
import { extractRepDid, extractSsoUrl } from "../normalize";
import type { WalletGateway, WalletIdentity, WalletLinkage } from "../types";

export const WALLET_GATEWAY_UPSTREAM = "wallet-gateway";
const DEFAULT_TOKEN_TTL_S = 3600;
// Refresh this long before the gateway's expiry, so a token never dies mid-request.
const TOKEN_EARLY_REFRESH_S = 60;

type Env = Record<string, string | undefined>;

export interface HttpWalletGatewayConfig {
  // API root the paths are joined to, without a trailing slash.
  baseUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  // e.g. "/uwallet/login/{email}" or "/wallet/sso/{repDid}". Must use at least one placeholder.
  ssoPath: string;
  // e.g. "/uwallet/rep/{uuid}". Null when the gateway can't map a wallet back to a rep.
  repPath: string | null;
  // Where a returned link may point. Empty: any https origin.
  portalOrigins: string[];
}

export interface HttpWalletGatewayOptions {
  timeoutMs?: number;
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

// From env vars, or null when the required ones aren't all set. A bad URL or path throws (deploy mistake).
//   WALLET_GATEWAY_URL, WALLET_GATEWAY_TOKEN_URL, WALLET_GATEWAY_CLIENT_ID, WALLET_GATEWAY_CLIENT_SECRET,
//   WALLET_GATEWAY_SSO_PATH; optional WALLET_GATEWAY_REP_PATH, WALLET_PORTAL_ORIGINS (comma-separated).
export function httpWalletGatewayConfig(env: Env = process.env): HttpWalletGatewayConfig | null {
  const baseUrl = env.WALLET_GATEWAY_URL?.trim();
  const tokenUrl = env.WALLET_GATEWAY_TOKEN_URL?.trim();
  const clientId = env.WALLET_GATEWAY_CLIENT_ID?.trim();
  const clientSecret = env.WALLET_GATEWAY_CLIENT_SECRET?.trim();
  const ssoPath = env.WALLET_GATEWAY_SSO_PATH?.trim();
  if (!baseUrl || !tokenUrl || !clientId || !clientSecret || !ssoPath) return null;

  if (!/\{(email|repDid)\}/.test(ssoPath)) throw new Error("WALLET_GATEWAY_SSO_PATH must contain {email} or {repDid}");
  const repPath = env.WALLET_GATEWAY_REP_PATH?.trim() || null;
  if (repPath && !repPath.includes("{uuid}")) throw new Error("WALLET_GATEWAY_REP_PATH must contain {uuid}");
  const portalOrigins = (env.WALLET_PORTAL_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean)
    .map((origin) => new URL(requireHttps("WALLET_PORTAL_ORIGINS", origin)).origin);

  return {
    baseUrl: requireHttps("WALLET_GATEWAY_URL", baseUrl),
    tokenUrl: requireHttps("WALLET_GATEWAY_TOKEN_URL", tokenUrl),
    clientId,
    clientSecret,
    ssoPath,
    repPath,
    portalOrigins,
  };
}

export function createHttpWalletGateway(config: HttpWalletGatewayConfig, options: HttpWalletGatewayOptions = {}): WalletGateway & WalletLinkage {
  const now = options.now ?? Date.now;
  let token: { value: string; expiresAt: number } | null = null;
  let pendingToken: Promise<string> | null = null;

  async function accessToken(): Promise<string> {
    if (token && token.expiresAt > now()) return token.value;
    // Concurrent requests share one token fetch.
    pendingToken ??= fetchToken().finally(() => (pendingToken = null));
    return pendingToken;
  }

  async function fetchToken(): Promise<string> {
    const basic = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
    const response = await request(config.tokenUrl, {
      upstream: WALLET_GATEWAY_UPSTREAM,
      method: "POST",
      idempotent: true,
      headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: "grant_type=client_credentials",
      timeoutMs: options.timeoutMs,
      retries: options.retries,
      sleep: options.sleep,
    });
    if (response.status === 400 || response.status === 401 || response.status === 403) throw gatewayError("UPSTREAM_DENIED", `token: HTTP ${response.status}`);
    if (!response.ok) throw gatewayError("UPSTREAM_ERROR", `token: HTTP ${response.status}`);
    const json = (await response.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null;
    if (typeof json?.access_token !== "string" || !json.access_token) throw gatewayError("UPSTREAM_ERROR", "token: no access_token");
    const ttl = Number(json.expires_in);
    const ttlS = Number.isFinite(ttl) && ttl > 0 ? ttl : DEFAULT_TOKEN_TTL_S;
    token = { value: json.access_token, expiresAt: now() + Math.max(ttlS - TOKEN_EARLY_REFRESH_S, 1) * 1000 };
    return token.value;
  }

  // GET with the bearer token. On 401 the token is dropped and the call is made once more.
  // Returns the body text, or null on 404.
  async function get(path: string, step: string, retryable: boolean): Promise<string | null> {
    for (let attempt = 1; ; attempt++) {
      const response = await request(`${config.baseUrl}${path}`, {
        upstream: WALLET_GATEWAY_UPSTREAM,
        headers: { Authorization: `Bearer ${await accessToken()}`, Accept: "application/json, text/plain" },
        timeoutMs: options.timeoutMs,
        retries: retryable ? options.retries : 0,
        sleep: options.sleep,
      });
      if (response.status === 401 && attempt === 1) {
        token = null;
        continue;
      }
      if (response.status === 404) return null;
      if (response.status === 401 || response.status === 403) throw gatewayError("UPSTREAM_DENIED", `${step}: HTTP ${response.status}`);
      if (!response.ok) throw gatewayError("UPSTREAM_ERROR", `${step}: HTTP ${response.status}`);
      return response.text();
    }
  }

  async function ssoUrl(identity: WalletIdentity): Promise<string | null> {
    const repDid = identity.repDid.trim();
    const email = identity.email?.trim() ?? "";
    if (config.ssoPath.includes("{repDid}") && !repDid) return null;
    if (config.ssoPath.includes("{email}") && !email) return null;
    const path = fill(config.ssoPath, { repDid, email });
    const body = await get(path, "sso", false);
    // 404 or an empty answer: no wallet for this rep.
    if (body === null || !body.trim() || body.trim() === "null") return null;
    const url = extractSsoUrl(body, { allowedOrigins: config.portalOrigins });
    if (!url) throw gatewayError("UPSTREAM_ERROR", "sso: no usable link in the answer");
    return url;
  }

  async function repDidForWallet(walletUuid: string): Promise<string | null> {
    const uuid = walletUuid.trim();
    if (!config.repPath || !uuid) return null;
    const body = await get(fill(config.repPath, { uuid }), "rep lookup", true);
    return body === null ? null : extractRepDid(body);
  }

  return {
    name: "http",
    ssoUrl,
    ...(config.repPath ? { repDidForWallet } : {}),
  };
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? encodeURIComponent(values[key]) : match));
}

function gatewayError(code: ErrorCode, detail: string): BffError {
  return new BffError(code, { upstream: WALLET_GATEWAY_UPSTREAM, detail });
}
