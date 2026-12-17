// F5 discovery: where ByDesign tells us the binary leg (left/right) of each placement.
// Calls api/Personal/Organization/DrillDown (treeType=Binary) for one rep, for each rank type, with and without
// the leg filter, and prints only field names, counts and the leg/placement fields per member (RepDIDs, no names).
// Sandbox only.
//
//   npx tsx --conditions=@kwikit/source --env-file=.env scripts/bydesign-f5-legs.mts <repDID> [maxRankTypeId=20] [startDate endDate]

import { byDesignConfig, createByDesignClient } from "@kwikit/bydesign-client";
import { createNewuGenealogy } from "../src/server/bff/bydesign/downline";

process.env.LOG_LEVEL = "error";
const [repDid, maxArg, startDate, endDate] = process.argv.slice(2);
// Optional period window for DrillDown (e.g. 2020-01-01 2026-12-14): its default window may hide reps.
const window: Record<string, string> = startDate && endDate ? { startDate, endDate } : {};
if (!repDid) { console.error("Usage: … scripts/bydesign-f5-legs.mts <repDID> [maxRankTypeId]"); process.exit(1); }
const config = byDesignConfig(process.env.BYDESIGN_MARKET);
if (!config) { console.error("ByDesign isn't configured (BYDESIGN_API_*)."); process.exit(1); }
const bd = createByDesignClient(config, { cacheTtlMs: 0 });

type Row = Record<string, unknown>;
const PLACEMENT = /leg|upline|sponsor|parent|level|depth|position|placement|side|reprdid|repdid/i;
const pick = (r: Row) => Object.fromEntries(Object.entries(r).filter(([k]) => PLACEMENT.test(k)));

async function drill(params: Record<string, string>): Promise<{ ok: true; reps: Row[]; keys: string[] } | { ok: false; error: string }> {
  try {
    const res = await bd.get<Row>("api/Personal/Organization/DrillDown", { params: { repDID: repDid, treeType: "Binary", ...window, ...params } });
    const reps = (res.Representatives as Row[] | undefined) ?? [];
    return { ok: true, reps, keys: Object.keys(res) };
  } catch (err) {
    return { ok: false, error: `${(err as { code?: string }).code ?? "ERR"} ${(err as Error).message}`.slice(0, 160) };
  }
}

const max = Number(maxArg ?? 20);
const seen = new Map<string, Row>();
let repKeys: string[] | null = null;
const validRanks: number[] = [];
console.log(`DrillDown Binary for ${repDid}, rankTypeID 0..${max}\n`);
for (let rank = 0; rank <= max; rank++) {
  const all = await drill({ rankTypeID: String(rank) });
  // Rank types this tenant doesn't have answer 400 "Invalid RankTypeID": skip them quietly.
  if (!all.ok) continue;
  validRanks.push(rank);
  if (!all.reps.length) { console.log(`rank ${rank}: 0 reps`); continue; }
  repKeys ??= Object.keys(all.reps[0]);
  const legs: string[] = [];
  for (const leg of ["Left", "Right", "1", "2", "L", "R"]) {
    const r = await drill({ rankTypeID: String(rank), leg });
    legs.push(`${leg}=${r.ok ? r.reps.length : "err"}`);
  }
  console.log(`rank ${rank}: ${all.reps.length} reps (top-level keys: ${all.keys.join(", ")}) · leg filter: ${legs.join(" ")}`);
  for (const r of all.reps) seen.set(String(r.RepDID ?? r.RepDid ?? JSON.stringify(pick(r))), pick(r));
}
console.log(`\nRepresentative fields: ${repKeys?.join(", ") ?? "(none)"}`);
console.log(`\nPlacement fields per member (${seen.size}):`);
for (const [id, fields] of seen) console.log(id.padEnd(10), JSON.stringify(fields));

// Who DrillDown leaves out: the downline (DownlineLookup) minus what any rank returned, with each one's
// lifetime rank and status from rep info, and the upline (placement parent).
const downline = await createNewuGenealogy(bd).loadDownline(repDid);
const missing = downline.filter((m) => !seen.has(m.repDid));
console.log(`\nValid rank type ids: ${validRanks.join(", ")}`);
console.log(`Downline (DownlineLookup): ${downline.length}. Missing from DrillDown: ${missing.length}`);
for (const m of missing) {
  try {
    const info = await bd.getRepInfo(m.repDid);
    console.log(m.repDid.padEnd(10), JSON.stringify({ RankTypeID: info.RankTypeID, RepStatusType: info.RepStatusType, UplineRepDID: info.UplineRepDID }));
  } catch (err) {
    console.log(m.repDid.padEnd(10), `rep info failed: ${(err as { code?: string }).code ?? "ERR"}`);
  }
}
