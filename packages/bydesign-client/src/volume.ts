// Volume report and its per-leg breakdown.
// Normalizers carried over from AVA (routes/reports.js: normalizeVolumeEntry, buildVolumeLabelMap,
// normalizeLegDetail). Shapes follow the documented VolumeReportViewModel and
// VolumeReportDetailByLegViewModel, verified in the NewULife sandbox.
//
// Volumes are ByDesign's numbers. Show them; never recompute them from orders.

import { BffError } from "@kwikit/bff-core";
import { assertRepDID, type Endpoints } from "./endpoints";
import { asInt, asStr, pick, pickArray, rec } from "./normalize";

export interface VolumeEntry {
  volumeTypeId: number | null;
  description: string;
  planType: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  // One per volume column enabled for the Extranet, e.g. { column: "PV", label: "Total PV", value: 120 }.
  volumes: { column: string; label: string; value: number }[];
}

export interface LegVolume {
  repDid: string | null;
  // "CompanyName" or "LastName, FirstName", as ByDesign formats it.
  name: string;
  legVolume: number;
}

// Column name → caption, e.g. "PV" → "Total PV".
export type VolumeLabels = Map<string, string>;

const VOLUME_TYPE_ID_PATTERN = /^\d{1,9}$/;

export function volumeEndpoints({ get, asNum }: Endpoints) {
  function normalizeVolumeEntry(raw: unknown, labels?: VolumeLabels): VolumeEntry {
    const columns = rec(pick(raw, "Volumes", "VolumeColumns"));
    const volumes: VolumeEntry["volumes"] = [];
    for (const [column, value] of Object.entries(columns ?? {})) {
      const n = asNum(value);
      if (n !== null) volumes.push({ column, label: labels?.get(column) ?? column, value: n });
    }
    return {
      volumeTypeId: asInt(pick(raw, "VolumeTypeID", "VolumeTypeId")),
      description: asStr(pick(raw, "Description", "GenealogyTypeDescription", "PlanType")) ?? "Volume",
      planType: asStr(pick(raw, "PlanType")),
      periodStart: asStr(pick(raw, "OrderStartDate", "StartDate", "PeriodStartDate")),
      periodEnd: asStr(pick(raw, "OrderEndDate", "EndDate", "PeriodEndDate")),
      volumes,
    };
  }

  function normalizeLegDetail(raw: unknown): LegVolume | null {
    const legVolume = asNum(pick(raw, "LegVolume", "Volume", "TotalVolume"));
    if (legVolume === null) return null;
    return {
      repDid: asStr(pick(raw, "RepDID", "RepDid", "RepID")),
      name: asStr(pick(raw, "Name", "RepName", "FullName")) ?? "Leg",
      legVolume,
    };
  }

  // GET api/commissions/volumeReport/{repDID}
  // Returns the full history (one row per volume type per period since launch, ~800 rows for a
  // sandbox rep). Picking the period to show is the caller's job.
  // labels: from buildVolumeLabelMap over GET api/Admin/Volume/VolumeTypeColumn, if you want captions.
  async function getVolumeReport(repDID: string, { labels }: { labels?: VolumeLabels } = {}): Promise<VolumeEntry[]> {
    assertRepDID(repDID);
    const raw = await get(`api/commissions/volumeReport/${repDID}`, { cache: true });
    return pickArray(raw, "Result", "VolumeReports").map((entry) => normalizeVolumeEntry(entry, labels));
  }

  // GET api/commissions/volumeReport/{repDID}/detailByLeg/{volumeTypeID}
  async function getVolumeByLeg(repDID: string, volumeTypeId: number): Promise<LegVolume[]> {
    assertRepDID(repDID);
    assertVolumeTypeId(volumeTypeId);
    const raw = await get(`api/commissions/volumeReport/${repDID}/detailByLeg/${volumeTypeId}`, { cache: true });
    return pickArray(raw, "Result", "Legs", "Details")
      .map(normalizeLegDetail)
      .filter((leg): leg is LegVolume => leg !== null);
  }

  return { getVolumeReport, getVolumeByLeg, normalizeVolumeEntry, normalizeLegDetail };
}

// Column name → caption from api/Admin/Volume/VolumeTypeColumn
// (verified shape: [{ ColumnName, CaptionExtranet, CaptionBackOffice, … }]). First caption wins.
export function buildVolumeLabelMap(raw: unknown): VolumeLabels {
  const labels: VolumeLabels = new Map();
  for (const column of pickArray(raw, "Result", "Columns")) {
    const name = asStr(pick(column, "ColumnName"));
    const caption = asStr(pick(column, "CaptionExtranet", "CaptionBackOffice"));
    if (name && caption && !labels.has(name)) labels.set(name, caption);
  }
  return labels;
}

function assertVolumeTypeId(volumeTypeId: number) {
  if (!VOLUME_TYPE_ID_PATTERN.test(String(volumeTypeId))) {
    throw new BffError("BAD_REQUEST", { detail: "invalid volumeTypeID" });
  }
}
