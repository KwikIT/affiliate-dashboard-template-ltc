// ByDesign (Freedom Web API) client.
//
// One Freedom API service account (basic auth) can read every rep, so callers must check
// that the signed-in rep may see the repDID they ask for. This client does not.
//
// Only standard Freedom endpoints belong here, one method per endpoint, named after what it
// returns, with its normalizer next to it. Tenant-specific endpoints live in the brand repo and
// call get/post below, even when two tenants share a path: parameters and behaviour differ.

import { BffError, createCache, log, request, type CacheStore } from "@kwikit/bff-core";
import type { ByDesignConfig } from "./config";
import { addressEndpoints } from "./addresses";
import { commissionsEndpoints } from "./commissions";
import { assertRepDID, type Endpoints } from "./endpoints";
import { createNumberReader } from "./normalize";
import { rankEndpoints } from "./rank";
import { UPSTREAM, byDesignError, readByDesignResponse } from "./response";
import { orderEndpoints } from "./orders";
import { volumeEndpoints } from "./volume";

const DEFAULT_CACHE_TTL_MS = 60_000;

type QueryValue = string | number | boolean | undefined;

export interface GetOptions {
  // Undefined and empty values are left out: some endpoints reject an empty parameter.
  params?: Record<string, QueryValue>;
  // Serve repeats from the cache for the client's TTL. Only for reads.
  cache?: boolean;
}

export interface PostOptions {
  // Set for read-only lookups ByDesign exposes as POST, so they can be retried. Never for writes.
  idempotent?: boolean;
}

export interface ByDesignClientOptions {
  cacheTtlMs?: number;
  // Shared cache (e.g. Redis). Defaults to in-memory per instance.
  cacheStore?: CacheStore;
  timeoutMs?: number;
  // Extra attempts after the first, for GETs and idempotent POSTs (default 2).
  retries?: number;
  // Currency markers to strip from amounts sent as strings, e.g. ["HK", "$", "¥"]. Default: none.
  currencySymbols?: string[];
  // Overridable in tests so retries don't actually wait.
  sleep?: (ms: number) => Promise<void>;
  // Waits for a free slot before every upstream call (not cache hits), e.g. a rate limit shared by every
  // instance. Throws to refuse the call. 429s and 5xx are still retried with backoff (bff-core request).
  throttle?: () => Promise<void>;
}

// Rep profile from BD01, exactly as ByDesign sends it.
// Fields from the F3 OpenAPI schema; ByDesign may send more (e.g. addresses, phones, tax and bank details).
export interface RepInfo {
  RepID: number;
  RepDID: string;
  FirstName: string;
  LastName: string;
  Email: string;
  BillCountry: string;
  // Parent in the sponsor tree.
  SponsorRepDID: string;
  SponsorRepCount: number;
  // Lifetime rank.
  RankTypeID: number;
  RepStatusTypeID: number;
  RepStatusType: string;
  // Parent in the placement (binary) tree.
  UplineRepDID: string;
  // ISO date without a time zone, e.g. "2026-08-13T00:00:00".
  JoinDate: string;
  RepTypeID: number;
  // Format differs from JoinDate, e.g. "8/13/2026 12:00:00 AM".
  RenewalDate: string;
  // Language of other ByDesign responses for this rep (1 = English, 27 = Chinese).
  DefaultLocaleID: number;
  PreferredCulture: number;
  HasTaxID: boolean;
  RepEntityType: string;
  LinkedCustomerDID: string;
  // The person's wallet uuid (NEWU: Sam, Nov 18). Not confirmed to be filled for every rep (OQ-49), and not
  // in the F3 schema: may be absent. Not CCAccountID, which is the wallet payment account, not the person.
  DistributorUUID?: string | null;
}

export function createByDesignClient(config: ByDesignConfig, options: ByDesignClientOptions = {}) {
  const authorization = `Basic ${Buffer.from(`${config.username}:${config.password}`).toString("base64")}`;
  const cache = createCache({ ttlMs: options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS, store: options.cacheStore });

  // Keyed by market too, since a shared store may hold entries for several accounts.
  const cacheKey = (key: string) => `bydesign:${config.market}:${key}`;

  async function send<T>(path: string, init: { method?: "GET" | "POST"; body?: unknown; idempotent?: boolean }): Promise<T> {
    const hasBody = init.body !== undefined;
    await options.throttle?.();
    const response = await request(`${config.baseUrl}/${path}`, {
      upstream: UPSTREAM,
      method: init.method,
      idempotent: init.idempotent,
      headers: {
        Authorization: authorization,
        Accept: "application/json",
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
      },
      body: hasBody ? JSON.stringify(init.body) : undefined,
      timeoutMs: options.timeoutMs,
      retries: options.retries,
      sleep: options.sleep,
    });

    try {
      return (await readByDesignResponse(response)) as T;
    } catch (err) {
      if (err instanceof BffError) {
        log("warn", "upstream_error", {
          upstream: UPSTREAM, path: new URL(response.url).pathname, code: err.code, detail: err.detail,
        });
      }
      throw err;
    }
  }

  // GET a path relative to the base URL, e.g. "api/user/rep/1939099/info".
  function get<T>(path: string, { params, cache: useCache = false }: GetOptions = {}): Promise<T> {
    const target = withQuery(path, params);
    if (!useCache) return send<T>(target, {});
    return cache.get(cacheKey(target), () => send<T>(target, {}));
  }

  // POST a JSON body. Not retried unless idempotent is set.
  function post<T>(path: string, body: unknown, { idempotent = false }: PostOptions = {}): Promise<T> {
    return send<T>(path, { method: "POST", body, idempotent });
  }

  // BD01 · GET api/user/rep/{repDID}/info
  async function getRepInfo(repDID: string): Promise<RepInfo> {
    assertRepDID(repDID);
    // Cached around the check, so an empty answer is not cached.
    return cache.get(cacheKey(`rep-info:${repDID}`), async () => {
      const rep = await get<RepInfo | null>(`api/user/rep/${repDID}/info`);
      if (!rep?.RepDID) throw byDesignError("NOT_FOUND", "empty rep info");
      return rep;
    });
  }

  const endpoints: Endpoints = { get, asNum: createNumberReader({ currencySymbols: options.currencySymbols }) };
  const { getCommissions, getBonusRuns, getEarningsByCommissionPeriod } = commissionsEndpoints(endpoints);
  const { getRankProgress } = rankEndpoints(endpoints);
  const { getVolumeReport, getVolumeByLeg } = volumeEndpoints(endpoints);
  const { getAddresses } = addressEndpoints(endpoints);
  const { getOrderLineItems, getIntegrationReferences, getInventoryPrices } = orderEndpoints(endpoints);

  return {
    market: config.market,
    get,
    post,
    getRepInfo,
    getCommissions,
    getBonusRuns,
    getEarningsByCommissionPeriod,
    getRankProgress,
    getVolumeReport,
    getVolumeByLeg,
    getAddresses,
    getOrderLineItems,
    getIntegrationReferences,
    getInventoryPrices,
  };
}

export type ByDesignClient = ReturnType<typeof createByDesignClient>;

function withQuery(path: string, params: GetOptions["params"] = {}): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const queryString = query.toString();
  return queryString ? `${path}?${queryString}` : path;
}
