import { BffError } from "@kwikit/bff-core";
import { createSharedState } from "@kwikit/shared-state";
import { desc } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { syncRuns } from "../drizzle/schema";
import { createSyncRunner, type SyncAlert, type SyncJob } from "../runner";
import { freshDb } from "./helpers";

const job = (name: string, run: SyncJob["run"]): SyncJob => ({ name, run });
const ok = job("ok", async () => ({ fetched: 2, written: 2, failed: 0, skipped: 0 }));

describe("sync runner", () => {
  it("runs under the lock; a second concurrent run is refused and logged", async () => {
    const { db, store } = await freshDb();
    const state = createSharedState();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const slow = job("nightly", async () => { await gate; return { fetched: 1, written: 1, failed: 0, skipped: 0 }; });

    // Two runners (two server instances) sharing one state.
    const first = createSyncRunner({ state, store }).run(slow);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = await createSyncRunner({ state, store }).run(slow);
    expect(second).toEqual({ status: "refused", runs: [] });

    release();
    const done = await first;
    expect(done.status).toBe("ok");

    const runs = await db.select().from(syncRuns);
    expect(runs.map((r) => r.status).sort()).toEqual(["ok", "refused"]);
    // The lock is free again afterwards.
    expect((await createSyncRunner({ state, store }).run(ok)).status).toBe("ok");
  });

  it("logs each job with its counts and status", async () => {
    const { db, store } = await freshDb();
    const runner = createSyncRunner({ state: createSharedState(), store });
    const partial = job("partial", async () => ({ fetched: 3, written: 2, failed: 1, skipped: 0, failures: [{ repDid: "B1", code: "UPSTREAM_ERROR" }] }));
    const report = await runner.run([ok, partial], { mode: "delta" });
    expect(report.status).toBe("partial");
    const runs = await db.select().from(syncRuns).orderBy(syncRuns.id);
    expect(runs.map(({ job, mode, status, counts, failures }) => ({ job, mode, status, counts, failures }))).toEqual([
      { job: "ok", mode: "delta", status: "ok", counts: { fetched: 2, written: 2, failed: 0, skipped: 0 }, failures: [] },
      { job: "partial", mode: "delta", status: "partial", counts: { fetched: 3, written: 2, failed: 1, skipped: 0 }, failures: [{ repDid: "B1", code: "UPSTREAM_ERROR" }] },
    ]);
    expect(runs.every((r) => r.finishedAt && r.lockToken)).toBe(true);
  });

  it("a failing job is logged as failed, the next job still runs, and the alert fires", async () => {
    const { db, store } = await freshDb();
    const alerts: SyncAlert[] = [];
    const runner = createSyncRunner({ state: createSharedState(), store, alert: (a) => { alerts.push(a); } });
    const broken = job("broken", async () => { throw new BffError("UPSTREAM_UNAVAILABLE", { upstream: "bydesign" }); });
    const report = await runner.run([broken, ok]);
    expect(report.status).toBe("failed");
    expect(report.runs.map((r) => r.status)).toEqual(["failed", "ok"]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ job: "broken", status: "failed", errorCode: "UPSTREAM_UNAVAILABLE" });
    const [last] = await db.select().from(syncRuns).orderBy(desc(syncRuns.id)).limit(1);
    expect(last.job).toBe("ok");
  });

  it("an alert hook that throws never breaks the run", async () => {
    const { store } = await freshDb();
    const runner = createSyncRunner({ state: createSharedState(), store, alert: () => { throw new Error("slack down"); } });
    const report = await runner.run(job("x", async () => ({ fetched: 1, written: 0, failed: 1, skipped: 0 })));
    expect(report.status).toBe("partial");
  });

  it("alerts on drift even when the reconcile run is ok", async () => {
    const { store } = await freshDb();
    const alert = vi.fn();
    const runner = createSyncRunner({ state: createSharedState(), store, alert });
    await runner.run(job("reconcile", async () => ({ fetched: 2, written: 1, failed: 0, skipped: 0, drift: 1 })), { mode: "reconcile" });
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ job: "reconcile", status: "ok", counts: expect.objectContaining({ drift: 1 }) }));
  });

  it("passes the shared ByDesign rate limit to jobs as throttle()", async () => {
    const { store } = await freshDb();
    const state = createSharedState();
    const spy = vi.spyOn(state, "throttle");
    const runner = createSyncRunner({ state, store, rateLimit: { limit: 10, windowMs: 1_000 } });
    await runner.run(job("t", async (ctx) => { await ctx.throttle(); await ctx.throttle(); return { fetched: 0, written: 0, failed: 0, skipped: 0 }; }));
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenCalledWith("bydesign", { limit: 10, windowMs: 1_000 });
  });

  it("stops after the job that lost the lock", async () => {
    const { store } = await freshDb();
    const state = createSharedState();
    // The lock is taken away right after it's acquired; renewal notices and aborts the signal.
    const withLock = state.withLock.bind(state);
    const losingState = {
      ...state,
      withLock: ((name, opts, fn) => withLock(name, { ...opts, renewEveryMs: 10 }, async (signal, lock) => {
        await lock.release();
        await new Promise((resolve) => setTimeout(resolve, 40));
        return fn(signal, lock);
      })) as typeof state.withLock,
    };
    const second = vi.fn(async () => ({ fetched: 0, written: 0, failed: 0, skipped: 0 }));
    const report = await createSyncRunner({ state: losingState, store }).run([ok, job("second", second)]);
    expect(report.status).toBe("aborted");
    expect(second).not.toHaveBeenCalled();
  });
});
