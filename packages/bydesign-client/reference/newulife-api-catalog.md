> **Carried forward from AVA** (`newulife/AVA-Affiliate-Dashboard`, `docs/bydesign-api-analysis.md`, main @ `9c94da0`), unchanged below this note.
>
> This catalog is for the **NewULife** ByDesign instance. Every `api/Personal/*` route in it is a NewULife
> customisation and must not be called from this package. Use it as a map of what a ByDesign instance
> *can* expose and verify each endpoint against the brand's own Help page (`<base URL>/Help`).
> "AVA" in the text means the AVA dashboard, which used this catalog first.

# ByDesign API Analysis — Affiliate Business Data for AVA

**Purpose:** Catalog of every ByDesign (Freedom) API endpoint useful for showing NewULife affiliates their business data — earnings, commissions, bonus runs, rank & rank progress, volume, downline/genealogy, customer orders, and referrals. This is the spec for the follow-up integration task ("Affiliate reports from ByDesign API").

**Sources:**
- Live REST Help pages: `https://webapi.bydesign.com/NewULifeSandbox/Help` (verified 2026-09-01, API version 2.10.647.2979)
- Legacy SOAP docs (uploaded ZIP `attached_assets/bydesign_api_documentation_(kb)_(2)_1788248407710.zip`):
  - *ByDesign API And Replicated Site Documentation* v3.0 (2016-08-15)
  - *ByDesign API Schema* v2.12 (2017-02-15, PDF + XML)
  - *Promotions API* (2016-08-15)

---

## 1. Auth model & base URLs

### Modern REST ("ByDesign SOA API" / Freedom Web API)
- **Base URL (sandbox):** `https://webapi.bydesign.com/NewULifeSandbox/`
- **Base URL (production):** `https://webapi.bydesign.com/NewULife/` (same host, client-name path segment; confirm exact production segment with NewULife before go-live)
- **Auth:** HTTP **Basic authentication** using a **Freedom API Account** (created inside the Freedom BackOffice). Every call requires it.
- **Serialization:** Every endpoint supports **JSON and XML**; negotiate via `Content-Type` / `Accept` headers.
- **Back-office UI (context only):** `https://backoffice.bydesign.com/NewULifeSandbox/...` — already linked from AVA (`artifacts/more-health/src/lib/byDesign.ts` builds order-search and rep-dashboard URLs there). The back office is a website, not an API.

### Legacy SOAP APIs
- **Extranet API (reporting):** `https://api.securefreedom.com/{CLIENTNAME}/Webservice/ExtranetAPI.asmx?wsdl`
- **Online API (signups/orders/core):** same host, `OnlineAPI.asmx`; also Order, AutoShip, Generic Web Service, Leads, Promotions APIs.
- **Auth:** every method takes a `Credentials` element (username/password of the API account) in the SOAP body.
- The Extranet API is explicitly "the main API used for reporting" (`GetOrders`, `GetGenealogyReport`, `GetCommissions`, volume reports, earnings).

---

## 2. REST endpoint catalog (affiliate-relevant, verified from live Help pages)

### 2.1 Earnings / Commissions / Bonus runs

