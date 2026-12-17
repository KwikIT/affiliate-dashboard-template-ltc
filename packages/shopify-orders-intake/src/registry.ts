// Stores added at runtime (an admin page) instead of env: domain, API version and what Shopify reported about
// the shop. Their Admin token and webhook secret live encrypted in the secret store (createStoreSecrets), never
// here. intakeStores({ registry, secrets }) lists active registry stores next to the env stores.

export type RegisteredStoreStatus = "active" | "disabled";

export interface RegisteredStore {
  // Short name, like the env store keys: letters and digits, never "default".
  key: string;
  shopDomain: string;
  apiVersion: string;
  // Free text the admin gives (e.g. "MY", "Malaysia"). Display only.
  market: string | null;
  // As Shopify reported them when the store was added. Display only: orders keep their own currency.
  shopName: string | null;
  currency: string | null;
  status: RegisteredStoreStatus;
  // The webhook subscriptions the dashboard created on the store, so disabling can delete them.
  webhookIds: string[];
  createdAt: string;
  createdBy: string | null;
  updatedAt: string;
  updatedBy: string | null;
}

export interface StoreRegistry {
  list(): Promise<RegisteredStore[]>;
  // Inserts or replaces the store with this key.
  save(store: RegisteredStore): Promise<void>;
}

export const REGISTRY_STORE_KEY = /^[a-z0-9]{1,20}$/;

export function createMemoryStoreRegistry(): StoreRegistry & { rows: RegisteredStore[] } {
  const rows: RegisteredStore[] = [];
  return {
    rows,
    async list() {
      return structuredClone(rows);
    },
    async save(store) {
      const i = rows.findIndex((r) => r.key === store.key);
      if (i >= 0) rows[i] = structuredClone(store);
      else rows.push(structuredClone(store));
    },
  };
}

// A short per-instance cache, so a webhook doesn't read the database for the store list every time. Writes
// through this wrapper clear it at once; other instances see a change within `ttlMs`.
export function cachedStoreRegistry(inner: StoreRegistry, { ttlMs = 30_000, now = Date.now }: { ttlMs?: number; now?: () => number } = {}): StoreRegistry {
  let cache: { value: RegisteredStore[]; at: number } | null = null;
  return {
    async list() {
      if (cache && now() - cache.at < ttlMs) return structuredClone(cache.value);
      const value = await inner.list();
      cache = { value, at: now() };
      return structuredClone(value);
    },
    async save(store) {
      cache = null;
      await inner.save(store);
      cache = null;
    },
  };
}
