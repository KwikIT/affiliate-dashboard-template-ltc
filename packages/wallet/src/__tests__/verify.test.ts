import { afterEach, describe, expect, it, vi } from "vitest";
import { verifiedLinkage } from "../verify";
import type { WalletLinkage } from "../types";

const inner: WalletLinkage = {
  name: "gateway",
  repDidForWallet: async (uuid) => ({ "uuid-a": "100", "uuid-b": "200", "uuid-c": "300", "uuid-d": "400", "uuid-e": "999" })[uuid] ?? null,
  walletForRep: async (rep) => ({ "100": "uuid-a", "200": "uuid-x" })[rep] ?? null,
};

const records: Record<string, { walletUuid?: string | null; email?: string | null }> = {
  "100": { walletUuid: "UUID-A", email: "a@example.com" },
  "200": { walletUuid: "uuid-other" },
  "300": { walletUuid: null, email: "c@example.com" },
  "400": { walletUuid: "", email: "d@example.com" },
};
const walletEmails: Record<string, string> = { "uuid-c": "C@Example.com", "uuid-d": "someone@example.com" };

const check = { repRecord: async (rep: string) => records[rep] ?? null, walletEmail: async (uuid: string) => walletEmails[uuid] ?? null };

describe("verifiedLinkage", () => {
  afterEach(() => vi.restoreAllMocks());

  it("keeps a link the rep's wallet uuid confirms (ignoring case)", async () => {
    const linkage = verifiedLinkage(inner, check);
    expect(await linkage.repDidForWallet!("uuid-a")).toBe("100");
    expect(await linkage.walletForRep!("100")).toBe("uuid-a");
  });

  it("drops a link the rep's wallet uuid contradicts, and logs the mismatch", async () => {
    vi.stubEnv("LOG_LEVEL", "warn");
    const write = vi.spyOn(console, "log").mockImplementation(() => {});
    const linkage = verifiedLinkage(inner, check);
    expect(await linkage.repDidForWallet!("uuid-b")).toBeNull();
    expect(await linkage.walletForRep!("200")).toBeNull();
    vi.unstubAllEnvs();
    expect(JSON.parse(String(write.mock.calls[0][0]))).toMatchObject({ event: "wallet.link_mismatch", repDid: "200", walletUuid: "uuid-b" });
  });

  it("falls back to the email when the record has no wallet uuid", async () => {
    const linkage = verifiedLinkage(inner, check);
    expect(await linkage.repDidForWallet!("uuid-c")).toBe("300");
    expect(await linkage.repDidForWallet!("uuid-d")).toBeNull();
  });

  it("drops a link to a rep the record doesn't know", async () => {
    expect(await verifiedLinkage(inner, check).repDidForWallet!("uuid-e")).toBeNull();
  });

  it("keeps an unconfirmable link unless verification is required", async () => {
    const noEmail = { repRecord: async () => ({ walletUuid: null, email: null }) };
    expect(await verifiedLinkage(inner, noEmail).repDidForWallet!("uuid-a")).toBe("100");
    expect(await verifiedLinkage(inner, { ...noEmail, requireVerified: true }).repDidForWallet!("uuid-a")).toBeNull();
  });

  it("keeps only the directions the inner linkage has", () => {
    const oneWay = verifiedLinkage({ name: "x", walletForRep: async () => null }, check);
    expect(oneWay.repDidForWallet).toBeUndefined();
    expect(oneWay.walletForRep).toBeDefined();
  });
});
