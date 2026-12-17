// F3: which GetBusinessSnapshotReport tiles carry a DetailsLink (sandbox). Prints column names and link paths
// only (query strings cut), no values. Usage: npx tsx --conditions=@kwikit/source --env-file=.env scripts/bydesign-snapshot-links.mts <repDID>
import { byDesignConfig, createByDesignClient } from "@kwikit/bydesign-client";
import { getBusinessSnapshotReport } from "../src/server/bff/bydesign/personal";

const rep = process.argv[2];
const config = byDesignConfig();
if (!rep || !config) throw new Error("usage: <repDID>, with BYDESIGN_API_* set");
const report = await getBusinessSnapshotReport(createByDesignClient(config, { cacheTtlMs: 0 }), rep);
for (const period of report.ReportData) {
  console.log(`\n${period.Period}`);
  for (const c of period.Columns) console.log(`  ${c.ColumnName.padEnd(32)} ${c.DetailsLink ? c.DetailsLink.split("?")[0] : "-"}`);
}
console.log(`\nMetadata IDs: ${report.Metadata.map((m) => `${m.ID}${m.HiddenColumn ? "(hidden)" : ""}`).join(", ")}`);
