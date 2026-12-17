// Lists a rep's downline from ByDesign through the genealogy module, for checking the count
// against the ByDesign back office. Prints rep names: sandbox only.
//
//   npm run bydesign:downline -- <repDID> [search]

import { byDesignConfig, createByDesignClient } from "@kwikit/bydesign-client";
import { createNewuGenealogy } from "../src/server/bff/bydesign/downline";

// The outcome is printed below; skip the client's own warning lines.
process.env.LOG_LEVEL ??= "error";

const [repDid, query] = process.argv.slice(2);
if (!repDid) {
  console.error("Usage: npm run bydesign:downline -- <repDID> [search]");
  process.exit(1);
}

const config = byDesignConfig(process.env.BYDESIGN_MARKET);
if (!config) {
  console.error("ByDesign isn't configured: set BYDESIGN_API_BASE_URL, BYDESIGN_API_USERNAME and BYDESIGN_API_PASSWORD.");
  process.exit(1);
}

const genealogy = createNewuGenealogy(createByDesignClient(config, { cacheTtlMs: 0 }));
const startedAt = Date.now();
const all = await genealogy.loadDownline(repDid);
const ms = Date.now() - startedAt;
const shown = query ? await genealogy.searchDownline(repDid, query) : all;

for (const m of shown.slice(0, 50)) console.log(`${m.repDid.padEnd(10)} ${[m.lastName, m.firstName].filter(Boolean).join(", ")}`);
if (shown.length > 50) console.log(`… and ${shown.length - 50} more`);
console.log(`\nDownline of ${repDid}: ${all.length} ${all.length === 1 ? "member" : "members"} (rep excluded), loaded in ${ms}ms.${query ? ` ${shown.length} match "${query}".` : ""}`);
