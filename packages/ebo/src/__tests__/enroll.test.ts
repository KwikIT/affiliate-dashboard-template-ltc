import { describe, expect, it } from "vitest";
import { scopeConfig, scopeFromSession } from "@kwikit/rep-scope";
import { enrollOnBehalf, type EnrollDeps } from "../enroll";
import { formatterRegistry } from "../formatters";
import * as ebo from "../index";
import { cnFormatter } from "../markets/cn";
import { CN_CUSTOMER, US_CUSTOMER, captureLogs, failingGenealogy, scopeOf, testGenealogy } from "./helpers";

const config = { enrollBaseUrl: "https://shop.example.com/pages/enroll" };
const formatters = formatterRegistry([cnFormatter]);

function deps(overrides: Partial<EnrollDeps> = {}): EnrollDeps {
  return { scope: scopeOf("REP"), config, formatters, actingWalletUuid: "REP-WALLET", ...overrides };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe("enrollOnBehalf", () => {
  it("builds the link for a sponsor in the downline", async () => {
    const result = await enrollOnBehalf(deps(), { sponsorRepDid: "S3", customer: CN_CUSTOMER });
    expect(result).toMatchObject({ status: "ok", sponsorRepDid: "S3" });
    if (result.status !== "ok") throw new Error("expected ok");
    const params = Object.fromEntries(new URL(result.url).searchParams);
    expect(params).toMatchObject({ obo_rep_id: "REP", obo_wallet_id: "REP-WALLET", obo_selected_rep_id: "S3", sponsor_id: "S3", obo_type: "ebo", link_type: "2" });
  });

  it("refuses and logs a sponsor outside the acting rep's downline", async () => {
    const { result, lines } = await captureLogs(() => enrollOnBehalf(deps(), { sponsorRepDid: "X1", customer: US_CUSTOMER }));
    expect(result).toEqual({ status: "not_in_downline" });
    expect(lines).toContainEqual(expect.objectContaining({ level: "warn", event: "ebo.refused", reason: "not_in_downline", repDid: "REP", sponsorRepDid: "X1" }));
  });

  it.each([[undefined], [123], [""]])("refuses a missing or non-string sponsor (%s)", async (sponsorRepDid) => {
    expect(await enrollOnBehalf(deps(), { sponsorRepDid, customer: US_CUSTOMER })).toEqual({ status: "no_sponsor" });
  });

  it("reports form errors before touching the downline", async () => {
    const { genealogy, calls } = testGenealogy();
    const result = await enrollOnBehalf(deps({ scope: scopeOf("REP", {}, genealogy) }), {
      sponsorRepDid: "S1",
      customer: { firstName: " ", lastName: "Li", email: "nope", address: { address1: "x", country: "China" } },
    });
    expect(result).toEqual({
      status: "invalid",
      errors: { firstName: "required", email: "invalid", "address.city": "required", "address.country": "invalid" },
    });
    expect(calls).toEqual([]);
  });

  it("applies the market's rules (CN province and phone)", async () => {
    const customer = { ...CN_CUSTOMER, phone: "12345", address: { ...CN_CUSTOMER.address, province: "Narnia" } };
    expect(await enrollOnBehalf(deps(), { sponsorRepDid: "S1", customer })).toEqual({
      status: "invalid",
      errors: { "address.province": "invalid", phone: "invalid" },
    });
  });

  it("answers not_configured without an enrollment URL", async () => {
    expect(await enrollOnBehalf(deps({ config: null }), { sponsorRepDid: "S1", customer: US_CUSTOMER })).toEqual({ status: "not_configured" });
  });

  it("refuses an email that already has a store account (brand hook)", async () => {
    const seen: string[] = [];
    const emailHasAccount = async (email: string, market: string) => (seen.push(`${email} ${market}`), true);
    expect(await enrollOnBehalf(deps({ emailHasAccount }), { sponsorRepDid: "S1", customer: US_CUSTOMER })).toEqual({ status: "email_has_account" });
    expect(seen).toEqual(["ann+test@example.com US"]);
  });

  it("sends each market to its own target: the enrollment app, or the market's store", async () => {
    const perMarket = { enrollBaseUrl: "https://enroll.example.com/", linkStyle: "enroll-app" as const, enrollUrlsByMarket: { CN: "https://shop-cn.example.com/pages/enroll" } };
    const app = await enrollOnBehalf(deps({ config: perMarket }), { sponsorRepDid: "S1", customer: US_CUSTOMER });
    expect(app).toMatchObject({ status: "ok", url: "https://enroll.example.com/?market=US&repId=S1" });
    const store = await enrollOnBehalf(deps({ config: perMarket }), { sponsorRepDid: "S1", customer: CN_CUSTOMER });
    if (store.status !== "ok") throw new Error("expected ok");
    expect(new URL(store.url).host).toBe("shop-cn.example.com");
    expect(new URL(store.url).searchParams.get("sponsor_id")).toBe("S1");
  });

  it("fills {market} in the base URL from the customer's country", async () => {
    const perMarket = { enrollBaseUrl: "https://shop-{market}.example.com/" };
    const result = await enrollOnBehalf(deps({ config: perMarket }), { sponsorRepDid: "S1", customer: US_CUSTOMER });
    expect(result).toMatchObject({ status: "ok", url: expect.stringContaining("https://shop-us.example.com/") });
  });

  it("throws when the downline or the account lookup is down (the route answers 502)", async () => {
    await expect(enrollOnBehalf(deps({ scope: scopeOf("REP", {}, failingGenealogy()) }), { sponsorRepDid: "S1", customer: US_CUSTOMER })).rejects.toThrow();
    const emailHasAccount = async () => {
      throw new Error("Shopify down");
    };
    await expect(enrollOnBehalf(deps({ emailHasAccount }), { sponsorRepDid: "S1", customer: US_CUSTOMER })).rejects.toThrow("Shopify down");
  });

  it("never logs the customer's details or the URL", async () => {
    const { lines } = await captureLogs(() => enrollOnBehalf(deps(), { sponsorRepDid: "S1", customer: US_CUSTOMER }));
    const text = JSON.stringify(lines);
    expect(lines).toContainEqual(expect.objectContaining({ event: "ebo.link_built", repDid: "REP", sponsorRepDid: "S1", country: "US" }));
    for (const pii of ["Ann", "O'Neil", "example.com", "555", "Main St", "shop.example.com"]) expect(text).not.toContain(pii);
  });
});

describe("session-as-self", () => {
  it("leaves the acting rep's session unchanged throughout, and never acts as the sponsor", async () => {
    const session = deepFreeze({ repDid: "REP", sid: "session-1", exp: 1_900_000_000, claims: { name: "Acting Rep" } });
    const before = structuredClone(session);
    const scope = scopeFromSession(session, { genealogy: testGenealogy().genealogy, config: scopeConfig({}) });

    const ok = await enrollOnBehalf(deps({ scope }), { sponsorRepDid: "S2", customer: CN_CUSTOMER });
    const refused = await enrollOnBehalf(deps({ scope }), { sponsorRepDid: "X1", customer: CN_CUSTOMER });

    // A frozen session would throw on any write; it also still equals what it was.
    expect(session).toEqual(before);
    // The scope still acts as the signed-in rep, after an allowed and a refused attempt.
    expect(scope.self).toBe("REP");
    expect(refused).toEqual({ status: "not_in_downline" });
    if (ok.status !== "ok") throw new Error("expected ok");
    // The acting rep is the session's rep; the sponsor only travels as sponsor_id / obo_selected_rep_id.
    const params = new URL(ok.url).searchParams;
    expect(params.get("obo_rep_id")).toBe("REP");
    expect(params.get("sponsor_id")).toBe("S2");
  });

  it("exports nothing that signs in, signs out or switches the acting rep", () => {
    expect(Object.keys(ebo).filter((name) => /session|cookie|login|logout|impersonat|signIn|switch/i.test(name))).toEqual([]);
  });
});
