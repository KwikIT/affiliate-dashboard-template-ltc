// Sync settings from env. The four values that depend on the client (client questions 7–10) are config here,
// never guessed for a brand:
//   SYNC_BYDESIGN_RATE_LIMIT  ByDesign calls per second for our API account (default 2: conservative)
//   SYNC_TIMEZONE + SYNC_NIGHTLY_AT  when the nightly runs, in the tenant's zone. Default 02:30 America/New_York
//                             (Rron, Q10/Q11: ByDesign times are ET and its own nightly runs every 2 hours from
//                             1:30 AM ET; 02:30 is an hour clear of its 1:30 and 3:30 runs and picks up the first).
//                             vercel.json calls the cron hourly at :30; only the call in that hour runs the nightly.
//                             SYNC_NIGHTLY_AT=always: every scheduled call runs it (no gate).
//                             Whether a period is committed is never derived from a clock: ByDesign says so.
//   SYNC_ROOT_REP_DID         the rep at the top of the tree (no default: unset = sync not configured)
//   SYNC_ALERT_WEBHOOK_URL    where alerts go (default unset: alerts are only logged)

type Env = Record<string, string | undefined>;

const DEFAULT_RATE_LIMIT = 2;
export const DEFAULT_NIGHTLY_AT = "02:30";
export const DEFAULT_TIMEZONE = "America/New_York";
const DEFAULT_SAMPLE = 25;

export interface SyncConfig {
  rootRepDid: string;
  rateLimit: { limit: number; windowMs: number };
  // Null: no time gate.
  nightly: { timezone: string; hour: number; minute: number } | null;
  // Run the delta jobs on scheduled calls outside the nightly hour.
  delta: boolean;
  alertWebhookUrl: string | null;
  reconcileSample: number;
}

export class SyncConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SyncConfigError";
  }
}

// Null when SYNC_ROOT_REP_DID is unset (sync off). Throws SyncConfigError on a value that is set but invalid,
// so a typo fails loudly instead of syncing at the wrong time or rate.
export function syncConfig(env: Env = process.env): SyncConfig | null {
  const rootRepDid = env.SYNC_ROOT_REP_DID?.trim();
  if (!rootRepDid) return null;
  if (!/^[A-Za-z0-9-]{1,32}$/.test(rootRepDid)) throw new SyncConfigError("SYNC_ROOT_REP_DID is not a RepDID");

  return {
    rootRepDid,
    rateLimit: { limit: positiveInt(env.SYNC_BYDESIGN_RATE_LIMIT, DEFAULT_RATE_LIMIT, "SYNC_BYDESIGN_RATE_LIMIT"), windowMs: 1_000 },
    nightly: nightlyWindow(env.SYNC_NIGHTLY_AT, env.SYNC_TIMEZONE),
    delta: env.SYNC_DELTA === "1",
    alertWebhookUrl: webhookUrl(env.SYNC_ALERT_WEBHOOK_URL),
    reconcileSample: positiveInt(env.SYNC_RECONCILE_SAMPLE, DEFAULT_SAMPLE, "SYNC_RECONCILE_SAMPLE"),
  };
}

// Whether a scheduled call at `now` should run the nightly: always without a gate, else only in the hour
// that starts at SYNC_NIGHTLY_AT in SYNC_TIMEZONE (an hourly cron hits it once a day).
export function nightlyDue(now: Date, nightly: SyncConfig["nightly"]): boolean {
  if (!nightly) return true;
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: nightly.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value);
  const minute = Number(parts.find((p) => p.type === "minute")?.value);
  const sinceStart = (hour * 60 + minute - (nightly.hour * 60 + nightly.minute) + 1_440) % 1_440;
  return sinceStart < 60;
}

function nightlyWindow(at: string | undefined, timezone: string | undefined): SyncConfig["nightly"] {
  const value = at?.trim() || DEFAULT_NIGHTLY_AT;
  if (value.toLowerCase() === "always") return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) throw new SyncConfigError("SYNC_NIGHTLY_AT must be HH:MM");
  const zone = timezone?.trim() || DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
  } catch {
    throw new SyncConfigError("SYNC_TIMEZONE is not an IANA time zone");
  }
  return { timezone: zone, hour: Number(match[1]), minute: Number(match[2]) };
}

function positiveInt(raw: string | undefined, fallback: number, name: string): number {
  const value = raw?.trim();
  if (!value) return fallback;
  if (!/^\d+$/.test(value) || Number(value) < 1) throw new SyncConfigError(`${name} must be a whole number ≥ 1`);
  return Number(value);
}

function webhookUrl(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new SyncConfigError("SYNC_ALERT_WEBHOOK_URL is not a URL");
  }
  if (url.protocol !== "https:") throw new SyncConfigError("SYNC_ALERT_WEBHOOK_URL must be https");
  return value;
}
