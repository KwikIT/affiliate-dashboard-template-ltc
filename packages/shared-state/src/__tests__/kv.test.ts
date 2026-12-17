import { describe, expect, it } from "vitest";
import { harnesses } from "./helpers";

describe.each(harnesses)("key-value ($name)", (h) => {
  it("stores JSON values and reads them back", async () => {
    const state = h.state();
    await state.set("cursor", { page: 3, since: "2026-11-01" }, 1_000);
    expect(await state.get("cursor")).toEqual({ page: 3, since: "2026-11-01" });
    await state.set("count", 0, 1_000);
    expect(await state.get("count")).toBe(0);
  });

  it("is a miss for unknown keys", async () => {
    expect(await h.state().get("nothing-here")).toBeUndefined();
  });

  it("only writes with a TTL, and the key expires", async () => {
    const state = h.state();
    await expect(state.set("k", 1, 0)).rejects.toThrow(/positive TTL/);
    await expect(state.set("k", 1, -5)).rejects.toThrow(/positive TTL/);
    await expect(state.set("k", 1, Number.POSITIVE_INFINITY)).rejects.toThrow(/positive TTL/);
    await state.set("short", "v", 60);
    expect(await state.get("short")).toBe("v");
    await h.advance(80);
    expect(await state.get("short")).toBeUndefined();
  });

  it("refuses undefined (use del)", async () => {
    await expect(h.state().set("k", undefined, 1_000)).rejects.toThrow(/undefined/);
  });

  it("setIfAbsent writes once", async () => {
    const state = h.state();
    expect(await state.setIfAbsent("seen:evt-1", true, 1_000)).toBe(true);
    expect(await state.setIfAbsent("seen:evt-1", false, 1_000)).toBe(false);
    expect(await state.get("seen:evt-1")).toBe(true);
  });

  it("del removes the key", async () => {
    const state = h.state();
    await state.set("k", 1, 1_000);
    await state.del("k");
    expect(await state.get("k")).toBeUndefined();
  });

  it("keeps prefixes apart", async () => {
    const a = h.state({ prefix: `${Math.random()}:a:` });
    const b = h.state({ prefix: `${Math.random()}:b:` });
    await a.set("same", "a", 1_000);
    expect(await b.get("same")).toBeUndefined();
  });
});
