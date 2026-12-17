// Runs the sync once from a terminal (sandbox first). Prints job, status and counts only, never rep data.
// Usage: npx tsx --conditions=@kwikit/source --env-file=.env scripts/sync-run.mts [full|delta|backfill]
// Needs DATABASE_URL, BYDESIGN_API_*, SYNC_ROOT_REP_DID. Locally the lock is in memory (no REDIS_URL needed).
import { syncPlan } from "../src/server/sync";

const mode = (process.argv[2] ?? "full") as "full" | "delta" | "backfill";
const plan = syncPlan();
const report = await plan.runner.run(mode === "delta" ? plan.delta : plan.nightly, { mode });
console.table(report.runs.map(({ job, status, counts, errorCode }) => ({ job, status, ...counts, errorCode: errorCode ?? "" })));
process.exit(report.status === "ok" ? 0 : 1);
