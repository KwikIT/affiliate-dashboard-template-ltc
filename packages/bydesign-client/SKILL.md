---
name: integrate-bydesign
description: Use when an affiliate dashboard needs rep, commission, rank, volume, address or downline (genealogy) data from ByDesign (Freedom Web API), when onboarding a new ByDesign tenant, when adding a tenant-specific api/Personal endpoint, or when a ByDesign call returns HTTP 200 but the page shows no data or the wrong data.
---

# Integrate ByDesign

## Why this exists

ByDesign is the MLM back end most of our clients run. It's the source of truth for everything a rep
cares about: who they are, their rank, volume, commissions and downline. The dashboard never computes
these values. It asks ByDesign and shows what comes back.

The API is awkward, and this package handles the parts that are the same on every tenant:

- One **service account** (HTTP basic auth) can read **every** rep. The API doesn't know who is signed in,
  so keeping reps out of each other's data is our job (`integrate-scope`, built on genealogy below).
- It often answers **HTTP 200 with an error inside** (plain text, `{ "Message" }`, `{ "IsSuccessful": false }`,
  `{ "Value": { "ErrorMessage" } }`). The client turns all of these into a `BffError`.
- Several endpoints publish **no response schema**. The normalizers read fields tolerantly and return
  stable types.
- Every tenant is customised. The package calls **standard Freedom endpoints only**. Tenant-specific
  `api/Personal/*` endpoints stay in the brand repo, even when two tenants share a path, because their
  parameters differ (AVA's `Personal/Organization/Summary` takes dates; NEWU's takes period, leg, tree type
  and market). CI fails if the package contains `api/Personal` or NetFi code.

## New tenant: credentials checklist

Ask the client for:

| Item | Notes |
|---|---|
| Sandbox and production base URLs | `https://webapi.bydesign.com/<TenantName>`. The path segment differs per environment |
| A **Freedom API account** per environment | Created in the Freedom BackOffice. Read-only if they can. The Help pages are public, the API isn't |
| Separate instances per market? (e.g. China) | Each needs its own `BYDESIGN_<MARKET>_API_*` account |
| 3+ sandbox reps with a real downline, orders and commissions | For discovery, development and the back-office check below |
| Back-office login for the sandbox | To verify downline counts and numbers by eye |
| List of their custom endpoints (`api/Personal/*`), with docs | Usually undocumented; discovery fills the gap |
| Period calendar (Weekly/Monthly), volume columns, bonus types, rank names | Comp-plan config. Never copy another brand's values |
| Known rate limits | Undocumented by ByDesign. Sets `retries` and cache TTLs |
| How amounts are formatted (`"HK$1,000"`?) | Sets `currencySymbols` |

## Config that varies per brand

| Value | Where |
|---|---|
| `BYDESIGN_API_BASE_URL`, `BYDESIGN_API_USERNAME`, `BYDESIGN_API_PASSWORD` | Env, per environment. Unset = "not configured", not a crash |
| `BYDESIGN_<MARKET>_API_BASE_URL` / `_USERNAME` / `_PASSWORD` | Env, only for markets with their own instance (all three or none) |
| `BYDESIGN_HEALTH_REP_DID` | Env, the rep `/api/health/upstreams` reads |
| `cacheTtlMs`, `cacheStore`, `retries`, `currencySymbols` | `createByDesignClient(config, { … })` |
| Downline source, `Personal/*` calls, period choice, display rules | Brand repo |

## Run discovery first

Before writing any code for a tenant, probe its sandbox. Discovery writes each response's **shape**
(field names, types, array sizes) to a file. It never writes values or credentials.

```bash
# .env.local holds the BYDESIGN_API_* values for the sandbox
npm run bydesign:discover -- --rep <sandboxRepDID>                         # the standard endpoints
npm run bydesign:discover -- --rep <sandboxRepDID> --paths tenant.txt --out tenant-shapes.json
```

`tenant.txt` lists the tenant's own paths, one per line, with `{repDID}`, `{startDate}`, `{endDate}`
and `{volumeTypeID}` placeholders, e.g. `api/Personal/Enrollment/DownlineLookup?repDID={repDID}`.
Use the result to:

- confirm each standard endpoint answers (`ok`), and note which ones error for this tenant;
- write types for tenant endpoints from real shapes, not guesses;
- **size the downline**: the `array` count of the downline source for your largest sandbox rep decides
  the genealogy cache TTL.

`npm run bydesign:try -- <command> <repDID>` calls one wrapper and prints its normalized result
(values included, so sandbox only). Run it without a command to list the commands.

## Wire the client

1. Dependencies: `"@kwikit/bff-core": "*"` and `"@kwikit/bydesign-client": "*"` (npm workspaces in this template),
   both listed in `transpilePackages` in `next.config.ts` (they ship TypeScript source).
2. Server-only code (route handlers, server components). Never import the client in browser code: its config
   holds the password.

```ts
import { BffError, errorResponse } from "@kwikit/bff-core";
import { byDesignConfig, createByDesignClient } from "@kwikit/bydesign-client";

const config = byDesignConfig();
const bydesign = config ? createByDesignClient(config) : null;

export async function GET() {
  if (!bydesign) return errorResponse(new BffError("NOT_CONFIGURED", { upstream: "bydesign" }));
  try {
    // The repDID comes from the session, never from the request (see integrate-scope).
    const progress = await bydesign.getRankProgress(session.repDid, { periodCalendar: "Monthly", period: "Current" });
    return Response.json(progress);
  } catch (err) {
    return errorResponse(err); // { error: { code, message, retryable } }; details stay in the logs
  }
}
```

