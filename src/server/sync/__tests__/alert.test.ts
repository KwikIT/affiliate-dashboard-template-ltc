import { describe, expect, it, vi } from "vitest";
vi.mock("@/server/db", () => ({ db: () => { throw new Error("no db in this test"); } }));
import { sendAlert } from "../index";

const alert = { job: "volumes", runId: 7, mode: "full" as const, status: "partial" as const, counts: { fetched: 10, written: 9, failed: 1, skipped: 0 }, failures: [{ repDid: "2001", code: "UPSTREAM_ERROR" }], errorCode: null };

describe("sync alerts", () => {
  it("only logs without a webhook", async () => {
    const fetchImpl = vi.fn();
    await sendAlert(null, alert, fetchImpl);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("posts { text } with counts and codes only (no RepDIDs)", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));
    await sendAlert("https://hooks.example.com/x", alert, fetchImpl as unknown as typeof fetch);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const { text } = JSON.parse(String(init.body));
    expect(text).toBe("Sync volumes (full) partial: run 7, 9 written, 1 failed");
    expect(text).not.toContain("2001");
  });

  it("throws on a failed webhook (the runner logs it and carries on)", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 500 }));
    await expect(sendAlert("https://hooks.example.com/x", alert, fetchImpl as unknown as typeof fetch)).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });
});
