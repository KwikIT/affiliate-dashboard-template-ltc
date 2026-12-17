import { describe, expect, it } from "vitest";
import { nightlyDue, syncConfig, SyncConfigError } from "../config";

describe("syncConfig", () => {
  it("is off without SYNC_ROOT_REP_DID (no default root)", () => {
    expect(syncConfig({})).toBeNull();
    expect(syncConfig({ SYNC_ROOT_REP_DID: "  " })).toBeNull();
  });

  it("SYNC_NIGHTLY_AT=always runs the nightly on every scheduled call", () => {
    expect(syncConfig({ SYNC_ROOT_REP_DID: "1000", SYNC_NIGHTLY_AT: "always" })?.nightly).toBeNull();
  });

  it("the default window runs once a day at 02:30 ET, winter and summer", () => {
    const nightly = syncConfig({ SYNC_ROOT_REP_DID: "1000" })!.nightly;
    expect(nightlyDue(new Date("2026-12-03T07:30:00Z"), nightly)).toBe(true); // EST
    expect(nightlyDue(new Date("2026-12-03T06:30:00Z"), nightly)).toBe(false); // 01:30 EST: ByDesign's own run
    expect(nightlyDue(new Date("2026-07-03T06:30:00Z"), nightly)).toBe(true); // EDT
    expect(nightlyDue(new Date("2026-07-03T07:30:00Z"), nightly)).toBe(false); // 03:30 EDT: ByDesign's own run
  });

  it("uses safe defaults for everything else", () => {
    expect(syncConfig({ SYNC_ROOT_REP_DID: "1000" })).toEqual({
      rootRepDid: "1000",
      rateLimit: { limit: 2, windowMs: 1_000 },
      // Off-peak in ET, between ByDesign's own 1:30 and 3:30 AM runs (Rron, Q10/Q11).
      nightly: { timezone: "America/New_York", hour: 2, minute: 30 },
      delta: false,
      alertWebhookUrl: null,
      reconcileSample: 25,
    });
  });

  it("reads the client's answers", () => {
    const config = syncConfig({
      SYNC_ROOT_REP_DID: "1000", SYNC_BYDESIGN_RATE_LIMIT: "8", SYNC_NIGHTLY_AT: "01:30", SYNC_TIMEZONE: "America/Denver",
      SYNC_DELTA: "1", SYNC_ALERT_WEBHOOK_URL: "https://hooks.example.com/x", SYNC_RECONCILE_SAMPLE: "50",
    });
    expect(config).toMatchObject({
      rateLimit: { limit: 8 }, nightly: { timezone: "America/Denver", hour: 1, minute: 30 }, delta: true,
      alertWebhookUrl: "https://hooks.example.com/x", reconcileSample: 50,
    });
  });

  it.each([
    [{ SYNC_ROOT_REP_DID: "not a rep!" }],
    [{ SYNC_ROOT_REP_DID: "1000", SYNC_BYDESIGN_RATE_LIMIT: "0" }],
    [{ SYNC_ROOT_REP_DID: "1000", SYNC_BYDESIGN_RATE_LIMIT: "fast" }],
    [{ SYNC_ROOT_REP_DID: "1000", SYNC_NIGHTLY_AT: "25:00" }],
    [{ SYNC_ROOT_REP_DID: "1000", SYNC_NIGHTLY_AT: "02:00", SYNC_TIMEZONE: "Mars/Olympus" }],
    [{ SYNC_ROOT_REP_DID: "1000", SYNC_ALERT_WEBHOOK_URL: "http://plain.example.com" }],
  ])("fails loudly on an invalid value: %o", (env) => {
    expect(() => syncConfig(env)).toThrow(SyncConfigError);
  });
});

describe("nightlyDue", () => {
  it("always runs without a time gate", () => {
    expect(nightlyDue(new Date("2026-12-03T15:00:00Z"), null)).toBe(true);
  });

  it("runs in the hour after SYNC_NIGHTLY_AT in the tenant's zone", () => {
    const nightly = { timezone: "America/Denver", hour: 1, minute: 30 }; // 08:30 UTC in winter
    expect(nightlyDue(new Date("2026-12-03T08:29:00Z"), nightly)).toBe(false);
    expect(nightlyDue(new Date("2026-12-03T08:30:00Z"), nightly)).toBe(true);
    expect(nightlyDue(new Date("2026-12-03T09:29:00Z"), nightly)).toBe(true);
    expect(nightlyDue(new Date("2026-12-03T09:30:00Z"), nightly)).toBe(false);
  });

  it("follows daylight saving time", () => {
    const nightly = { timezone: "America/Denver", hour: 1, minute: 0 };
    expect(nightlyDue(new Date("2026-07-03T07:00:00Z"), nightly)).toBe(true); // MDT
    expect(nightlyDue(new Date("2026-12-03T08:00:00Z"), nightly)).toBe(true); // MST
  });

  it("wraps around midnight", () => {
    const nightly = { timezone: "UTC", hour: 23, minute: 45 };
    expect(nightlyDue(new Date("2026-12-04T00:15:00Z"), nightly)).toBe(true);
    expect(nightlyDue(new Date("2026-12-04T00:46:00Z"), nightly)).toBe(false);
  });
});