| Endpoint | Params | Key response fields | Notes |
|---|---|---|---|
| `GET api/Commissions/GetBonusRuns?startDate&endDate&periodCalendar` | dates required; `periodCalendar`: `"Monthly"`, `"Weekly"`, … (default `All`) | untyped (`IHttpActionResult`, no sample) — list of bonus runs for the window | Use to enumerate bonus periods before pulling earnings |
| `GET api/Commissions/GetEarningsByCommissionPeriod?repDID&bonusRunID&localeID&periodCalendar&period` | `repDID` required; `bonusRunID` optional (else resolved from `period`: `Current`/`Previous`, previous limited to 50 runs) | untyped (no sample published) — per-period earnings | REST equivalent of SOAP `GetEarnings*` |
| `GET api/Personal/Commissions/Commissions?repDID&localeID&startDate&endDate&returnAll` | `repDID` required; `returnAll=true` → all data since JoinDate | `IExtranetGetCommissionsViewModel`: `BonusRunCollection[]`, `BonusTypeCollection[]` | **NewULife custom** (Personal/*). Superset of `GET api/Extranet/Commissions/Commissions?repDID&localeID`, which returns the same view model without date filtering |
| `GET api/Extranet/Commissions/Commissions?repDID&localeID` | `repDID` required | same view model as above | Plain extranet commissions report |
| `GET api/Personal/Bonus/Report/Momentum?guid&start_date&end_date` | `guid` (rep-specific GUID) required; dates optional | `MomentumBonusViewModel`: `Adjustments[]` (`AdjustmentDate`, `StatementLine`, `Amount`, `CurrencyTypeID/Abbreviation/Symbol`), `Periods[]` (`BonusRunID`, `PeriodStartDate/EndDate`, `RankDescription`) | **NewULife custom** momentum-bonus report; keyed by a rep GUID, not repDID |
| `GET api/Bonus/Check` and `GET api/Bonus/Check/Get/{payOutProcessID}/{checkNumber}/{payOutMethodID}` | — | returns a string (check/PDF reference) | Check/payout retrieval; `POST .../Void` & `UnVoid` are admin-side |
| `GET api/Personal/Rep/GetBusinessSnapshotReport?repDID&localeID&bonusRunID` | `repDID` required | untyped (no sample) | **NewULife custom** all-in-one business snapshot per bonus run |

### 2.2 Rank & rank progress

| Endpoint | Params | Key response fields | Notes |
|---|---|---|---|
| `GET api/Personal/Rep/RankSummary?repDID&localeID` | `repDID` required | `RankSummary`: `CurrentPeriodRank`, `LastPeriodRank`, `LastCommittedRank`, `HighestRank`, `First/LastAchievedHighestRank`, period descriptions | **NewULife custom**; ideal for a dashboard rank card |
| `GET api/Commissions/RankProgressRequirements?repDID&localeID&periodCalendar&period` | `repDID` required; `periodCalendar` `Monthly`/`Weekly`; `period` `Current`/`Previous` | `RankProgressRequirementsViewModel[]`: `Rank`, `RankTypeId`, `ProgressPercentage`, `Requirements[]` (`AgentDescription`, `Value`, `Required`, `IsAchieved`) | Per-rank requirement checklist with achieved flags — perfect for progress bars |
| `GET api/Personal/Rep/RankProgressRequirements?repDID&localeID` | `repDID` required | same view model, no period selection | **NewULife custom** simplified variant |
| `GET api/user/rep/{repDID}/rank` | `repDID` required | plain string (rank description) | Cheap current-rank lookup |
| `GET api/Revolution/Dashboard/QuickSummary?repDID` | `repDID` required | `QuickSummary`: `RankProgressPercentage`, `CurrentRankName`, `NextRankName`, `ProjectedCommissions[]` (multi-currency) | Single call for "rank + projected commissions" hero widget |
| `GET api/admin/rankType` / `GET api/admin/rankType/{rankTypeID}` | — | rank-type reference data | Lookup table for rank IDs |
| `GET api/Personal/Rep/QualificationDetails?repDID&BCQualID&CompQualAgentID&localeID&countryId` | `repDID`, `BCQualID`, `CompQualAgentID` required | untyped | **NewULife custom** qualification drilldown |
| `GET api/Personal/Rep/BonusVolumeResearch?repDID&Type&BCQualID&VolumeTypeID&CompQualAgentID&PeriodType&localeID` | — | untyped | **NewULife custom** volume-research drilldown |

### 2.3 Volume reports

| Endpoint | Params | Key response fields | Notes |
|---|---|---|---|
| `GET api/commissions/volumeReport/{repDID}` | `repDID` required | `VolumeReportViewModel[]`: `VolumeTypeID`, `GenealogyTypeID/Description`, `PlanType`, `Description`, `OrderStartDate/EndDate`, `Volumes` (dictionary of column → decimal, "any volume column enabled for Extranet") | REST equivalent of SOAP `GetVolumeReport` |
| `GET api/commissions/volumeReport/{repDID}/detailByLeg/{volumeTypeID}` | both required | `VolumeReportDetailByLegViewModel[]`: `BCKey`, `RepDID`, `Name`, `LegVolume` | REST equivalent of `GetVolumeReportDetailByLeg` |
| `GET api/commissions/volumeReport/{repDID}/details/{volumeTypeID}/{columnName}?bcDID` | `columnName` e.g. `BreakawayGV`; `bcDID` `-1` = all business centers | `IRepVolumeReportDetails[]`: `BCDID`, `Level`, `RepDID`, `RepName`, `Rank`, `CustomerDID`, `CustomerName`, `OrderID`, `OrderDate`, `OrderAmount`, `Volume` | Order-level provenance of any volume number (REST equivalent of `GetVolumeReportDetails`) |
| `GET api/Admin/Volume/VolumeTypeColumn` (+`/{id}`) | — | volume column reference data | Lookup table for column names |

### 2.4 Downline / Organization / Genealogy

All `api/Personal/Organization/*` endpoints are **NewULife custom** and share binary-plan semantics: `treeType` = `Binary` or `Sponsorship`, `leg` = `L`/`R`/`Both`, `market` = country filter (`USA`, `CANADA`, `JAPAN`, …).

| Endpoint | Params | Key response fields |
|---|---|---|
| `GET api/Personal/Organization/Summary?repDID&startDate&endDate&leg&treeType&market` | dates default to last 30 days | `IOrganizationSummaryViewModel`: active count, earner count, subscription count, rank totals |
| `GET api/Personal/Organization/DrillDown?repDID&rankTypeID&startDate&endDate&leg&treeType&market` | `rankTypeID` required | `IOrganizationDrillDownViewModel`: `RankTypeID`, `RankName`, `Representatives[]` (`IRepDetailViewModel`) |
| `GET api/Personal/Organization/ActiveSubscriptions?repDID&startDate&endDate&leg&treeType&market` | defaults to last 90 days | `TotalActiveSubscriptions`, `TotalUniqueActiveMembers`, `TotalQV`, `TotalCV`, `Representatives[]` |
| `GET api/Personal/Organization/AtRisk?repDID&startDate&endDate&treeType&leg&market&pageNumber&pageSize` | paged (default 100/page); window defaults to last 4 weeks | `Representatives[]` (`IAtRiskRepViewModel`), `TotalCount`, paging fields |
| `GET api/Personal/Organization/SubscriptionOrders?repDID&startDate&endDate` | — | `Orders[]` from autoship schedules |
| `GET api/Personal/Organization/OrderDetails?orderID` | — | `OrderID`, `RepDID`, `RepName`, `OrderDate`, `TotalQV`, `TotalCV`, `TotalPrice`, `LineItems[]` |
| `GET api/Personal/Enrollment/DownlineLookup?repDID&searchString` | — | `Result[]` of `IRepSearchBasicViewModel` wrapped in `ApiResult` | Downline rep search (used for placement during enrollment, works as a name lookup) |

> **Gap:** there is **no REST endpoint that returns the full genealogy tree structure** (parent/child placement, unlimited levels). The Organization endpoints aggregate/summarize; a true tree still requires SOAP `GetGenealogyReport`/`_v2` (see §3).

### 2.5 Orders / Customers

| Endpoint | Params | Key response fields | Notes |
|---|---|---|---|
| `GET api/Personal/FullOrderDetails?startDate&endDate&orderID&shipCountry[]` | dates required | `IFullOrderViewModel[]`: `OrderDetails[]` (line items), `Payments[]` | **NewULife custom** full order export; `POST api/Personal/FullOrderDetails` accepts a body for bulk queries |
| `GET api/Personal/Order/ByDateRange?startDate&endDate&statusIds[]` | dates required; omit `statusIds` for all | same `IFullOrderViewModel[]` shape | **NewULife custom**; `POST api/Personal/Order/ByOrderIds` for explicit ID lists |
| `GET api/integration/verb/GetCustomerInfo?customerDID&repDID&firstOrderRuleType` | `customerDID` required; `firstOrderRuleType`: `FirstPostedOrder` / `FirstPostedOrderWithVolume` | `IVerbGetCustomerInfo` in `ApiResult` wrapper | Customer + first-order attribution under a given rep |
| `GET api/Personal/Report/OrdersByProductID?productID[]&repDID&customerDID&startOrderDate&endOrderDate` | — | untyped | **NewULife custom** product-level order report |
| `GET api/Personal/Report/RepLoyaltyProgramOrders?repDID&startDate&endDate` / `LoyaltyProgramOrders?customerDID&…` | — | untyped | Loyalty program orders |
| `OrderTracking`, `OrderStatus`, `OrderInformation` sections | — | shipment tracking / status lookups | Secondary; per-order detail pages |

### 2.6 Referrals / Dashboard / misc

| Endpoint | Params | Key response fields | Notes |
|---|---|---|---|
| `GET api/Personal/Report/CustomerReferralReport?customerDID` | `customerDID` required | `CustomerReferralInfo`: `CustomerReferralLink`, `LoyaltyRewardLevel`, `TotalLoyaltyRewards`, `TotalReferralRewards`, `TotalPromoCodeRedeemedTimes` | **NewULife custom** — customer (not rep) referral stats |
| `GET api/Revolution/Dashboard/QuickSummary?repDID` | see §2.2 | rank progress + projected commissions | Best single dashboard call |
| `GET api/Extranet/Dashboard` (+`/{DashboardID}?localeID`) | — | `Dashboard[]`: `DashboardID`, `DashboardName`, Territory/Country/State/City/PostalCode | Territory-based dashboard *definitions*, not metrics — of limited use to AVA |
| `GET api/Personal/Rep/AdditionalInfo?repDID` | — | rep profile extras | Profile enrichment |
| `GET api/Personal/Shopex/Rep/commissions...` | — | Shopex-specific | China (Shopex/NULCN) market only; ignore for AVA |

**Note on `CustomBonusReport` / `CustomReport` / `CustomCommissions` Help sections:** these section headers exist on the Help index, but the NewULife sandbox currently exposes their functionality under the `api/Personal/*` routes above (Momentum, BusinessSnapshot, BonusVolumeResearch, FullOrderDetails, Report/*). No additional standalone `api/CustomReport/*` GET endpoints are published on the sandbox Help index.

---

## 3. Legacy SOAP Extranet API (fallback catalog)

From the v2.12 schema ("Methods: ByDesign Extranet API"). Auth: `Credentials` element per call. Marked with their REST equivalent where one exists.

| SOAP method | Purpose | REST equivalent |
|---|---|---|
| `GetCommissions` / `GetCommissionsBC` | Bonus periods + commissions paid per rep (/business center) | `api/Extranet/Commissions/Commissions`, `api/Personal/Commissions/Commissions` |
| `GetCommissionSubtotals` / `...BC` | Subtotals per bonus type for a bonus period | Partially: `GetEarningsByCommissionPeriod` |
| `GetCommissionDetails` / `GetCommissionDetailsBC` | Drilldown per bonus type for a period | **SOAP-only** (no published REST drilldown by bonus type) |
| `GetEarnings` / `GetEarnings_V2` / `GetEarnings_V3` | Check notes/numbers, payout dates, bonus & adjustment amounts (V3 adds base/rep currency) | `api/Commissions/GetEarningsByCommissionPeriod` (untyped); check numbers also via `api/Bonus/Check` |
| `GetPaidAdjustmentsDetail` | Adjustment details for a payout | **SOAP-only** (Momentum report covers only momentum-bonus adjustments) |
| `GetVolumeReport` | Rep volume report (Extranet-style) | `api/commissions/volumeReport/{repDID}` |
| `GetVolumeReportDetailByLeg` / `...ByLeg2(+Summary)` | Leg-ordered volume detail | `api/commissions/volumeReport/{repDID}/detailByLeg/{volumeTypeID}` |
| `GetVolumeReportDetails(+Summary)` / `GetVolumeReportPersonalDetails` | Order-level provenance for a volume column | `api/commissions/volumeReport/{repDID}/details/{volumeTypeID}/{columnName}` |
| `GetVolumeReportByLevelDetails(+Summary)`, `GetVolumeTotalsByLevel`, `GetVolumeTotalsByRep` | Volume by genealogy level | **SOAP-only** |
| `GetGenealogyReport` / `_v2` / `Extended` | Full genealogy tree dataset with volume stats (client-custom procedure, no fixed schema; `_v2` adds MaxLevelsDeep; Extended includes cancelled reps) | **SOAP-only** — the only full-tree API |
| `GetPersSponByLeg` | Personally sponsored signups by leg | Partially: `Organization/Summary` + `DownlineLookup` |
| `GetOrders` / `GetOrdersByCustomer` | Last 16 (or all) orders per rep / customer | `api/Personal/Order/ByDateRange`, `api/Personal/FullOrderDetails` |
| `GetCustomerOrders` | All customer orders for a rep | `api/Personal/FullOrderDetails` |
| `GetDownlineReturnOrders` | Return orders in downline (last 30 days) | **SOAP-only** |
| `GetRecentGrowthStatistics` | Growth stats | **SOAP-only** (undocumented shape) |
| `BindRanks`, `BindGenealogyTypes` | Rank / genealogy-type reference lists | `api/admin/rankType`, `api/Admin/GenealogyPositionMethod` |
| `GetHoldingTank(+Settings)`, `UpdateHoldingTank`, `Get/SetPreferredPlacement` | Placement management | **SOAP-only** (out of AVA reporting scope) |
| `LocateARep`, `LocateRepsInRange`, `GetRepsByEmail` | Rep search | Partially: `DownlineLookup` (downline only) |
| Shipping profiles, trouble tickets, co-applicant, CustomerToRep | Non-reporting utilities | Out of scope |

Other SOAP services (Online API — `CreateCustomer`, `CreateOrder`, `CreateRep`; Order API; AutoShip API; Promotions API) are write/transaction oriented and out of scope for affiliate reporting.

---

## 4. Recommendations — per AVA affiliate report

| AVA report | Primary endpoint(s) | Fallback / notes |
|---|---|---|
| **Dashboard hero (rank, next rank, projected commissions)** | `api/Revolution/Dashboard/QuickSummary?repDID` | Supplement with `api/Personal/Rep/RankSummary` for highest/last-committed rank |
| **Earnings history & statements** | `api/Personal/Commissions/Commissions?repDID&returnAll=true` (bonus runs + bonus types); `api/Commissions/GetEarningsByCommissionPeriod` per period | SOAP `GetEarnings_V3` if REST payload lacks check numbers/currency; `api/Bonus/Check` for check refs |
| **Bonus-run browser** | `api/Commissions/GetBonusRuns?startDate&endDate` → per-run `GetEarningsByCommissionPeriod` | — |
| **Commission drilldown by bonus type** | — | **SOAP `GetCommissionDetails` only**; or accept the coarser `BonusTypeCollection` from the Commissions view model |
| **Momentum bonus report** | `api/Personal/Bonus/Report/Momentum?guid` | Requires the rep's GUID — need a lookup step (rep profile) before calling |
| **Rank progress tracker** | `api/Commissions/RankProgressRequirements?repDID&period=Current` (per-requirement `Value/Required/IsAchieved`) | `api/Personal/Rep/RankProgressRequirements` (simpler); `api/user/rep/{repDID}/rank` for cheap current rank |
| **Volume report** | `api/commissions/volumeReport/{repDID}`; drill with `/detailByLeg/{volumeTypeID}` and `/details/{volumeTypeID}/{columnName}` | Column names are dynamic (`Volumes` dictionary) — render dynamically; `api/Admin/Volume/VolumeTypeColumn` for labels |
| **Team/organization overview** | `api/Personal/Organization/Summary` + `DrillDown` + `ActiveSubscriptions` + `AtRisk` | These are purpose-built NewULife endpoints; prefer them over raw genealogy |
| **Full genealogy tree view** | — | **SOAP `GetGenealogyReport_v2` only** (client-custom dataset, no fixed schema — prototype against sandbox before committing UI) |
| **Customer orders** | `api/Personal/Order/ByDateRange` or `api/Personal/FullOrderDetails` (line items + payments); `api/Personal/Organization/OrderDetails?orderID` for QV/CV per order | `api/integration/verb/GetCustomerInfo` for first-order attribution |
| **Subscriptions/autoship** | `api/Personal/Organization/ActiveSubscriptions`, `SubscriptionOrders` | — |
| **Referrals** | `api/Personal/Report/CustomerReferralReport?customerDID` (customer-side); rep-side referral link continues to be built locally from repDID (existing AVA behavior) | No rep-level referral-earnings REST endpoint found |

### Data NOT available (or only via SOAP)
- **Full genealogy tree structure** — SOAP `GetGenealogyReport*` only; no REST equivalent.
- **Commission drilldown by bonus type** (`GetCommissionDetails`) and **paid-adjustment detail** — SOAP-only.
- **Volume by genealogy level** (`GetVolumeReportByLevelDetails`, `GetVolumeTotalsByLevel/ByRep`) — SOAP-only.
- **Downline return orders** — SOAP-only (`GetDownlineReturnOrders`, 30-day window).
- **Rep-level referral earnings report** — not exposed; referral report is customer-keyed.
- Several NewULife custom REST endpoints (`GetEarningsByCommissionPeriod`, `GetBusinessSnapshotReport`, `QualificationDetails`, `BonusVolumeResearch`, `DownlineLookup`, `OrdersByProductID`) publish **no response schema** ("Sample not available") — response shapes must be confirmed with sandbox credentials during integration.

### Verified sandbox response shapes (captured 2026-09-01, live sandbox)

- `api/commissions/volumeReport/{repDID}` → root-level array (795 rows for a test rep — **full weekly history since launch**, one "Volume Week" + one "Qualification Volume" row per week). Row: `{ VolumeTypeID, GenealogyTypeID, GenealogyTypeDescription, PlanType, Description, OrderStartDate, OrderEndDate, Volumes }`; `Volumes` keys observed: `PV`, `LV`, `RV` (raw column names). AVA's team report keeps only rows sharing the latest `OrderEndDate`.
- `api/Admin/Volume/VolumeTypeColumn` → array of `{ ID, GenealogyTypeID, ColumnName, CaptionExtranet, CaptionBackOffice, IsVisibleExtranet, … }`; maps `PV` → "Total PV" etc. Used for friendly volume column labels.
- `api/Personal/Enrollment/DownlineLookup?repDID&searchString` → `{ IsSuccessful, MessageTranslationKey, Message, Result: [{ RepDID, RepName }] }`. `RepName` is `"Last, First"` (companies have no comma). Omitting `searchString` returns the full downline; an explicit empty `searchString=` is rejected. The result includes the searching rep itself. Unknown repDID → `IsSuccessful: false` with key `CS_WEBAPI_ENROLLMENT_SPONSORLOOKUP_REPDID_NOTFOUND`.
- `api/Personal/Organization/Summary` → flat `{ RepDID, StartDate, EndDate, TreeType, ActiveCount, EarnerCount, SubscriptionCount, ActiveTotal, RankTotals[] }`.
- `api/Personal/Organization/ActiveSubscriptions` → `{ TotalActiveSubscriptions, TotalUniqueActiveMembers, TotalQV, TotalCV, StartDate, EndDate, TreeType, Representatives[] }`; member rows: `{ RepDID, RepName, LastOrderDate, ActiveSubscriptionCount, TotalQV, TotalCV, BillCountry, BinaryLeg }` (no `Rank` field).

### Integration cautions
1. **All calls require a Freedom API account** (Basic auth) — request sandbox credentials before the follow-up task; the Help pages are public but the APIs are not.
2. **Rate/size limits are undocumented** — `AtRisk` is the only paged endpoint; date-bound every other query.
3. **`repDID` is the universal key** and AVA already stores verified RepDIDs on session — pass only the session repDID server-side (never a client-supplied one) to avoid cross-affiliate data exposure.
4. The Momentum endpoint is keyed by **rep GUID**, not repDID — map via rep profile first.
5. Sandbox vs production: everything above was verified against `NewULifeSandbox`; production path segment and comp-plan configuration (period calendars, volume columns, bonus types) may differ.
