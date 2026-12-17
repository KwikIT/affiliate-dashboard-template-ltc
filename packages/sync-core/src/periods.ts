// Period keys: ByDesign's own identifiers, never dates we derive. Tenants run weekly or monthly calendars
// (or both), so a key built from our own date math would be wrong for someone.

// A bonus run (commission period): ByDesign's BonusRunID. Negative ids are ByDesign's "not calculated yet"
// runs (e.g. -2 for the current week); they're kept as they are.
export function bonusRunPeriodKey(bonusRunId: number | string): string {
  return `run:${bonusRunId}`;
}

// A volume report row has no period id: ByDesign identifies it by volume type and the dates it sends.
// The dates go into the key as text, exactly as sent.
export function volumePeriodKey(entry: { volumeTypeId: number | null; periodStart: string | null; periodEnd: string | null }): string {
  return `vol:${entry.volumeTypeId ?? "-"}:${entry.periodStart ?? "-"}:${entry.periodEnd ?? "-"}`;
}
