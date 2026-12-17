// NetFi wallet (uWallet) issuer API client.
//
// The issuer key can read every wallet holder, so callers must check that the signed-in rep may
// ask about the RepDID they pass (e.g. it's in their downline). This client does not.
//
// Endpoints follow the "NetFi Wallet - External" Postman collection. NetFi wraps every answer as
// { status: 1, data, error: null }; anything else is an upstream error.

import { BffError, createCache, log, request, type CacheStore, type ErrorCode } from "@kwikit/bff-core";
import type { NetFiWalletConfig } from "./config";
import { signIssuerToken } from "./token";

export const NETFI_WALLET_UPSTREAM = "netfi-wallet";
// A rep's wallet uuid doesn't change once onboarded, so hits are kept a while. Misses aren't cached:
// a rep who onboards now should get their wallet on the next request.
const DEFAULT_CACHE_TTL_MS = 60 * 60_000;

export interface NetFiWalletClientOptions {
  cacheTtlMs?: number;
  // Shared cache (e.g. Redis). Defaults to in-memory per instance.
  cacheStore?: CacheStore;
  timeoutMs?: number;
  retries?: number;
  // Overridable in tests so retries don't actually wait.
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

// One wallet holder from POST /api/admin/clients.
export interface WalletClient {
  uuid: string;
  // The brand's ID for the holder. For reps it's the ByDesign RepDID (the IdP's external_id claim).
  externalId: string | null;
  email: string | null;
}

export function createNetFiWalletClient(config: NetFiWalletConfig, options: NetFiWalletClientOptions = {}) {
  const now = options.now ?? Date.now;
  const cache = createCache({ ttlMs: options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS, store: options.cacheStore, now });

  // idempotent: lookups only. Minting a login token isn't retried: each attempt would mint another.
  async function post<T>(url: string, body: unknown, step: string, idempotent: boolean): Promise<T> {
    const response = await request(url, {
      upstream: NETFI_WALLET_UPSTREAM,
      method: "POST",
      idempotent,
      headers: {
        Authorization: `Token ${signIssuerToken(config, Math.floor(now() / 1000))}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
      timeoutMs: options.timeoutMs,
      retries: options.retries,
      sleep: options.sleep,
    });
    const { status } = response;
    if (status === 401 || status === 403) throw walletError("UPSTREAM_DENIED", `${step}: HTTP ${status}`);
    if (status === 404) throw walletError("NOT_FOUND", `${step}: HTTP 404`);
    if (!response.ok) throw walletError("UPSTREAM_ERROR", `${step}: HTTP ${status}`);

    // Bodies identify wallet holders: never log them.
    const json = (await response.json().catch(() => null)) as { status?: unknown; data?: unknown } | null;
    if (json?.status !== 1) throw walletError("UPSTREAM_ERROR", `${step}: status ${String(json?.status)}`);
    return json.data as T;
  }

  // Wallet holders matching an email or external ID (Postman: "Get Clients by Email or External ID").
  // Empty when there are none.
  async function findClients(query: { email?: string | null; externalId?: string | null }): Promise<WalletClient[]> {
    const email = query.email?.trim() || null;
    const externalId = query.externalId?.trim() || null;
    if (!email && !externalId) throw new BffError("BAD_REQUEST", { upstream: NETFI_WALLET_UPSTREAM, detail: "email or externalId is required" });
    let data: unknown;
    try {
      data = await post<unknown>(`${config.baseUrl}/api/admin/clients`, { email, external_id: externalId }, "client lookup", true);
    } catch (err) {
      if (err instanceof BffError && err.code === "NOT_FOUND") return [];
      throw err;
    }
    if (!Array.isArray(data)) throw walletError("UPSTREAM_ERROR", "client lookup: data is not an array");
    return data.flatMap(toClient);
  }

  // The rep's wallet uuid, or null when NetFi has no wallet for that RepDID. Only an exact
  // external_id match counts; two different wallets for one RepDID also give null (and a log line),
  // because guessing would put an order on the wrong wallet. Throws when NetFi can't answer.
  async function walletUuidForRep(repDid: string): Promise<string | null> {
    const id = repDid.trim();
    if (!id) return null;
    const uuid = await cache.get(`netfi-wallet:rep:${id}`, async () => {
      const matches = new Set((await findClients({ externalId: id })).filter((c) => c.externalId === id).map((c) => c.uuid));
      if (matches.size > 1) log("warn", "netfi_wallet.ambiguous_rep", { repDid: id, wallets: matches.size });
      // undefined is not cached, so misses are looked up again next time.
      return matches.size === 1 ? [...matches][0] : undefined;
    });
    return uuid ?? null;
  }

  // The wallet whose email is exactly this one (case-insensitive), or null. AVA's fallback when a rep's
  // wallet isn't keyed by RepDID; unlike AVA, it never takes "the first result" when none match exactly.
  async function walletUuidForEmail(email: string): Promise<string | null> {
    const wanted = email.trim().toLowerCase();
    if (!wanted) return null;
    const matches = new Set((await findClients({ email: wanted })).filter((c) => c.email === wanted).map((c) => c.uuid));
    if (matches.size > 1) log("warn", "netfi_wallet.ambiguous_email", { wallets: matches.size });
    return matches.size === 1 ? [...matches][0] : null;
  }

  // A fresh single-use sign-in link to the wallet portal (Postman: "Create client login token"). The
  // link is a credential: never cache, log or store it, only redirect the holder's browser to it.
  async function ssoLoginUrl(walletUuid: string): Promise<string> {
    const uuid = walletUuid.trim();
    if (!uuid) throw new BffError("BAD_REQUEST", { upstream: NETFI_WALLET_UPSTREAM, detail: "walletUuid is required" });
    const data = await post<{ access_token?: unknown } | null>(`${config.portalUrl}/login/token`, { uuid }, "login token", false);
    const token = typeof data?.access_token === "string" ? data.access_token : "";
    if (!token) throw walletError("UPSTREAM_ERROR", "login token: no access_token");
    return `${config.portalUrl}/#/ssologin/${token}`;
  }

  // AVA's GET /wallet/sso, for the signed-in rep: their wallet by RepDID, else by their session email,
  // then a sign-in link. Null when NetFi has no wallet for them. Pass only values from the session.
  async function walletSsoUrl(rep: { repDid: string; email?: string | null }): Promise<string | null> {
    const uuid = (await walletUuidForRep(rep.repDid)) ?? (rep.email ? await walletUuidForEmail(rep.email) : null);
    return uuid ? ssoLoginUrl(uuid) : null;
  }

  return { findClients, walletUuidForRep, walletUuidForEmail, ssoLoginUrl, walletSsoUrl };
}

export type NetFiWalletClient = ReturnType<typeof createNetFiWalletClient>;

function toClient(raw: unknown): WalletClient[] {
  if (!raw || typeof raw !== "object") return [];
  const record = raw as Record<string, unknown>;
  const uuid = str(record.uuid);
  if (!uuid) return [];
  return [{ uuid, externalId: str(record.external_id) ?? str(record.externalId), email: str(record.email)?.toLowerCase() ?? null }];
}

function str(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function walletError(code: ErrorCode, detail: string): BffError {
  return new BffError(code, { upstream: NETFI_WALLET_UPSTREAM, detail });
}
