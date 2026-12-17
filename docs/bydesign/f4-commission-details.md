# F4 · Commission line-item detail (LTC-2872), 2026-12-07

Sandbox `NewULifeSandbox`, rep 1939099. Shapes: `docs/bydesign/f4-shapes-2026-12-07.json` (paths built by
`scripts/bydesign-f4-paths.mts` from the snapshot's DetailsLinks). Typed calls in `src/server/bff/bydesign/personal.ts`:
`getBonusVolumeResearch()`, `getQualificationDetails()`; commissions via `bd.getCommissions()`.

## Answer: per-order commission lines — **No**

None of the three endpoints returns a bonus **amount** per order or per rep:

| Endpoint | Confirmed shape | Money per order? |
|---|---|---|
| `Personal/Commissions/Commissions` | `BonusRunCollection[]` (`BonusRunID, Description, Amount, TotalEarned, Period, DateCreated`; 21 runs) + `BonusTypeCollection[]` (`BonusRunID, BonusPeriodID, Description, FutureAmount, CreditAmount, Amount, TotalEarned`; 192 rows) | No: per run and per bonus type |
| `Personal/Rep/BonusVolumeResearch` (`Type, BCQualID, VolumeTypeID, CompQualAgentID, PeriodType`) | `VolumeTotal, TotalOrders, NormalOrders, ReturnOrders, BonusPeriod, IsCommittedPeriod` + `VolumeByRep[]` (RepDID, Level, Volume, IsPersonallySponsored) + `VolumeByOrder[]` (**OrderID**, OrderDate, RepDID, Level, Volume, OrderType, IsAutoShip) + `VolumeByMarket[]` | No: **volume** per order |
| `Personal/Rep/QualificationDetails` (`BCQualID, CompQualAgentID`) | `ReportTitle`, `Achievement[]` / `BreakDown[]` (question → value, BreakDown may link on), optional `ReportData[]` rows keyed `"Name{CONTACT}"`, `"Active for commissions{BOOL}"` + `Columns[]` captions | No: qualification status |

Per-order money would mean recalculating the comp plan: we don't. If the page must have it, it's BDT custom
work → question to New U (F9).

Notes from the sandbox: `PeriodType=1` (rolling) answered "Organization not found for Agent ID …"; some calls
took 6–10 s (one timed out at 10 s): cache them and load the drill-down on demand, not with the page.

## Proposed Commission Details layout (only data that exists)

1. **Periods** — `BonusRunCollection`: period, total earned, committed/projected (`IsCommittedPeriod` or a negative run id).
2. **Period → bonus types** — `BonusTypeCollection` for that `BonusRunID`: bonus, amount (plus future / credit amount
   when non-zero). The period total is ByDesign's `TotalEarned`, not our sum.
3. **What counted this period** — snapshot tiles (`GetBusinessSnapshotReport`, F3) for that period; a tile with a
   DetailsLink opens:
   - volume tiles → `BonusVolumeResearch`: tabs *By order* (ByDesign OrderID → our order via `sync_order_links`, date,
     rep, level, QV/CV, autoship), *By rep*, *By market*; labelled "volume", never money;
   - qualification tiles → `QualificationDetails`: achievement + breakdown + member rows.
4. Footer: "Amounts per bonus type come from ByDesign. ByDesign doesn't split a bonus by order."

The current mock page (`src/app/(app)/commissions/details`) shows money per source rep/customer row: that row has no
source and changes to (3) when the page goes live (API12).
