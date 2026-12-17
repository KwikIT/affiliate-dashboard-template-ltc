# F3 · ByDesign discovery results (LTC-2871), 2026-12-07

Sandbox `NewULifeSandbox`, rep 1939099. Shapes: `docs/bydesign/f3-shapes-2026-12-07.json`
(`scripts/bydesign-f3-paths.txt`). Typed call: `getBusinessSnapshotReport()` in `src/server/bff/bydesign/personal.ts`.

## GetBusinessSnapshotReport: confirmed

`GET api/Personal/Rep/GetBusinessSnapshotReport?repDID[&bonusRunID&localeID]` →
`{ IsSuccessful, ValidationErrors, Value: { ReportData[], Metadata[] } }`

- `ReportData[]`: one entry per period (2 by default: the last two weeks, e.g. `11/21/2026 - 11/27/2026`).
  Each has `Period` and `Columns[]` = `{ ColumnName, Value, DetailsLink }` (16 tiles). `Value` is a display string.
- `Metadata[]`: 18 rows, `ID` (e.g. 154, 176, 139…), `OverrideColumnName`, `CompDataTypeID`, `PageCollectionID`,
  `URL`, `Parameters`, `HiddenColumn`, `HiddenText`, `RevolutionColumnWidth`, `ShowRevColumnFooter`.
- **Column names follow the locale.** Without `localeID` the sandbox rep got Chinese labels. Pass the rep's
  `localeID` (or map tiles by `Metadata.ID`, which doesn't change with language) — never match on the label.

### Tiles and DetailsLink (sandbox, both periods)

| Tile (translated) | DetailsLink |
|---|---|
| Name | — |
| Commission active | QualificationDetails |
| Personal QV | — |
| Retail customer QV | QualificationDetails |
| Personal + retail customer QV | QualificationDetails |
| Left leg 5-week rolling QV | BonusVolumeResearch |
| Right leg 5-week rolling QV | BonusVolumeResearch |
| This week left leg CV | BonusVolumeResearch |
| This week right leg CV | BonusVolumeResearch (empty in the newer period) |
| Left / right carry-over CV | — |
| This week + carry-over left / right total CV | QualificationDetails |
| Left / right active personally sponsored | QualificationDetails |
| Total active personally sponsored | — |

So the snapshot **does** carry carry-over CV (the dashboard hero showed it as mock: "not available").
The links point at `api/Personal/Rep/QualificationDetails` and `api/Personal/Rep/BonusVolumeResearch`; their query
strings hold the required params (`BCQualID`, `CompQualAgentID`, `VolumeTypeID`, `Type`, `PeriodType`). F4 reads them.

## Other undocumented endpoints

| Endpoint | Result | Meaning |
|---|---|---|
| `api/Commissions/GetBonusRuns` | timeout (10 s) on a 90-day window, Weekly and Monthly | Retry with a shorter window / longer timeout when an API## ticket needs it |
| `api/Commissions/GetEarningsByCommissionPeriod` | 401 "Security access rights have been denied" | Our API account has no access (known). Ask New U only if a page needs it |
| `api/Personal/Rep/BonusVolumeResearch?repDID` alone | 404 | Route needs its other params: use the DetailsLink query (F4) |
