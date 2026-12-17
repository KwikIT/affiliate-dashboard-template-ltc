import { describe, expect, it } from "vitest";
import { memoryRevocations, redisRevocations, type RedisLike } from "../revocation";

// Enough of Redis for GET and SET … PX, with a controllable clock.
function fakeRedis(clock: { now: number }): RedisLike & { keys: () => string[] } {
  const data = new Map<string, { value: string; expiresAt: number }>();
  return {
    async get(key) {
      const e = data.get(key);
      return e && e.expiresAt > clock.now ? e.value : null;
    },
    async set(key, value, mode, ttlMs) {
      if (mode !== "PX") throw new Error("expected PX");
      data.set(key, { value, expiresAt: clock.now + ttlMs });
      return "OK";
    },
    keys: () => [...data.keys()],
  };
}

describe("redisRevocations", () => {
  it("stores rev:<jti> under the prefix with a TTL, and forgets it after", async () => {
    const clock = { now: 0 };
    const redis = fakeRedis(clock);
    const store = redisRevocations(redis, { prefix: "nul-dashboard:" });
    await store.revoke("j1", 1000);
    expect(redis.keys()).toEqual(["nul-dashboard:rev:j1"]);
    expect(await store.isRevoked("j1")).toBe(true);
    expect(await store.isRevoked("j2")).toBe(false);
    clock.now = 1001;
    expect(await store.isRevoked("j1")).toBe(false);
  });
});

describe("memoryRevocations", () => {
  it("expires entries", async () => {
    let now = 0;
    const store = memoryRevocations({ now: () => now });
    await store.revoke("j1", 1000);
    expect(await store.isRevoked("j1")).toBe(true);
    now = 1000;
    expect(await store.isRevoked("j1")).toBe(false);
  });
});
