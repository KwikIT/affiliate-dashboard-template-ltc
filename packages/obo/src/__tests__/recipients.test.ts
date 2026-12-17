import { describe, expect, it, vi } from "vitest";
import { recipientOptions, type RecipientDeps, type RecipientProfile } from "../recipients";
import { failingDownline, testDownline } from "./helpers";

const config = { storeBaseUrl: "https://shop.example.com/", treeRule: "any" as const };
const payer = { repDid: "PAYER", walletUuid: "PAYER-WALLET" };

function deps(overrides: Partial<RecipientDeps> = {}): RecipientDeps {
  return { downline: testDownline().genealogy, config, profileUrl: "https://dash.example.com/dashboard", ...overrides };
}

// AVA routes/obo.test.js "builds one store link per address with the recipient params".
const AVA_PROFILE: RecipientProfile = {
  customerId: "555",
  firstName: "Wei",
  lastName: "Li",
  email: "li.wei@example.com",
  phone: "+8613800138000",
  walletUuid: "uuid-r2",
  addresses: [
    { provinceCode: "BJ", city: "北京市", address1: "长安街1号" },
    {
      firstName: "丽",
      lastName: "李",
      address1: "天河路2号",
      city: "广州市",
      provinceCode: "GD",
      zip: "510000",
      countryCode: "CN",
      phone: "+8613800138000",
    },
  ],
};

describe("recipientOptions", () => {
  it("builds one store link per address, matching AVA's contract exactly", async () => {
    const result = await recipientOptions(deps({ lookupRecipient: async () => AVA_PROFILE }), payer, "R2");
    expect(result).toMatchObject({ status: "ok", repDid: "R2", name: "Wei Li", eligible: true, hasWallet: true, hasShopifyCustomer: true });
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.options.map((option) => option.url)).toMatchInlineSnapshot(`
      [
        "https://shop.example.com/?obo_rep_id=PAYER&obo_wallet_id=PAYER-WALLET&obo_selected_rep_id=R2&obo_type=obo&recipient_uuid=uuid-r2&recipient_name=Wei%20Li&recipient_profile_url=https%3A%2F%2Fdash.example.com%2Fdashboard&customer_id=555&enrollment_first_name=Wei&enrollment_last_name=Li&enrollment_address1=%E9%95%BF%E5%AE%89%E8%A1%971%E5%8F%B7&enrollment_city=%E5%8C%97%E4%BA%AC%E5%B8%82&enrollment_province=BJ&enrollment_phone=%2B8613800138000",
        "https://shop.example.com/?obo_rep_id=PAYER&obo_wallet_id=PAYER-WALLET&obo_selected_rep_id=R2&obo_type=obo&recipient_uuid=uuid-r2&recipient_name=Wei%20Li&recipient_profile_url=https%3A%2F%2Fdash.example.com%2Fdashboard&customer_id=555&enrollment_first_name=%E4%B8%BD&enrollment_last_name=%E6%9D%8E&enrollment_address1=%E5%A4%A9%E6%B2%B3%E8%B7%AF2%E5%8F%B7&enrollment_city=%E5%B9%BF%E5%B7%9E%E5%B8%82&enrollment_province=GD&enrollment_zip=510000&enrollment_country=CN&enrollment_phone=%2B8613800138000",
      ]
    `);
    // The same assertions AVA makes on the decoded params.
    const params = Object.fromEntries(new URL(result.options[1].url).searchParams);
    expect(params.customer_email).toBeUndefined();
    expect(params).toMatchObject({
      obo_rep_id: "PAYER",
      obo_wallet_id: "PAYER-WALLET",
      obo_selected_rep_id: "R2",
      obo_type: "obo",
      recipient_uuid: "uuid-r2",
      recipient_name: "Wei Li",
      recipient_profile_url: "https://dash.example.com/dashboard",
      customer_id: "555",
      enrollment_first_name: "丽",
      enrollment_last_name: "李",
      enrollment_address1: "天河路2号",
      enrollment_city: "广州市",
      enrollment_province: "GD",
      enrollment_zip: "510000",
      enrollment_country: "CN",
      enrollment_phone: "+8613800138000",
    });
  });

  it.each([
    ["outside the session's downline", "X1"],
    ["the payer themselves", payer.repDid],
    ["an unknown RepDID", "NOPE"],
    ["an empty RepDID", ""],
  ])("refuses %s the same way, without looking the person up", async (_case, target) => {
    const lookupRecipient = vi.fn();
    expect(await recipientOptions(deps({ lookupRecipient }), payer, target)).toEqual({ status: "forbidden" });
    expect(lookupRecipient).not.toHaveBeenCalled();
  });

  it("is forbidden without a session RepDID", async () => {
    expect(await recipientOptions(deps(), { repDid: null }, "R2")).toEqual({ status: "forbidden" });
  });

  it("still builds a link from ByDesign data when the brand lookup finds nothing", async () => {
    const result = await recipientOptions(deps({ lookupRecipient: async () => null }), payer, "R2");
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result).toMatchObject({ name: "Wei Li", hasWallet: false, hasShopifyCustomer: false });
    const params = Object.fromEntries(new URL(result.options[0].url).searchParams);
    expect(params.recipient_uuid).toBeUndefined();
    expect(params.customer_id).toBeUndefined();
    expect(params.recipient_name).toBe("Wei Li");
  });

  it("does not fail when the brand lookup throws", async () => {
    const result = await recipientOptions(deps({ lookupRecipient: async () => Promise.reject(new Error("Shopify down")) }), payer, "R2");
    expect(result).toMatchObject({ status: "ok", eligible: true });
  });

  it("is not eligible when the store URL isn't configured", async () => {
    expect(await recipientOptions(deps({ config: null }), payer, "R2")).toMatchObject({ status: "ok", eligible: false, options: [] });
  });

  it("sends each address to its market's store, else the recipient's market's", async () => {
    const perMarket = { storeBaseUrl: "https://shop-{market}.example.com/", storeUrlsByMarket: {}, treeRule: "any" as const };
    const profile: RecipientProfile = { addresses: [{ address1: "1 Main St", countryCode: "CA" }, { address1: "2 Main St" }] };
    const result = await recipientOptions(deps({ config: perMarket, lookupRecipient: async () => profile, marketOf: () => "US" }), payer, "R2");
    if (result.status !== "ok") throw new Error("expected ok");
    expect(result.options.map((option) => new URL(option.url).host)).toEqual(["shop-ca.example.com", "shop-us.example.com"]);
  });

  it("is not eligible when no market is known for a per-market store", async () => {
    const perMarket = { storeBaseUrl: "https://shop-{market}.example.com/", storeUrlsByMarket: {}, treeRule: "any" as const };
    expect(await recipientOptions(deps({ config: perMarket }), payer, "R2")).toMatchObject({ status: "ok", eligible: false, options: [] });
  });

  it("refuses a recipient with a blocked status", async () => {
    const { genealogy } = testDownline();
    const downline = { findDownlineMember: async (p: string, t: string | null | undefined) => ({ ...(await genealogy.findDownlineMember(p, t))!, status: "Suspended" }) };
    expect(await recipientOptions(deps({ downline, blockedStatuses: ["Suspended"] }), payer, "R2")).toEqual({ status: "forbidden" });
  });

  it("throws when the downline can't be loaded", async () => {
    await expect(recipientOptions(deps({ downline: failingDownline() }), payer, "R2")).rejects.toThrow();
  });
});
