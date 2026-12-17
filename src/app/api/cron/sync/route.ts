// GET /api/cron/sync: the scheduled sync (Vercel Cron, see vercel.json). Vercel sends
// "Authorization: Bearer $CRON_SECRET"; anything else is 401 before any work.
//
// No ?mode (what Vercel Cron sends): the nightly jobs plus reconciliation inside the nightly hour
// (SYNC_NIGHTLY_AT), otherwise the delta jobs (SYNC_DELTA=1) or nothing.
// ?mode=full / ?mode=delta force that run now, whatever the hour (manual runs; still needs CRON_SECRET).
// One lock for every sync run: an overlapping call answers { status: "refused" }.

import { BffError, errorResponse, log } from "@kwikit/bff-core";
import { authorizeCron } from "@kwikit/sync-core";
import { nightlyDue, SyncConfigError } from "@/server/sync/config";
import { syncPlan } from "@/server/sync";

export const dynamic = "force-dynamic";
// Seconds. Fluid compute allows up to 300 on every plan; a tenant whose nightly runs longer needs a worker.
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!authorizeCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ ok: false }, { status: 401 });
  }

  try {
    const plan = syncPlan();
    const requested = new URL(request.url).searchParams.get("mode");
    if (requested && requested !== "full" && requested !== "delta") throw new BffError("BAD_REQUEST", { detail: "mode must be full or delta" });

    const mode = requested === "full" || requested === "delta" ? requested : nightlyDue(new Date(), plan.config.nightly) ? "full" : plan.config.delta ? "delta" : null;
    if (!mode) return Response.json({ ok: true, status: "skipped", reason: "outside_nightly_window" });

    const report = await plan.runner.run(mode === "full" ? plan.nightly : plan.delta, { mode });
    return Response.json({
      ok: report.status !== "failed",
      mode,
      status: report.status,
      runs: report.runs.map(({ job, runId, status, counts, errorCode }) => ({ job, runId, status, counts, errorCode })),
    });
  } catch (err) {
    if (err instanceof SyncConfigError) {
      log("error", "sync.config_invalid", { detail: err.message });
      return errorResponse(new BffError("NOT_CONFIGURED", { upstream: "sync", detail: err.message }));
    }
    if (err instanceof BffError) log("warn", "sync.not_run", { code: err.code, detail: err.detail });
    return errorResponse(err);
  }
}
