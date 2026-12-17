import { describe, expect, it } from "vitest";
import { ThrottleTimeoutError } from "../state";
import { harnesses } from "./helpers";

describe.each(harnesses)("rate limit ($name)", (h) => {
  it("allows up to the limit per window, then says how long to wait", async () => {
    const state = h.state();
    const opts = { limit: 3, windowMs: 1_000 };
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await state.rateLimit("bydesign", opts));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results.map((r) => r.remaining)).toEqual([2, 1, 0, 0]);
    expect(results[3].retryAfterMs).toBeGreaterThan(0);
    expect(results[3].retryAfterMs).toBeLessThanOrEqual(1_000);
  });

  it("starts a new window after windowMs", async () => {
    const state = h.state();
    const opts = { limit: 1, windowMs: 60 };
    expect((await state.rateLimit("w", opts)).allowed).toBe(true);
    expect((await state.rateLimit("w", opts)).allowed).toBe(false);
    await h.advance(80);
    expect((await state.rateLimit("w", opts)).allowed).toBe(true);
  });

  it("counts per key", async () => {
    const state = h.state();
    const opts = { limit: 1, windowMs: 1_000 };
    expect((await state.rateLimit("a", opts)).allowed).toBe(true);
    expect((await state.rateLimit("b", opts)).allowed).toBe(true);
  });

  it("is shared by every state on the same backend (instances)", async () => {
    const state = h.state({ prefix: "shared-instances:" });
    const other = h.state({ prefix: "shared-instances:" });
    const opts = { limit: 1, windowMs: 1_000 };
    await state.rateLimit(`k-${h.name}`, opts);
    if (h.name === "redis") expect((await other.rateLimit(`k-${h.name}`, opts)).allowed).toBe(false);
  });

  it("rejects a limit below 1", async () => {
    await expect(h.state().rateLimit("x", { limit: 0, windowMs: 1_000 })).rejects.toThrow(RangeError);
  });

  it("throttle waits for the next window", async () => {
    const waits: number[] = [];
    const state = h.state({ sleep: async (ms) => { waits.push(ms); await h.advance(ms); } });
    const opts = { limit: 2, windowMs: 60 };
    await state.throttle("t", opts);
    await state.throttle("t", opts);
    await state.throttle("t", opts); // third call has to wait for the window
    expect(waits).toHaveLength(1);
  });

  it("throttle gives up after maxWaitMs", async () => {
    const state = h.state({ sleep: async (ms) => { await h.advance(ms); } });
    const opts = { limit: 1, windowMs: 5_000, maxWaitMs: 50 };
    await state.throttle("slow", opts);
    await expect(state.throttle("slow", opts)).rejects.toBeInstanceOf(ThrottleTimeoutError);
  });
});
