// The job runner: runs sync jobs under one distributed lock, logs every run, rate-limits ByDesign calls
// across instances and raises an alert when a run doesn't come back clean.
//
// Scheduling is the host's (Vercel Cron, a worker's cron): it calls runner.run(...) from a route guarded by
// authorizeCron. A second run while one holds the lock is refused and logged, never queued.

import { BffError, log } from "@kwikit/bff-core";
import type { SharedState } from "@kwikit/shared-state";
import type { JobCounts, JobFailure, RunStatus, SyncMode, SyncStore } from "./types";

export interface JobContext {
  runId: number;
  mode: SyncMode;
  store: SyncStore;
  // Aborted when the lock is lost: stop before the next rep.
  signal: AbortSignal;
  // Wait for a ByDesign slot (shared limit). Call before every upstream request.
  throttle(): Promise<void>;
}

export interface JobResult extends JobCounts {
  failures?: JobFailure[];
}

export interface SyncJob {
  // Stable name: it's the run log's key and the "data as of" lookup.
  name: string;
  run(ctx: JobContext): Promise<JobResult>;
}

export interface SyncAlert {
  job: string;
  runId: number;
  mode: SyncMode;
  status: RunStatus;
  counts: JobCounts;
  failures: JobFailure[];
  errorCode: string | null;
}

export interface RunnerOptions {
  state: Pick<SharedState, "withLock" | "throttle">;
  store: SyncStore;
  // One lock for every sync run by default, so a delta never overlaps the nightly.
  lockName?: string;
  // How long the lock lives without renewal (default 15 min; renewed every third of it while running).
  lockTtlMs?: number;
  // Shared ByDesign rate limit (confirm the tenant's real limit with ByDesign). Omitted: no limit.
  rateLimit?: { key?: string; limit: number; windowMs: number; maxWaitMs?: number };
  // Called for every run that isn't "ok" (and for reconciliation runs with drift). Errors here are logged, not thrown.
  alert?: (alert: SyncAlert) => void | Promise<void>;
}

export interface RunReport {
  status: "ok" | "partial" | "failed" | "aborted" | "refused";
  runs: SyncAlert[];
}

export function createSyncRunner({ state, store, lockName = "sync", lockTtlMs = 15 * 60_000, rateLimit, alert }: RunnerOptions) {
  const throttle = rateLimit
    ? () => state.throttle(rateLimit.key ?? "bydesign", rateLimit)
    : async () => {};

  async function notify(event: SyncAlert) {
    if (!alert) return;
    try {
      await alert(event);
    } catch (err) {
      log("error", "sync.alert_failed", { job: event.job, runId: event.runId, error: err instanceof Error ? err.name : typeof err });
    }
  }

  async function runOne(job: SyncJob, mode: SyncMode, signal: AbortSignal, lockToken: string): Promise<SyncAlert> {
    const runId = await store.startRun(job.name, mode, lockToken);
    log("info", "sync.run_started", { job: job.name, runId, mode });
    let result: SyncAlert;
    try {
      const { failures = [], ...counts } = await job.run({ runId, mode, store, signal, throttle });
      const status: RunStatus = signal.aborted ? "aborted" : counts.failed > 0 ? "partial" : "ok";
      result = { job: job.name, runId, mode, status, counts, failures, errorCode: null };
    } catch (err) {
      const errorCode = err instanceof BffError ? err.code : "INTERNAL";
      result = { job: job.name, runId, mode, status: signal.aborted ? "aborted" : "failed", counts: emptyCounts(), failures: [], errorCode };
    }
    await store.finishRun(runId, result);
    log(result.status === "ok" ? "info" : "warn", "sync.run_finished", { job: job.name, runId, mode, status: result.status, ...result.counts, errorCode: result.errorCode });
    if (result.status !== "ok" || (result.counts.drift ?? 0) > 0) await notify(result);
    return result;
  }

  // Runs the jobs in order under the lock. A failing job doesn't stop the next one (each is logged);
  // losing the lock does.
  async function run(jobs: SyncJob | SyncJob[], { mode = "full" }: { mode?: SyncMode } = {}): Promise<RunReport> {
    const list = Array.isArray(jobs) ? jobs : [jobs];
    const outcome = await state.withLock(lockName, { ttlMs: lockTtlMs }, async (signal, lock) => {
      const runs: SyncAlert[] = [];
      for (const job of list) {
        if (signal.aborted) break;
        runs.push(await runOne(job, mode, signal, lock.token));
      }
      return runs;
    });

    if (!outcome.acquired) {
      const names = list.map((job) => job.name).join(",");
      const runId = await store.recordRefused(names, mode);
      log("warn", "sync.run_refused", { jobs: names, runId, mode, lock: lockName });
      return { status: "refused", runs: [] };
    }

    const runs = outcome.value;
    const status = outcome.lostLock || runs.some((r) => r.status === "aborted") ? "aborted"
      : runs.some((r) => r.status === "failed") ? "failed"
      : runs.some((r) => r.status === "partial") ? "partial"
      : "ok";
    return { status, runs };
  }

  return { run };
}

export type SyncRunner = ReturnType<typeof createSyncRunner>;

export function emptyCounts(): JobCounts {
  return { fetched: 0, written: 0, failed: 0, skipped: 0 };
}
