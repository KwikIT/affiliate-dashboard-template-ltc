// The storage under shared state: every operation the package needs, as single atomic steps.
// Two backends: Redis (production, shared by every server instance) and memory (development, tests,
// one instance only). Values are strings; the state layer above does JSON.

export interface StateBackend {
  readonly kind: "redis" | "memory";
  get(key: string): Promise<string | null>;
  // Always with a TTL. nx: only if the key doesn't exist. Returns whether it was written.
  set(key: string, value: string, ttlMs: number, options?: { nx?: boolean }): Promise<boolean>;
  del(key: string): Promise<void>;
  // Lock primitives: act only while the key still holds this token (so an expired lock someone else
  // took over is never released or extended by its old owner).
  delIfEquals(key: string, token: string): Promise<boolean>;
  expireIfEquals(key: string, token: string, ttlMs: number): Promise<boolean>;
  // Fixed window counter: increments, starting the window (ttl) on the first hit.
  incrWindow(key: string, windowMs: number): Promise<{ count: number; ttlMs: number }>;
}

// The two Redis commands the backend needs, in ioredis's signature (`new Redis(url)` fits as is).
// Everything that writes is a Lua script, so each step is atomic across instances. node-redis and
// @upstash/redis need a small adapter (see SKILL.md).
export interface RedisLike {
  get(key: string): Promise<string | null>;
  eval(script: string, numKeys: number, ...args: (string | number)[]): Promise<unknown>;
}

const SET = "redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2]) return 1";
const SET_NX = "if redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2], 'NX') then return 1 else return 0 end";
const DEL = "redis.call('DEL', KEYS[1]) return 1";
const DEL_IF_EQUALS = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end";
const EXPIRE_IF_EQUALS = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('PEXPIRE', KEYS[1], ARGV[2]) else return 0 end";
const INCR_WINDOW = [
  "local count = redis.call('INCR', KEYS[1])",
  "local ttl = redis.call('PTTL', KEYS[1])",
  "if count == 1 or ttl < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) ttl = tonumber(ARGV[1]) end",
  "return {count, ttl}",
].join("\n");

export function redisBackend(client: RedisLike): StateBackend {
  return {
    kind: "redis",
    get: (key) => client.get(key),
    async set(key, value, ttlMs, { nx = false } = {}) {
      return Number(await client.eval(nx ? SET_NX : SET, 1, key, value, ms(ttlMs))) === 1;
    },
    async del(key) {
      await client.eval(DEL, 1, key);
    },
    async delIfEquals(key, token) {
      return Number(await client.eval(DEL_IF_EQUALS, 1, key, token)) === 1;
    },
    async expireIfEquals(key, token, ttlMs) {
      return Number(await client.eval(EXPIRE_IF_EQUALS, 1, key, token, ms(ttlMs))) === 1;
    },
    async incrWindow(key, windowMs) {
      const [count, ttl] = (await client.eval(INCR_WINDOW, 1, key, ms(windowMs))) as [number, number];
      return { count: Number(count), ttlMs: Number(ttl) };
    },
  };
}

export function memoryBackend({ now = Date.now, maxEntries = 10_000 }: { now?: () => number; maxEntries?: number } = {}): StateBackend {
  const entries = new Map<string, { value: string; expiresAt: number }>();

  function live(key: string) {
    const entry = entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt > now()) return entry;
    entries.delete(key);
    return undefined;
  }

  function write(key: string, value: string, ttlMs: number) {
    entries.set(key, { value, expiresAt: now() + ttlMs });
    if (entries.size > maxEntries) for (const [k, entry] of entries) if (entry.expiresAt <= now()) entries.delete(k);
  }

  return {
    kind: "memory",
    async get(key) {
      return live(key)?.value ?? null;
    },
    async set(key, value, ttlMs, { nx = false } = {}) {
      if (nx && live(key)) return false;
      write(key, value, ms(ttlMs));
      return true;
    },
    async del(key) {
      entries.delete(key);
    },
    async delIfEquals(key, token) {
      if (live(key)?.value !== token) return false;
      entries.delete(key);
      return true;
    },
    async expireIfEquals(key, token, ttlMs) {
      const entry = live(key);
      if (entry?.value !== token) return false;
      entry.expiresAt = now() + ms(ttlMs);
      return true;
    },
    async incrWindow(key, windowMs) {
      const entry = live(key);
      if (!entry) {
        write(key, "1", ms(windowMs));
        return { count: 1, ttlMs: ms(windowMs) };
      }
      entry.value = String(Number(entry.value) + 1);
      return { count: Number(entry.value), ttlMs: entry.expiresAt - now() };
    },
  };
}

// Whole, positive milliseconds (Redis PX rejects 0 and fractions).
function ms(value: number): number {
  return Math.max(1, Math.ceil(value));
}
