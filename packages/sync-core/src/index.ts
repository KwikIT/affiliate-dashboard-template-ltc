// Sync layer for affiliate dashboards: the local copy of ByDesign data that serves the screens which would
// hammer ByDesign if they were live, plus the nightly job that keeps the copy honest.
// Storage, schema and rep-scoped reads: "@kwikit/sync-core/drizzle".

export { authorizeCron } from "./cron";
export { bonusRunPeriodKey, volumePeriodKey } from "./periods";
export {
  commissionRows,
  commissionsJob,
  eachRep,
  genealogyJob,
  orderLinksJob,
  ranksJob,
  repsJob,
  resolveReps,
  toRepRow,
  volumeRows,
  volumesJob,
  type CommissionsJobOptions,
  type GenealogyJobOptions,
  type OrderLinksJobOptions,
  type PendingOrder,
  type RankFetchResult,
  type RanksJobOptions,
  type RepList,
  type RepStepResult,
  type RepsJobOptions,
  type VolumesJobOptions,
} from "./jobs";
export { commissionsCheck, diff, downlineCheck, pickSample, reconcileJob, volumesCheck, type ReconcileCheck, type ReconcileJobOptions } from "./reconcile";
export { createSyncRunner, emptyCounts, type JobContext, type JobResult, type RunReport, type RunnerOptions, type SyncAlert, type SyncJob, type SyncRunner } from "./runner";
export type {
  CommissionRow,
  DownlineRow,
  DriftRow,
  JobCounts,
  JobFailure,
  OrderLinkRow,
  PeriodRow,
  RankRow,
  RepRow,
  RunRecord,
  RunStatus,
  SyncMode,
  SyncStore,
  VolumeRow,
} from "./types";
