import { describe, expect, it } from "vitest";
import { createCache, type CacheStore } from "../cache";

describe("createCache", () => {
  it("serves a cached value within the TTL", async () => {
    let now = 0, calls = 0;
    const cache = createCache({ ttlMs: 1000, now: () => now });
    const load = async () => ++calls;
    expect(await cache.get("k", load)).toBe(1);
    now = 999;
    expect(await cache.get("k", load)).toBe(1);
  });

  it("reloads after the TTL", async () => {
    let now = 0, calls = 0;
    const cache = createCache({ ttlMs: 1000, now: () => now });
    const load = async () => ++calls;
    await cache.get("k", load);
    now = 1000;
    expect(await cache.get("k", load)).toBe(2);
  });

  it("shares one in-flight load between concurrent callers", async () => {
    let calls = 0;
    const cache = createCache({ ttlMs: 1000 });
    const load = () => new Promise<number>((r) => setTimeout(() => r(++calls), 10));
    const [a, b] = await Promise.all([cache.get("k", load), cache.get("k", load)]);
    expect([a, b, calls]).toEqual([1, 1, 1]);
  });

  it("does not cache failures", async () => {
    let calls = 0;
    const cache = createCache({ ttlMs: 1000 });
    await cache.get("k", async () => { calls++; throw new Error("boom"); }).catch(() => {});
    expect(await cache.get("k", async () => ++calls)).toBe(2);
  });

  it("does not cache at all when the TTL is 0", async () => {
    let calls = 0;
    const cache = createCache({ ttlMs: 0 });
    await cache.get("k", async () => ++calls);
    expect(await cache.get("k", async () => ++calls)).toBe(2);
  });

  it("reads and writes a shared store with the TTL", async () => {
    const saved = new Map<string, unknown>();
    const ttls: number[] = [];
    const store: CacheStore = { get: (k) => saved.get(k), set: (k, v, ttl) => { saved.set(k, v); ttls.push(ttl); } };
    let calls = 0;
    const load = async () => ++calls;
    expect(await createCache({ ttlMs: 1000, store }).get("k", load)).toBe(1);
    // A second instance sharing the store doesn't load again.
    expect(await createCache({ ttlMs: 1000, store }).get("k", load)).toBe(1);
    expect(ttls).toEqual([1000]);
  });

  it("treats a failing store as a miss instead of failing the request", async () => {
    const store: CacheStore = { get: () => { throw new Error("redis down"); }, set: async () => { throw new Error("redis down"); } };
    expect(await createCache({ ttlMs: 1000, store }).get("k", async () => "fresh")).toBe("fresh");
  });
});
