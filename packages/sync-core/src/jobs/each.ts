// Runs one step per rep with bounded concurrency, the shared throttle before each ByDesign call, and
// per-rep failures recorded instead of thrown (one bad rep never stops the night).

import { BffError, log } from "@kwikit/bff-core";
import type { JobContext, JobResult } from "../runner";
import type { JobFailure } from "../types";

export interface RepStepResult {
  fetched: number;
  written: number;
  skipped?: number;
}

export interface EachRepOptions {
  // Reps processed at the same time (default 4). The throttle still caps ByDesign calls.
  concurrency?: number;
  job: string;
}

export async function eachRep(ctx: JobContext, repDids: string[], step: (repDid: string) => Promise<RepStepResult>, { concurrency = 4, job }: EachRepOptions): Promise<JobResult> {
  const result: JobResult = { fetched: 0, written: 0, failed: 0, skipped: 0 };
  const failures: JobFailure[] = [];
  const queue = [...new Set(repDids.map((id) => id.trim()).filter(Boolean))];
  let next = 0;

  async function worker() {
    while (next < queue.length && !ctx.signal.aborted) {
      const repDid = queue[next++];
      try {
        await ctx.throttle();
        const done = await step(repDid);
        result.fetched += done.fetched;
        result.written += done.written;
        result.skipped += done.skipped ?? 0;
      } catch (err) {
        const code = err instanceof BffError ? err.code : "INTERNAL";
        result.failed++;
        failures.push({ repDid, code });
        log("warn", "sync.rep_failed", { job, runId: ctx.runId, repDid, code });
      }
    }
  }

  const workers = Array.from({ length: Math.max(1, concurrency) }, () => worker());
  await Promise.all(workers);
  return { ...result, failures };
}

// The rep list for a job: a fixed list or a function (e.g. every member of the company root's snapshot).
export type RepList = string[] | ((ctx: JobContext) => Promise<string[]>);

export async function resolveReps(reps: RepList, ctx: JobContext): Promise<string[]> {
  return Array.isArray(reps) ? reps : reps(ctx);
}
