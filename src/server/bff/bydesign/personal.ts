// NEWU's tenant-specific api/Personal/* endpoints used by the dashboard. They aren't standard Freedom
// endpoints (parameters differ per tenant), so they live here and not in @kwikit/bydesign-client.
// Types are the responses exactly as ByDesign sends them (sandbox, rep 1939099).

import { BffError } from "@kwikit/bff-core";
import { assertRepDID, BYDESIGN_UPSTREAM, type ByDesignClient } from "@kwikit/bydesign-client";

// One rank from Personal/Rep/RankProgressRequirements. The list holds every rank, lowest first.
// Requirement labels come from ByDesign's comp plan setup, e.g. "PS Active in Left Leg".
export interface RankProgressRequirements {
  Rank: string;
  // Same ids as RANKS[].rankTypeID in lib/data/compplan.ts (5 = Associate ... 50 = Platinum Diamond).
  RankTypeId: number;
  ProgressPercentage: number;
  Requirements: {
    AgentDescription: string;
    Value: number;
    // 0 for informational rows such as "Organic Rank".
    Required: number;
    IsAchieved: boolean;
  }[];
}

// Rank names (not ids) for the current, last and last committed bonus periods.
// Empty strings when the rep has no rank for that period.
export interface RankSummary {
  CurrentPeriodRank: string;
  LastPeriodRank: string;
  LastCommittedRank: string;
  // Came back empty in the sandbox; the lifetime rank comes from rep info instead.
  HighestRank: string;
  // e.g. "07/25/2026 - 07/31/2026".
  CurrentPeriodDescription: string;
  LastPeriodDescription: string;
  LastCommittedPeriodDescription: string;
}

export interface OrganizationSummaryQuery {
  // Dates as YYYY-MM-DD. ByDesign defaults to the last 30 days.
  startDate?: string;
  endDate?: string;
  // Binary leg. Omit for both legs. Ignored by the Sponsorship tree.
  leg?: "left" | "right";
  treeType?: "Binary" | "Sponsorship";
  // Country filter, e.g. "USA".
  market?: string;
}

export interface OrganizationSummary {
  RepDID: string;
  StartDate: string;
  EndDate: string;
  // "Left" / "Right"; missing for both legs.
  Leg?: string;
  TreeType: string;
  ActiveCount: number;
  EarnerCount: number;
  SubscriptionCount: number;
  // Volume of the active reps in the window. TODO(F9): confirm with ByDesign which volume this is (QV or BCV).
  ActiveTotal: number;
  RankTotals: { RankTypeID: number; RankName: string; RankAbbreviation: string; Count: number }[];
}

const shapeError = (detail: string) => new BffError("UPSTREAM_ERROR", { upstream: BYDESIGN_UPSTREAM, detail });

// The standard api/Commissions/RankProgressRequirements answers with a Trace-ID fault in the NEWU
// sandbox, so the dashboard uses this variant.
export async function getRankProgressRequirements(bd: ByDesignClient, repDID: string): Promise<RankProgressRequirements[]> {
  assertRepDID(repDID);
  const ranks = await bd.get<RankProgressRequirements[] | null>("api/Personal/Rep/RankProgressRequirements", { params: { repDID }, cache: true });
  if (!Array.isArray(ranks)) throw shapeError("rank progress is not a list");
  return ranks;
}

export async function getRankSummary(bd: ByDesignClient, repDID: string): Promise<RankSummary> {
  assertRepDID(repDID);
  const summary = await bd.get<RankSummary | null>("api/Personal/Rep/RankSummary", { params: { repDID }, cache: true });
  if (!summary) throw shapeError("empty rank summary");
  return summary;
}

export async function getOrganizationSummary(bd: ByDesignClient, repDID: string, filter: OrganizationSummaryQuery = {}): Promise<OrganizationSummary> {
  assertRepDID(repDID);
  const summary = await bd.get<OrganizationSummary | null>("api/Personal/Organization/Summary", { params: { repDID, ...filter }, cache: true });
  if (!summary) throw shapeError("empty organization summary");
  return summary;
}

// Personal/Rep/GetBusinessSnapshotReport (2392): NEWU's all-in-one business snapshot, one entry per period.
// No schema on the help page; shape from the sandbox (rep 1939099, 2026-12-07, F3): 2 periods × 16 columns,
// 18 metadata rows. Values are display strings as ByDesign formats them: never parse them into comp values.
export interface BusinessSnapshotColumn {
  ColumnName: string;
  Value: string;
  // Link to the drill-down for this tile; may be empty.
  DetailsLink: string;
}

export interface BusinessSnapshotMetadata {
  ID: string;
  OverrideColumnName: string;
  CompDataTypeID: number;
  PageCollectionID: number;
  URL: string;
  Parameters: string;
  // 1 = hidden column.
  HiddenColumn: number;
  HiddenText: string;
  RevolutionColumnWidth: number;
  ShowRevColumnFooter: boolean;
}

export interface BusinessSnapshotReport {
  ReportData: { Period: string; Columns: BusinessSnapshotColumn[] }[];
  Metadata: BusinessSnapshotMetadata[];
}

// bonusRunID: a specific run; omitted, ByDesign picks its default periods.
export async function getBusinessSnapshotReport(bd: ByDesignClient, repDID: string, query: { bonusRunID?: number; localeID?: number } = {}): Promise<BusinessSnapshotReport> {
  assertRepDID(repDID);
  const body = await bd.get<{ Value?: BusinessSnapshotReport | null } | null>("api/Personal/Rep/GetBusinessSnapshotReport", { params: { repDID, ...query }, cache: true });
  const report = body?.Value;
  if (!report || !Array.isArray(report.ReportData) || !Array.isArray(report.Metadata)) throw shapeError("business snapshot has no ReportData/Metadata");
  return report;
}

