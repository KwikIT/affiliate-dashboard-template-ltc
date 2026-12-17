import { afterEach, describe, expect, it, vi } from "vitest";
import { BffError } from "@kwikit/bff-core";
import { createWalletService, netFiGateway, netFiLinkage, unavailableBalanceSource, walletBalance, type WalletGateway } from "..";

const LINK = "https://portal.example.com/#/ssologin/secret-token&refreshToken=secret-refresh";
const me = { repDid: " 1939099 ", email: " Rep@Example.com " };

afterEach(() => vi.restoreAllMocks());

function logs() {
  const spy = vi.spyOn(console, "log").mockImplementation(() => {});
  return () => spy.mock.calls.map((c) => String(c[0])).join("\n");
}

const gateway = (ssoUrl: WalletGateway["ssoUrl"]): WalletGateway => ({ name: "fake", ssoUrl });

describe("createWalletService.sso", () => {
  it("passes the trimmed session identity and redirects; the log has only the redacted link", async () => {
    process.env.LOG_LEVEL = "info";
    const read = logs();
    const ssoUrl = vi.fn(async () => LINK);
    const out = await createWalletService({ gateway: gateway(ssoUrl) }).sso(me);
    expect(ssoUrl).toHaveBeenCalledWith({ repDid: "1939099", email: "Rep@Example.com" });
    expect(out).toEqual({ outcome: "redirect", url: LINK });
    const text = read();
    expect(text).toContain('"outcome":"redirect"');
    expect(text).toContain("https://portal.example.com/#/ssologin/…");
    expect(text).not.toContain("secret-token");
    expect(text).not.toContain("secret-refresh");
    expect(text.toLowerCase()).not.toContain("rep@example.com");
    process.env.LOG_LEVEL = "error";
  });

  it("answers not_configured, no_wallet, and error with the code, never throwing or logging the cause", async () => {
    const read = logs();
    expect(await createWalletService({ gateway: null }).sso(me)).toEqual({ outcome: "not_configured" });
    expect(await createWalletService({ gateway: gateway(async () => null) }).sso(me)).toEqual({ outcome: "no_wallet" });
    const failing = gateway(async () => { throw new BffError("UPSTREAM_DENIED", { detail: LINK }); });
    expect(await createWalletService({ gateway: failing }).sso(me)).toEqual({ outcome: "error", code: "UPSTREAM_DENIED" });
    const crashing = gateway(async () => { throw new Error(LINK); });
    expect(await createWalletService({ gateway: crashing }).sso(me)).toEqual({ outcome: "error", code: "INTERNAL" });
    expect(read()).not.toContain("secret-token");
  });

  it("refuses a missing RepDID", async () => {
    await expect(createWalletService({ gateway: gateway(async () => LINK) }).sso({ repDid: "  " })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("balance", () => {
  it("defaults to not available, and status says so", async () => {
    const service = createWalletService({ gateway: null });
    expect(await service.balance(me)).toEqual({ available: false, reason: "not_configured" });
    expect(service.status()).toEqual({ sso: false, balance: false, walletForRep: false, repDidForWallet: false });
    expect(unavailableBalanceSource.live).toBe(false);
  });

  it("uses a live source with the session identity and passes its failures through", async () => {
    const getBalance = vi.fn(async () => walletBalance({ currency: "usd", amount: "12.50" }));
    const service = createWalletService({ gateway: null, balance: { name: "x", live: true, getBalance } });
    expect(await service.balance(me)).toEqual({ available: true, currency: "USD", amount: "12.50", asOf: null, credits: [] });
    expect(getBalance).toHaveBeenCalledWith({ repDid: "1939099", email: "Rep@Example.com" });
    expect(service.status().balance).toBe(true);
    const down = createWalletService({ gateway: null, balance: { name: "x", live: true, getBalance: async () => { throw new BffError("UPSTREAM_UNAVAILABLE"); } } });
    await expect(down.balance(me)).rejects.toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });
  });

  it("walletBalance refuses floats and formatted amounts", () => {
    expect(walletBalance({ currency: "EUR", amount: 120, credits: [{ kind: "product_credit", label: "Product credit", amount: "5.00" }] }).credits[0].amount).toBe("5.00");
    expect(() => walletBalance({ currency: "USD", amount: 12.5 })).toThrow(/decimal/);
    expect(() => walletBalance({ currency: "USD", amount: "$1,200" })).toThrow(/decimal/);
    expect(() => walletBalance({ currency: "dollars", amount: "1" })).toThrow(/ISO 4217/);
  });
});

describe("linkage", () => {
  it("is null when a direction isn't wired, and calls it when it is", async () => {
    const none = createWalletService({ gateway: null });
    expect(await none.repDidForWallet("u-1")).toBeNull();
    expect(await none.walletForRep("1")).toBeNull();
    const service = createWalletService({ gateway: null, linkage: { name: "x", repDidForWallet: async (u) => (u === "u-1" ? "1939099" : null) } });
    expect(await service.repDidForWallet(" u-1 ")).toBe("1939099");
    expect(await service.walletForRep("1939099")).toBeNull();
    expect(service.status()).toMatchObject({ repDidForWallet: true, walletForRep: false });
  });
});

describe("NetFi adapters", () => {
  it("delegate to @kwikit/netfi-wallet without re-implementing it", async () => {
    const walletSsoUrl = vi.fn(async () => LINK);
    const walletUuidForRep = vi.fn(async () => "uuid-1");
    expect(await netFiGateway({ walletSsoUrl }).ssoUrl({ repDid: "1", email: "a@b.c" })).toBe(LINK);
    expect(walletSsoUrl).toHaveBeenCalledWith({ repDid: "1", email: "a@b.c" });
    const linkage = netFiLinkage({ walletUuidForRep });
    expect(await linkage.walletForRep!("1")).toBe("uuid-1");
    expect(linkage.repDidForWallet).toBeUndefined();
  });
});
