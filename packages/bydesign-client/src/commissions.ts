// Commissions: the commissions summary, bonus runs, and earnings per bonus run.
// Normalizers carried over from AVA (routes/reports.js: normalizeBonusRun, normalizeBonusType,
// normalizePaymentStatement). None of these endpoints publish a sample response, so field names
// are read tolerantly. The names seen in the NewULife sandbox (discovery, 29 Oct 2026) come first.

import { assertRepDID, type Endpoints } from "./endpoints";
import { asInt, asStr, deepPick, pick, pickArray } from "./normalize";

const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

export interface BonusRun {
  // Negative for a run that hasn't been calculated yet (e.g. -2 for the current week).
  bonusRunId: number | null;
  description: string;
  // YYYY-MM-DD. Read from date fields, else parsed from a "07/25/2026 - 07/31/2026" or
  // "Jul 25 2026 - Jul 31 2026" label.
  periodStart: string | null;
  periodEnd: string | null;
  paidDate: string | null;
  checkNumber: string | null;
  status: string | null;
  // 0 when ByDesign sends no amount.
  amount: number;
  totalEarned: number | null;
  currencyCode: string | null;
  // Bonus-run listing only (GetBonusRuns): whether the run is final or a projection.
  isOfficial: boolean | null;
  isProjected: boolean | null;
}

export interface BonusType {
  // null for lifetime aggregates not tied to one run.
  bonusRunId: number | null;
  description: string;
  amount: number;
  totalEarned: number | null;
  currencyCode: string | null;
}

export interface Commissions {
  bonusRuns: BonusRun[];
  bonusTypes: BonusType[];
}

// Payment details of one bonus run. Fields are null when ByDesign doesn't send them.
export interface PaymentStatement {
  paidDate: string | null;
  checkNumber: string | null;
  status: string | null;
  currencyCode: string | null;
}

export interface EarningsQuery {
  bonusRunId?: number;
  localeId?: number;
  // "Monthly", "Weekly" or another period calendar of the tenant's comp plan.
  periodCalendar?: string;
  // "Current" or "Previous" (Previous is limited to 50 bonus runs). Ignored when bonusRunId is set.
  period?: "Current" | "Previous";
}