Wrappers (all normalized, all validate the repDID before calling ByDesign):

| Method | Endpoint |
|---|---|
| `getRepInfo(repDID)` | `api/user/rep/{repDID}/info` |
| `getCommissions(repDID)` | `api/Extranet/Commissions/Commissions` |
| `getBonusRuns(start, end, { periodCalendar })` | `api/Commissions/GetBonusRuns` |
| `getEarningsByCommissionPeriod(repDID, { bonusRunId \| period })` | `api/Commissions/GetEarningsByCommissionPeriod` |
| `getRankProgress(repDID, { periodCalendar, period })` | `api/Commissions/RankProgressRequirements` |
| `getVolumeReport(repDID, { labels })`, `getVolumeByLeg(repDID, volumeTypeId)` | `api/commissions/volumeReport/{repDID}[/detailByLeg/{id}]` |
| `getAddresses({ repDID \| customerDID })` | `api/order/Address` |
| `getOrderLineItems(orderId)` | `api/order/Order/{orderID}/LineItemDetails` (lines with `volume1`–`volume4`) |
| `getIntegrationReferences({ orderId \| referenceId })` | `api/order/IntegrationReference` (external order → ByDesign order) |
| `getInventoryPrices(productId)` | `api/inventory/InventoryPrice` (one row per rank price type / price type / dates, with volumes) |

`volumeN` are ByDesign's raw volume columns. Which one is QV or CV is the brand's comp plan (NewULife:
Volume1 = CV, Volume2 = QV), so the caller maps them. See integrate-shopify-orders.

## Tenant endpoints (`Personal/*`) go in the brand repo

Call them through `get`/`post`, typed from your discovery output:

```ts
// src/server/bff/bydesign/rank-summary.ts (brand repo). Shape from discovery on <date>.
import { assertRepDID, type ByDesignClient } from "@kwikit/bydesign-client";

export interface RankSummary { CurrentPeriodRank: string; HighestRank: string }

export function getRankSummary(bd: ByDesignClient, repDID: string) {
  assertRepDID(repDID);
  return bd.get<RankSummary>("api/Personal/Rep/RankSummary", { params: { repDID }, cache: true });
}
```

AVA's paths as worked examples: `api/Personal/Rep/RankSummary?repDID`,
`api/Personal/Organization/Summary?repDID&startDate&endDate`,
`api/Personal/Enrollment/DownlineLookup?repDID&searchString`.

## Genealogy: the downline

The downline decides what a rep may see, who they may order or enroll for (OBO/EBO) and what team
widgets add up. **It always comes from ByDesign.** Never build or store a tree locally: AVA did (from
order sponsorship) and it disagreed with ByDesign.

No standard endpoint returns a downline, so the brand supplies a `downlineSource(repDid)` that returns
`{ RepDID, RepName }[]` (plus `ParentRepDID` if the tenant sends one). See NEWU's
[`src/server/bff/bydesign/downline.ts`](../../src/server/bff/bydesign/downline.ts):

```ts
import { createGenealogy, type DownlineSourceRow } from "@kwikit/bydesign-client/genealogy";

const genealogy = createGenealogy({
  // DownlineLookup: leave searchString out entirely. Sent empty, ByDesign rejects it.
  source: async (repDid) => (await bd.get<{ Result: DownlineSourceRow[] }>("api/Personal/Enrollment/DownlineLookup", { params: { repDID: repDid } })).Result,
  cacheTtlMs: 5 * 60_000, // size it from discovery
});

await genealogy.loadDownline(rep);              // one source call per rep per cache window, rep excluded
await genealogy.searchDownline(rep, "kim");     // name, email or RepDID, matched locally, no extra call
await genealogy.findDownlineMember(rep, other); // null unless the source returned `other`
```

`enrich` adds fields (e.g. emails from your DB) in one batch per load; ByDesign's values always win.
`warm(repDids)` preloads for a nightly sync. `toTree(rep, members)` is a display helper only.

**Verify against the back office:** for 3 sandbox reps, compare
`npm run bydesign:downline -- <repDID>` with the downline count in the ByDesign back office. Record the
three counts in the ticket. A mismatch means the source is wrong (wrong tree type, a filter, paging);
fix the source, never patch the list.

## Gotchas

- **HTTP 200 is not success.** Use `get`/`post` or the wrappers; don't parse responses yourself.
- **Leave out empty parameters, don't send them blank.** `get` drops `undefined` and `""` for you.
- **Writes are never retried.** `post` retries only with `{ idempotent: true }` (read-only POST lookups).
- **Volumes live on `InventoryPrice` rows, not on item records.** Reading volume from a product/item gets 0
  or the wrong number.
- **Sandbox commissions may be stale.** An empty or old commissions report in the sandbox is normal, not a bug.
- **Never recalculate comp values locally** (volume, rank, commissions, downline). Show ByDesign's numbers.
- **The volume report is the full history** (~800 rows for a sandbox rep). Pick the period to show yourself.
- **Dates differ by field and endpoint** (`2026-08-13T00:00:00` vs `8/13/2026 12:00:00 AM`). Parse each on purpose.
- **Responses carry PII and bank details.** Never log bodies, headers or query strings.
- **The default cache is per instance.** With several instances, pass a shared `cacheStore`.

## Reference

- [reference/newulife-api-catalog.md](reference/newulife-api-catalog.md): NewULife's endpoint catalog,
  a starting map for any tenant. Confirm against `<base URL>/Help`.
- [AVA-REVIEW.md](AVA-REVIEW.md): what was reused from the AVA dashboard and why the rest wasn't.
