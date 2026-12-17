// Short-lived response cache for Live endpoints.
//
// The default store is in-memory and lives in one server instance, so it only smooths bursts
// (e.g. one page load asking for the same rep several times). Pass a shared store (e.g. Redis)
// when instances should share entries.
// - Concurrent loads of the same key share one request (per instance).
// - Failed loads are never cached.
// - A TTL of 0 turns caching off.
// - A store that fails is treated as a miss: the cache never breaks a request.

export interface CacheStore {
  // undefined means a miss.
  get(key: string): Promise<unknown> | unknown;
  set(key: string, value: unknown, ttlMs: number): Promise<void> | void;
}

export interface CacheOptions {
  ttlMs: number;
  store?: CacheStore;
  // Clock for the default store, overridable in tests.
  now?: () => number;
}

export function createCache({ ttlMs, store, now = Date.now }: CacheOptions) {
  const entries = store ?? createMemoryStore({ now });
  const inFlight = new Map<string, Promise<unknown>>();

  function get<T>(key: string, load: () => Promise<T>): Promise<T> {
    if (ttlMs <= 0) return load();

    const pending = inFlight.get(key);
    if (pending) return pending as Promise<T>;

    const value = (async () => {
      const hit = await ignoreFailure(() => entries.get(key));
      if (hit !== undefined) return hit as T;

      const loaded = await load();
      await ignoreFailure(() => entries.set(key, loaded, ttlMs));
      return loaded;
    })();

    inFlight.set(key, value);
    const done = () => { inFlight.delete(key); };
    value.then(done, done);

    return value;
  }

  return { get };
}

export interface MemoryStoreOptions {
  // Expired entries are pruned when the store grows past this size.
  maxEntries?: number;
  now?: () => number;
}

export function createMemoryStore({ maxEntries = 500, now = Date.now }: MemoryStoreOptions = {}): CacheStore {
  const entries = new Map<string, { value: unknown; expiresAt: number }>();

  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expiresAt > now()) return entry.value;
      entries.delete(key);
      return undefined;
    },
    set(key, value, ttlMs) {
      entries.set(key, { value, expiresAt: now() + ttlMs });
      if (entries.size > maxEntries) {
        for (const [k, entry] of entries) if (entry.expiresAt <= now()) entries.delete(k);
      }
    },
  };
}

async function ignoreFailure<T>(run: () => Promise<T> | T): Promise<T | undefined> {
  try {
    return await run();
  } catch {
    return undefined;
  }
}
