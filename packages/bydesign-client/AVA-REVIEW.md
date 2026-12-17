# AVA review: ByDesign client and genealogy

What we did with each piece of AVA's ByDesign and genealogy logic when building `@kwikit/bydesign-client`.
Reviewed: `newulife/AVA-Affiliate-Dashboard`, `main` @ `9c94da0` (includes `feat/hkd-currency`).

Verdicts: **reused** (logic carried over, possibly cleaned up), **superseded** (we do it differently, reason
given), **brand repo** (tenant-specific, so it belongs in the brand's own code), **not reused** (wrong
approach), **absent** (AVA has nothing for it).

## Base layer: `server/src/lib/byDesign.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| Basic auth, `BYDESIGN_API_BASE_URL` / `_USERNAME` / `_PASSWORD`, "unset = integration off" | reused | `byDesignConfig` (same env names), plus per-market `BYDESIGN_<MARKET>_API_*` accounts |
| `byDesignRequest`: 15 s timeout, retries **once** on network error or 5xx | superseded | `request` in `@kwikit/bff-core`: timeout per attempt, configurable `retries`, exponential backoff with jitter, retries 429 and honours `Retry-After` |
| Error kinds `not_configured`, `auth_failed`, `timeout`, `upstream_error`, `bad_response` | superseded | `BffError` codes with status, `retryable` and rep-safe messages. AVA treats every HTTP 200 as success; ByDesign also reports errors inside a 200, which `readByDesignResponse` catches |
| `byDesignGet` / `byDesignPost`, empty params dropped | reused | `client.get(path, { params, cache })`, `client.post(path, body, { idempotent })` |
| Logs path, status, duration only | reused | Same rule; query strings aren't logged either |
| `cachedByDesign`: per-pod `Map`, 5 min TTL, prune above 500, errors not cached | reused + extended | `createCache`: same rules, plus concurrent callers share one request, and the store is an interface (`cacheStore`) so Redis needs no change in callers |
| `fetchCommissions` (`api/Personal/Commissions/Commissions`) | superseded | `getCommissions` calls the standard `api/Extranet/Commissions/Commissions`, which returns the same `BonusRunCollection` / `BonusTypeCollection` view model (without the `returnAll` date floor) |
| `fetchBonusRuns` | reused | `getBonusRuns`, normalized with `normalizeBonusRun`. AVA returned it raw |
| `fetchEarningsByCommissionPeriod` | reused | `getEarningsByCommissionPeriod` + `normalizePaymentStatement` |
| `fetchRankProgress` (`api/Personal/Rep/RankProgressRequirements`) | superseded | `getRankProgress` calls the standard `api/Commissions/RankProgressRequirements` (same view model, plus period selection) |
| `fetchVolumeReport`, `fetchVolumeReportDetailByLeg` | reused | `getVolumeReport`, `getVolumeByLeg` |
| `fetchVolumeTypeColumns` (`api/Admin/Volume/VolumeTypeColumn`) | reused (normalizer only) | Not in the ticket's wrapper list. `buildVolumeLabelMap` is exported; brands call the endpoint via `get` |
| `fetchVolumeReportDetails` (`…/details/{volumeTypeID}/{columnName}`) | not wrapped yet | Standard, but not in the ticket's list. Its normalizer (`normalizeOrderDetail`) comes with it when a brand needs it |
| `fetchRepAddresses` (`api/order/Address/Profiles`) | superseded | `getAddresses` calls `api/order/Address` (the ticket's endpoint), with a new `normalizeAddress`. AVA had no normalizer |
| `addRepAddress` (POST `api/order/Address`) | not wrapped | A write, not in the ticket's list. Brands can `post` it; never retried |
| `fetchRankSummary`, `fetchOrganizationSummary`, `fetchActiveSubscriptions`, `fetchAtRiskPage`, `fetchBusinessSnapshot` | brand repo | `api/Personal/*`. Parameters differ per tenant |
| `fetchQuickSummary` (`api/Revolution/Dashboard/QuickSummary`) | not wrapped | Not in the ticket's list |
| `searchDownlineLookup` + `normalizeDownlineLookup` | split | The call is `api/Personal/Enrollment/DownlineLookup` → brand repo (NEWU: `src/server/bff/bydesign/downline.ts`). Name splitting and row parsing → `genealogy` (`splitRepName`, row handling). The "unsuccessful envelope = empty list" rule is dropped: an unknown rep is an error, not an empty downline |

## Normalizers: `server/src/routes/reports.js` (lines 70–560 and the routes below them)

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `rec`, `pick`, `pickArray`, `deepPick`, `asStr`, `asBool`, `asInt` | reused | `src/normalize.ts` |
| `asNum` with hard-coded `HK`, `$`, `¥` | reused, currency made config | `createNumberReader({ currencySymbols })`, set via the client's `currencySymbols` option. Default strips only separators and whitespace |
| `normalizeBonusRun`, `normalizeBonusType` | reused | `commissions.ts` |
| `normalizePaymentStatement` | reused | `commissions.ts` |
| `enrichPaymentHistory` (merge statements into runs, batches of 4, max 24 runs) | brand repo | Product logic (how many periods to show, merge rules). Brands compose `getCommissions` + `getEarningsByCommissionPeriod` |
| `normalizeRequirement` | reused | `rank.ts`, plus rank-level fields from the documented view model |
| `normalizeVolumeEntry`, `buildVolumeLabelMap` | reused | `volume.ts`. Each volume now also keeps its raw `column` name |
| `normalizeLegDetail` | reused | `volume.ts` (ByDesign's order kept; AVA's sort is display logic) |
| `normalizeOrderDetail` | not wrapped yet | Belongs to `…/details/…`, see above |
| `normalizeOrganizationSummary`, `normalizeCustomerActivity`, `normalizeActivityMember`, `normalizeAtRiskMember` | brand repo | `api/Personal/Organization/*` |
| "Latest `OrderEndDate` only", 104-period cap, launch cutoff, `FORCE_HIDE_VOLUME` | brand repo | AVA product rules |
| `resolveReportRepDid` | not reused | Scope enforcement, rewritten in `rep-scope` |
| `unavailableMessage` | superseded | `BffError` messages |

## Genealogy: `server/src/lib/obo.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `loadDownline`: self excluded, deduped, one `findRepByRepDid` per member, **sequential** | reused + fixed | `genealogy.loadDownline`: cached per rep (one source call per window), and enrichment is one batch hook (`enrich`) instead of N sequential lookups. ByDesign's values win over enrichment |
| `searchDownline`: local match **plus a second upstream call** with `searchString` | reused + fixed | Local match only (RepDID, email, both name orders) over the cached set. No extra call; ByDesign's `searchString` matches names only anyway |
| `findDownlineMember` | reused | Answers only from the source's rows; failures propagate |
| `emailHasAccount`, `enrollmentBaseUrl`, `dashboardBaseUrl` | not reused | OBO/EBO and deployment concerns, for those packages |
| Local CTE tree in `routes/downline.js`, sponsor-tree and Shopify fallbacks in the OBO search route | not reused | The downline must come from ByDesign. No fallback exists: if the source fails, genealogy fails |

## Tests ported

| AVA test | Ported to |
|---|---|
| `lib/byDesign.downlineLookup.test.js` | `genealogy.test.ts` (row parsing, company names, numeric IDs, skipped rows) and `src/server/bff/__tests__/downline.test.ts` (envelope, unknown rep) |
| `lib/obo.test.js` | `genealogy.test.ts` (search by ID, email; self excluded) |
| `routes/downline.obo.test.js` | `genealogy.test.ts` (self excluded, enrichment: ByDesign name wins; no fallback). The Shopify/sponsor-tree fallback cases are intentionally not ported |

## `docs/bydesign-api-analysis.md`

Carried forward as [reference/newulife-api-catalog.md](reference/newulife-api-catalog.md), with a header noting
it describes the NewULife tenant.
