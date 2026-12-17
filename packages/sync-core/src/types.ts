// What jobs write and read, independent of the database. The Drizzle store
// ("@kwikit/sync-core/drizzle") implements SyncStore over the tables in its schema.
//
// Numbers are ByDesign's, carried through unchanged: a job copies them from the client's normalized
// response into these rows and never derives one from another.

export type SyncMode = "full" | "delta" | "backfill" | "reconcile";
export type RunStatus = "running" | "ok" | "partial" | "failed" | "aborted" | "refused";

export interface JobCounts {
  fetched: number;
  written: number;
  failed: number;
  skipped: number;
  // Reconciliation only: findings recorded.
  drift?: number;
}

export interface JobFailure {
  repDid?: string;
  key?: string;
  // BffError code (or INTERNAL). Never an upstream message: they can carry personal data.
  code: string;
}

export interface RepRow {
  repDid: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  country: string | null;
  sponsorRepDid: string | null;
  uplineRepDid: string | null;
  rankTypeId: number | null;
  statusTypeId: number | null;
  status: string | null;
  repTypeId: number | null;
  joinDate: string | null;
  extra?: Record<string, unknown>;
}

export interface DownlineRow {
  memberRepDid: string;
  parentRepDid: string | null;
  firstName: string | null;
  lastName: string | null;
}

export interface PeriodRow {
  periodKey: string;
  kind: string;
  bydesignId: string | null;
  calendar: string | null;
  description: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  isOfficial: boolean | null;
  isProjected: boolean | null;
  extra?: Record<string, unknown>;
}

export interface VolumeRow {
  repDid: string;
  periodKey: string;
  column: string;
  volumeTypeId: number | null;
  label: string | null;
  // As ByDesign sent it (normalized to a number by the client). Stored as numeric.
  value: number;
}

export interface RankRow {
  repDid: string;
  periodKey: string;
  rankTypeId: number | null;
  rank: string | null;
  // The endpoint's other fields, unchanged.
  values?: Record<string, unknown>;
  extra?: Record<string, unknown>;
}

export interface CommissionRow {
  repDid: string;
  kind: "run" | "type";
  bonusRunKey: string;
  description: string;
  seq: number;
  periodKey: string | null;
  amount: number;
  totalEarned: number | null;
  currency: string | null;
  status: string | null;
  paidDate: string | null;
  extra?: Record<string, unknown>;
}

export interface OrderLinkRow {
  shopDomain: string;
  shopifyOrderId: string;
  referenceId: string;
  bydesignOrderId: string | null;
  repDid: string | null;
  status: "linked" | "not_found";
}

export interface DriftRow {
  check: string;
  repDid: string;
  itemKey: string;
  kind: "missing_local" | "missing_remote" | "mismatch";
  // Values as text, for the report.
  local: string | null;
  remote: string | null;
}

export interface RunRecord {
  id: number;
  job: string;
  mode: SyncMode;
  status: RunStatus;
  counts: JobCounts | null;
  failures: JobFailure[] | null;
  errorCode: string | null;
  startedAt: Date;
  finishedAt: Date | null;
}

export interface SyncStore {
  startRun(job: string, mode: SyncMode, lockToken: string | null): Promise<number>;
  finishRun(id: number, result: { status: RunStatus; counts: JobCounts; failures: JobFailure[]; errorCode?: string | null }): Promise<void>;
  // A run that never started because the lock was taken: logged so overlaps are visible.
  recordRefused(job: string, mode: SyncMode): Promise<number>;

  upsertReps(rows: RepRow[], runId: number): Promise<number>;
  // Replaces the root's snapshot in one transaction (members gone from ByDesign disappear).
  replaceDownline(rootRepDid: string, rows: DownlineRow[], runId: number): Promise<number>;
  upsertPeriods(rows: PeriodRow[], runId: number): Promise<number>;
  upsertVolumes(rows: VolumeRow[], runId: number): Promise<number>;
  upsertRanks(rows: RankRow[], runId: number): Promise<number>;
  // Replaces the rep's commissions in one transaction: ByDesign returns the full history each time.
  replaceCommissions(repDid: string, rows: CommissionRow[], runId: number): Promise<number>;
  upsertOrderLinks(rows: OrderLinkRow[], runId: number): Promise<number>;
  recordDrift(rows: DriftRow[], runId: number): Promise<number>;

  // Reads for reconciliation (no scope: jobs run without a session).
  volumesOf(repDid: string): Promise<VolumeRow[]>;
  commissionsOf(repDid: string): Promise<CommissionRow[]>;
  downlineOf(rootRepDid: string): Promise<DownlineRow[]>;
}
