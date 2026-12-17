import { describe, expect, it } from "vitest";
import { harnesses } from "./helpers";

describe.each(harnesses)("locks ($name)", (h) => {
  it("a held lock can't be taken again", async () => {
    const state = h.state();
    const first = await state.acquireLock("nightly", 1_000);
    expect(first).not.toBeNull();
    expect(await state.acquireLock("nightly", 1_000)).toBeNull();
    expect(await state.isLocked("nightly")).toBe(true);
    expect(await first!.release()).toBe(true);
    expect(await state.isLocked("nightly")).toBe(false);
    expect(await state.acquireLock("nightly", 1_000)).not.toBeNull();
  });

  it("expires on its own if the owner dies", async () => {
    const state = h.state();
    await state.acquireLock("crashed", 60);
    await h.advance(80);
    expect(await state.acquireLock("crashed", 1_000)).not.toBeNull();
  });

  it("an old owner can't release or extend a lock someone else took over", async () => {
    const state = h.state();
    const old = await state.acquireLock("job", 60);
    await h.advance(80);
    const current = await state.acquireLock("job", 1_000);
    expect(await old!.release()).toBe(false);
    expect(await old!.extend(1_000)).toBe(false);
    expect(await state.isLocked("job")).toBe(true);
    expect(current!.token).not.toBe(old!.token);
  });

  it("extend keeps the lock past its first TTL", async () => {
    const state = h.state();
    const lock = await state.acquireLock("long", 80);
    await h.advance(40);
    expect(await lock!.extend(200)).toBe(true);
    await h.advance(60);
    expect(await state.acquireLock("long", 1_000)).toBeNull();
  });

  it("withLock runs fn once and refuses a concurrent run", async () => {
    const state = h.state();
    let release!: () => void;
    const blocker = new Promise<void>((resolve) => { release = resolve; });
    const first = state.withLock("sync:nightly", { ttlMs: 1_000, renewEveryMs: 0 }, async () => { await blocker; return "done"; });
    await new Promise((resolve) => setTimeout(resolve, 10));
    const second = await state.withLock("sync:nightly", { ttlMs: 1_000 }, async () => "should not run");
    expect(second).toEqual({ acquired: false });
    release();
    expect(await first).toEqual({ acquired: true, value: "done", lostLock: false });
    expect(await state.isLocked("sync:nightly")).toBe(false);
  });

  it("withLock releases the lock when fn throws", async () => {
    const state = h.state();
    await expect(state.withLock("boom", { ttlMs: 1_000 }, async () => { throw new Error("job failed"); })).rejects.toThrow("job failed");
    expect(await state.isLocked("boom")).toBe(false);
  });

  it("withLock aborts the signal when the lock is lost", async () => {
    const state = h.state();
    const result = await state.withLock("lost", { ttlMs: 1_000, renewEveryMs: 20 }, async (signal, lock) => {
      await lock.release(); // simulate expiry / takeover
      await new Promise((resolve) => setTimeout(resolve, 80));
      return signal.aborted;
    });
    expect(result).toEqual({ acquired: true, value: true, lostLock: true });
  });
});
