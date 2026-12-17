// Shared state: the job-coordination primitive of the dashboard (sync locks, ByDesign rate limits, small
// flags such as "last backfill cursor"). Lifted from AVA's lib/sharedState.js, keeping its contract:
//
// - Every write has a TTL. There is no "forever" key: state that must survive belongs in Postgres.
// - Locks are owned by a random token; only the owner can release or extend them, and they expire on
//   their own if the owner dies (so a crashed nightly job never blocks the next one forever).
// - The rate limiter is a fixed window counter shared by every instance.
//
// Use Redis in production. The memory backend is per process: on serverless hosting two instances
// would each hold "the" lock, so it's for development and tests only (`kind` tells the app which it got).

import { randomUUID } from "node:crypto";
import { memoryBackend, redisBackend, type RedisLike, type StateBackend } from "./backend";

export interface SharedStateOptions {
  // Production: an ioredis client (or adapter). Omitted: in-memory (single instance only).
  redis?: RedisLike;
  // Or a backend directly (tests).
  backend?: StateBackend;
  // Prepended to every key so apps can share one Redis. Include your own separator, e.g. "brand:".
  prefix?: string;
  // Clock for the memory backend and for throttle waits.
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface Lock {
  readonly name: string;
  // Unique per acquisition. Store it with the work (e.g. the run log) to tell runs apart.
  readonly token: string;
  // False when the lock had already expired (or was taken over): the work may have overlapped.
  release(): Promise<boolean>;
  // Pushes the expiry out. False when the lock was lost: stop the work.
  extend(ttlMs: number): Promise<boolean>;
}

export interface WithLockOptions {
  ttlMs: number;
  // Renew the lock this often while fn runs (default ttlMs / 3). 0 turns renewal off.
  renewEveryMs?: number;
}

export type WithLockResult<T> = { acquired: true; value: T; lostLock: boolean } | { acquired: false };

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  remaining: number;
  // When the current window ends. 0 when allowed.
  retryAfterMs: number;
}

export interface ThrottleOptions extends RateLimitOptions {
  // Give up (ThrottleTimeoutError) after waiting this long in total. Default 60 s.
  maxWaitMs?: number;
}

export class ThrottleTimeoutError extends Error {
  constructor(readonly key: string, readonly waitedMs: number) {
    super(`throttle "${key}" waited ${waitedMs} ms without a free slot`);
    this.name = "ThrottleTimeoutError";
  }
}

export function createSharedState(options: SharedStateOptions = {}) {
  const { prefix = "", now = Date.now, sleep = defaultSleep } = options;
  const backend = options.backend ?? (options.redis ? redisBackend(options.redis) : memoryBackend({ now }));
  const kv = (key: string) => `${prefix}kv:${key}`;
  const lockKey = (name: string) => `${prefix}lock:${name}`;
  const rateKey = (key: string) => `${prefix}rl:${key}`;

  // ── Key-value, TTL-only ────────────────────────────────────────────────────────────────────────────

  async function get<T = unknown>(key: string): Promise<T | undefined> {
    const raw = await backend.get(kv(key));
    if (raw === null) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }

  async function set(key: string, value: unknown, ttlMs: number): Promise<void> {
    await backend.set(kv(key), encode(value), assertTtl(ttlMs));
  }

  // Writes only when the key is absent. True when this call wrote it (e.g. "first to see this event").
  async function setIfAbsent(key: string, value: unknown, ttlMs: number): Promise<boolean> {
    return backend.set(kv(key), encode(value), assertTtl(ttlMs), { nx: true });
  }

  async function del(key: string): Promise<void> {
    await backend.del(kv(key));
  }

  // ── Locks ──────────────────────────────────────────────────────────────────────────────────────────

  // The lock if it was free, else null. Never waits: a job that finds its lock taken should not run.
  async function acquireLock(name: string, ttlMs: number): Promise<Lock | null> {
    const key = lockKey(name);
    const token = randomUUID();
    if (!(await backend.set(key, token, assertTtl(ttlMs), { nx: true }))) return null;
    return {
      name,
      token,
      release: () => backend.delIfEquals(key, token),
      extend: (ttl) => backend.expireIfEquals(key, token, assertTtl(ttl)),
    };
  }

  // Runs fn under the lock, renewing it while fn runs, and always releases it. { acquired: false } when
  // the lock is taken (fn doesn't run). If a renewal fails, signal aborts and lostLock is true: fn should
  // stop at its next checkpoint, since another run may have started.
  async function withLock<T>(name: string, { ttlMs, renewEveryMs }: WithLockOptions, fn: (signal: AbortSignal, lock: Lock) => Promise<T>): Promise<WithLockResult<T>> {
    const lock = await acquireLock(name, ttlMs);
    if (!lock) return { acquired: false };

    const controller = new AbortController();
    const every = renewEveryMs ?? Math.floor(ttlMs / 3);
    const timer = every > 0 ? setInterval(() => {
      lock.extend(ttlMs).then(
        (kept) => { if (!kept) controller.abort(new Error(`lock "${name}" lost`)); },
        () => controller.abort(new Error(`lock "${name}" could not be renewed`)),
      );
    }, every) : undefined;
    timer?.unref?.();

    try {
      const value = await fn(controller.signal, lock);
      return { acquired: true, value, lostLock: controller.signal.aborted };
    } finally {
      if (timer) clearInterval(timer);
      await lock.release().catch(() => false);
    }
  }

  // Whether a lock is currently held (for status pages; never use it instead of acquireLock).
  async function isLocked(name: string): Promise<boolean> {
    return (await backend.get(lockKey(name))) !== null;
  }

  // ── Rate limit ─────────────────────────────────────────────────────────────────────────────────────

  // Counts one hit against `key` in the current window. Over the limit: allowed false and how long to wait.
  async function rateLimit(key: string, { limit, windowMs }: RateLimitOptions): Promise<RateLimitResult> {
    if (!(limit >= 1)) throw new RangeError("rateLimit needs a limit of at least 1");
    const { count, ttlMs } = await backend.incrWindow(rateKey(key), assertTtl(windowMs));
    const allowed = count <= limit;
    return { allowed, count, remaining: Math.max(0, limit - count), retryAfterMs: allowed ? 0 : Math.max(1, ttlMs) };
  }

  // Waits until a slot is free in `key`'s window, shared across instances (e.g. every sync worker calling
  // ByDesign). Throws ThrottleTimeoutError after maxWaitMs.
  async function throttle(key: string, { maxWaitMs = 60_000, ...limits }: ThrottleOptions): Promise<void> {
    const start = now();
    for (;;) {
      const result = await rateLimit(key, limits);
      if (result.allowed) return;
      const waited = now() - start;
      if (waited + result.retryAfterMs > maxWaitMs) throw new ThrottleTimeoutError(key, waited);
      await sleep(result.retryAfterMs);
    }
  }

  return { kind: backend.kind, get, set, setIfAbsent, del, acquireLock, withLock, isLocked, rateLimit, throttle };
}

export type SharedState = ReturnType<typeof createSharedState>;

function assertTtl(ttlMs: number): number {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new RangeError("shared state writes need a positive TTL");
  return ttlMs;
}

function encode(value: unknown): string {
  if (value === undefined) throw new TypeError("shared state can't store undefined: use del");
  return JSON.stringify(value);
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