export function commissionsEndpoints({ get, asNum }: Endpoints) {
  function normalizeBonusRun(raw: unknown): BonusRun {
    const description = asStr(pick(raw, "Description", "BonusDescription", "BonusRunDescription", "BonusRunName", "PeriodDescription"));
    const range = parsePeriodRange(asStr(pick(raw, "Period"))) ?? parsePeriodRange(description);
    return {
      bonusRunId: asInt(pick(raw, "BonusRunID", "BonusRunId", "RunID")),
      description: description ?? "Bonus run",
      periodStart: asStr(pick(raw, "PeriodStartDate", "StartDate", "BeginDate", "PeriodStart")) ?? range?.start ?? null,
      periodEnd: asStr(pick(raw, "PeriodEndDate", "EndDate", "PeriodEnd")) ?? range?.end ?? null,
      paidDate: asStr(pick(raw, "DatePaid", "PaidDate", "PayDate", "CheckDate")),
      checkNumber: asStr(pick(raw, "CheckNumber", "CheckNo", "Check")),
      status: asStr(pick(raw, "Status", "BonusRunStatus", "StatusDescription")),
      amount: asNum(pick(raw, "Amount", "TotalEarningsCash", "CommissionsPaid", "CommissionAmount", "Total", "TotalAmount", "EarningsAmount", "Earnings")) ?? 0,
      totalEarned: asNum(pick(raw, "TotalEarned")),
      currencyCode: asStr(pick(raw, "CurrencyTypeAbbreviation", "CurrencyCode", "Currency")),
      isOfficial: asOptionalBool(pick(raw, "IsOfficial")),
      isProjected: asOptionalBool(pick(raw, "IsProjected")),
    };
  }

  function normalizeBonusType(raw: unknown): BonusType {
    return {
      bonusRunId: asInt(pick(raw, "BonusRunID", "BonusRunId", "RunID")),
      description: asStr(pick(raw, "BonusTypeDescription", "BonusDescription", "Description", "BonusType")) ?? "Bonus",
      amount: asNum(pick(raw, "Amount", "BonusAmount", "CommissionAmount", "Total")) ?? 0,
      totalEarned: asNum(pick(raw, "TotalEarned")),
      currencyCode: asStr(pick(raw, "CurrencyTypeAbbreviation", "CurrencyCode", "Currency")),
    };
  }

  // The statement fields sit at different depths depending on the tenant, so search the whole payload.
  function normalizePaymentStatement(raw: unknown): PaymentStatement {
    return {
      paidDate: asStr(deepPick(raw, "DatePaid", "PaidDate", "PayDate", "CheckDate", "PaymentDate")),
      checkNumber: asStr(deepPick(raw, "CheckNumber", "CheckNo", "CheckNumberDisplay")),
      status: asStr(deepPick(raw, "PaymentStatus", "CheckStatus", "StatusDescription")),
      currencyCode: asStr(deepPick(raw, "CurrencyTypeAbbreviation", "CurrencyCode", "CurrencyAbbreviation")),
    };
  }

  // GET api/Extranet/Commissions/Commissions?repDID&localeID
  // All bonus runs and bonus types since the rep joined (no date filter on this endpoint).
  async function getCommissions(repDID: string, { localeId }: { localeId?: number } = {}): Promise<Commissions> {
    assertRepDID(repDID);
    const raw = await get("api/Extranet/Commissions/Commissions", { params: { repDID, localeID: localeId }, cache: true });
    return {
      bonusRuns: pickArray(raw, "BonusRunCollection", "BonusRuns").map(normalizeBonusRun),
      bonusTypes: pickArray(raw, "BonusTypeCollection", "BonusTypes").map(normalizeBonusType),
    };
  }

  // GET api/Commissions/GetBonusRuns?startDate&endDate&periodCalendar
  // Not rep-specific. Dates are required (YYYY-MM-DD).
  async function getBonusRuns(startDate: string, endDate: string, { periodCalendar }: { periodCalendar?: string } = {}): Promise<BonusRun[]> {
    const raw = await get("api/Commissions/GetBonusRuns", { params: { startDate, endDate, periodCalendar }, cache: true });
    return pickArray(raw, "Result", "BonusRuns", "BonusRunCollection").map(normalizeBonusRun);
  }

  // GET api/Commissions/GetEarningsByCommissionPeriod?repDID&bonusRunID&localeID&periodCalendar&period
  async function getEarningsByCommissionPeriod(repDID: string, query: EarningsQuery = {}): Promise<PaymentStatement> {
    assertRepDID(repDID);
    const raw = await get("api/Commissions/GetEarningsByCommissionPeriod", {
      params: {
        repDID,
        bonusRunID: query.bonusRunId,
        localeID: query.localeId,
        periodCalendar: query.periodCalendar,
        period: query.period,
      },
      cache: true,
    });
    return normalizePaymentStatement(raw);
  }

  return {
    getCommissions, getBonusRuns, getEarningsByCommissionPeriod,
    normalizeBonusRun, normalizeBonusType, normalizePaymentStatement,
  };
}

// "07/25/2026 - 07/31/2026" or "Jul 25 2026 - Jul 31 2026" → { start: "2026-07-25", end: "2026-07-31" }.
function parsePeriodRange(label: string | null): { start: string; end: string } | null {
  const [from, to, ...rest] = label?.split(/\s+-\s+/) ?? [];
  if (!from || !to || rest.length) return null;
  const start = parseLabelDate(from);
  const end = parseLabelDate(to);
  return start && end ? { start, end } : null;
}

function parseLabelDate(text: string): string | null {
  const numeric = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (numeric) return `${numeric[3]}-${numeric[1].padStart(2, "0")}-${numeric[2].padStart(2, "0")}`;
  const named = /^([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})$/.exec(text.trim());
  const month = named && MONTHS[named[1].toLowerCase()];
  return named && month ? `${named[3]}-${month}-${named[2].padStart(2, "0")}` : null;
}

function asOptionalBool(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "string" && /^(true|false)$/i.test(value)) return value.toLowerCase() === "true";
  return null;
}
