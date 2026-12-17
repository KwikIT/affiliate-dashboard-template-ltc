// Calls one wrapper against a sandbox and prints the normalized result, for checking a wrapper by
// hand. Unlike discovery, this prints values (rep data), so use a sandbox and don't paste the output
// anywhere public. Credentials are never printed.
//
//   npm run bydesign:try -- <command> [args]
//
//   rep-info <repDID>
//   commissions <repDID>
//   bonus-runs <startDate> <endDate> [periodCalendar]
//   earnings <repDID> [bonusRunID]                  (without bonusRunID: the current period)
//   rank-progress <repDID> [Monthly|Weekly] [Current|Previous]
//   volume <repDID> [rows]                          (newest rows first, default 6)
//   volume-by-leg <repDID> <volumeTypeID>
//   addresses <repDID>
//
// Set BYDESIGN_MARKET to use a market's own account, BYDESIGN_CURRENCY_SYMBOLS (comma-separated)
// to test currency stripping.

import { BffError } from "@kwikit/bff-core";
import { byDesignConfig, createByDesignClient } from "../src";

// The outcome is printed below; skip the client's own warning lines.
process.env.LOG_LEVEL ??= "error";

const [command, ...args] = process.argv.slice(2);

const config = byDesignConfig(process.env.BYDESIGN_MARKET);
if (!config) {
  console.error("ByDesign isn't configured: set BYDESIGN_API_BASE_URL, BYDESIGN_API_USERNAME and BYDESIGN_API_PASSWORD.");
  process.exit(1);
}

const bd = createByDesignClient(config, {
  cacheTtlMs: 0,
  currencySymbols: process.env.BYDESIGN_CURRENCY_SYMBOLS?.split(",").filter(Boolean),
});

const commands: Record<string, () => Promise<unknown>> = {
  "rep-info": () => bd.getRepInfo(need(0, "repDID")),
  commissions: () => bd.getCommissions(need(0, "repDID")),
  "bonus-runs": () => bd.getBonusRuns(need(0, "startDate"), need(1, "endDate"), { periodCalendar: args[2] }),
  earnings: () => bd.getEarningsByCommissionPeriod(need(0, "repDID"), { bonusRunId: args[1] ? Number(args[1]) : undefined }),
  "rank-progress": () => bd.getRankProgress(need(0, "repDID"), { periodCalendar: args[1], period: args[2] as "Current" | "Previous" | undefined }),
  volume: async () => {
    const rows = await bd.getVolumeReport(need(0, "repDID"));
    const newest = [...rows].sort((a, b) => (b.periodEnd ?? "").localeCompare(a.periodEnd ?? ""));
    console.error(`${rows.length} rows in total; showing the newest ${args[1] ?? 6}.`);
    return newest.slice(0, Number(args[1] ?? 6));
  },
  "volume-by-leg": () => bd.getVolumeByLeg(need(0, "repDID"), Number(need(1, "volumeTypeID"))),
  addresses: () => bd.getAddresses({ repDID: need(0, "repDID") }),
};

const run = commands[command ?? ""];
if (!run) {
  console.error(`Unknown command "${command ?? ""}". One of: ${Object.keys(commands).join(", ")}`);
  process.exit(1);
}

try {
  console.log(JSON.stringify(await run(), null, 2));
} catch (err) {
  if (err instanceof BffError) {
    console.error(`${err.code}${err.detail ? `: ${err.detail}` : ""}`);
  } else {
    console.error(err);
  }
  process.exit(1);
}

function need(index: number, name: string): string {
  const value = args[index];
  if (!value) {
    console.error(`${command}: missing <${name}>`);
    process.exit(1);
  }
  return value;
}