// Personal/Rep/BonusVolumeResearch (2392): the volume behind one snapshot tile (by rep, by order, by market).
// Shape from the sandbox (rep 1939099, 2026-12-07, F4). Params come from the tile's DetailsLink, e.g.
// Type=LV|RV, BCQualID, VolumeTypeID, CompQualAgentID, PeriodType (0 = this week; 1 = rolling, which answered
// "Organization not found for Agent ID …" in the sandbox). Without them ByDesign answers 404.
// Volumes, not money: ByDesign has no commission amount per order (F4).
export interface BonusVolumeResearchParams {
  Type: string;
  BCQualID: string | number;
  VolumeTypeID: string | number;
  CompQualAgentID: string | number;
  PeriodType: string | number;
  localeID?: number;
}

export interface BonusVolumeResearch {
  VolumeTotal: number;
  RepsWithOrders: number;
  TotalOrders: number;
  NormalOrders: number;
  ReturnOrders: number;
  RepDID: string;
  RepName: string;
  BonusPeriod: string;
  IsCommittedPeriod: boolean;
  VolumeByRep: { ContactID: number; RepDID: string; RepName: string; NormalOrders: number; ReturnOrders: number; Level: number; Volume: number; DisplayVolume: string; IsPersonallySponsored: boolean }[];
  VolumeByOrder: { Level: number; ContactID: number; RepDID: string; RepName: string; OrderID: number; OrderDate: string; OrderDateString: string; Volume: number; DisplayVolume: string; OrderType: string; IsPersonallySponsored: boolean; IsAutoShip: boolean }[];
  VolumeByMarket: { Market: string; NormalOrders: number; ReturnOrders: number; Volume: number; DisplayVolume: string }[];
}

export async function getBonusVolumeResearch(bd: ByDesignClient, repDID: string, params: BonusVolumeResearchParams): Promise<BonusVolumeResearch> {
  assertRepDID(repDID);
  const body = await bd.get<{ Value?: BonusVolumeResearch | null } | null>("api/Personal/Rep/BonusVolumeResearch", { params: { repDID, ...params }, cache: true });
  const research = body?.Value;
  if (!research || !Array.isArray(research.VolumeByOrder)) throw shapeError("bonus volume research has no VolumeByOrder");
  return research;
}

// Personal/Rep/QualificationDetails (2392): why a qualification tile is (not) met. Shape from the sandbox (F4).
// ReportData rows are keyed by column names with type tags, e.g. "Name{CONTACT}", "Active for commissions{BOOL}";
// Columns[] gives each key's caption. Achievement / BreakDown are question → value lines (BreakDown may link on).
export interface QualificationDetails {
  ReportTitle: string;
  BCQualID: number;
  CompQualAgentID: number;
  OverrideDisplay: { IsSubAgentOverride: boolean; IsExplanationOverride: boolean };
  IsReportDataVisible: boolean;
  IsCountryAware: boolean;
  // Missing when the qualification has no rows.
  ReportData?: Record<string, string>[];
  Columns?: { ColumnName: string; Caption: string }[];
  AchievementHtml: string;
  BreakDownHtml: string;
  Achievement: { Question: string; Value: string }[];
  BreakDown: { Question: string; Value: string; DetailsLink: string }[];
}

export async function getQualificationDetails(bd: ByDesignClient, repDID: string, params: { BCQualID: string | number; CompQualAgentID: string | number; localeID?: number; countryId?: number }): Promise<QualificationDetails> {
  assertRepDID(repDID);
  const body = await bd.get<{ Value?: QualificationDetails | null } | null>("api/Personal/Rep/QualificationDetails", { params: { repDID, ...params }, cache: true });
  const details = body?.Value;
  if (!details || !Array.isArray(details.Achievement)) throw shapeError("qualification details has no Achievement");
  return details;
}

// NEWU's rank type ids (5 = Associate … 50 = Platinum Diamond). DrillDown needs one; any other id answers
// 400 "Invalid RankTypeID" (sandbox, 2026-12-14).
export const NEWU_RANK_TYPE_IDS = [5, 10, 14, 15, 19, 20, 25, 30, 35, 40, 45, 50] as const;

// One member from Personal/Organization/DrillDown. Only the placement fields are typed: the response also
// carries name, email, phone, countries, rank and QV, which nothing here keeps.
export interface DrillDownMember {
  RepDID: string;
  // The member's side under its own binary upline (UplineRepDID): "L" or "R" (sandbox, 2026-12-14: checked edge
  // by edge against rep info). Not the side of the rep who asked.
  BinaryLeg: string | null;
}

export interface DrillDownQuery {
  rankTypeID: number;
  treeType?: "Binary" | "Sponsorship";
  // Without a window ByDesign applies its own default and leaves older members out (sandbox: 10 of 18).
  startDate?: string;
  endDate?: string;
  leg?: "Left" | "Right";
}

// The members of one rank anywhere in the rep's downline (the rep excluded).
export async function getOrganizationDrillDown(bd: ByDesignClient, repDID: string, query: DrillDownQuery): Promise<DrillDownMember[]> {
  assertRepDID(repDID);
  const body = await bd.get<{ Representatives?: Record<string, unknown>[] | null } | null>("api/Personal/Organization/DrillDown", {
    params: { repDID, treeType: "Binary", ...query, rankTypeID: String(query.rankTypeID) },
  });
  return (body?.Representatives ?? []).map((r) => ({
    RepDID: String(r.RepDID ?? "").trim(),
    BinaryLeg: typeof r.BinaryLeg === "string" && r.BinaryLeg.trim() ? r.BinaryLeg.trim() : null,
  })).filter((m) => m.RepDID);
}
