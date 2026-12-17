import { describe, expect, it } from "vitest";
import { e164Phone, identityParams, orderParams, storeUrl } from "../links";

describe("storeUrl", () => {
  it("percent-encodes the way the theme reads it", () => {
    const url = storeUrl("https://shop.example.com/", {
      recipient_name: "Wei Li",
      enrollment_phone: "+8613800138000",
      enrollment_city: "广州市",
      recipient_profile_url: "https://dash.example.com/dashboard?x=1&y=2",
      customer_email: "a+b@example.com",
    });
    expect(url).toBe(
      "https://shop.example.com/?recipient_name=Wei%20Li&enrollment_phone=%2B8613800138000&enrollment_city=%E5%B9%BF%E5%B7%9E%E5%B8%82" +
        "&recipient_profile_url=https%3A%2F%2Fdash.example.com%2Fdashboard%3Fx%3D1%26y%3D2&customer_email=a%2Bb%40example.com",
    );
  });

  it("keeps params already on the base URL and leaves empty values out", () => {
    expect(storeUrl("https://shop.example.com/pages/obo?ref=1", { ref: "2", obo_type: "obo", customer_id: "", x: null })).toBe(
      "https://shop.example.com/pages/obo?ref=1&obo_type=obo",
    );
  });
});

describe("identityParams", () => {
  it("maps the session payer and the selected rep to NetFi's keys", () => {
    expect(identityParams({ repDid: " 1939090 ", walletUuid: " wallet-uuid " }, " 1939099 ")).toEqual({
      obo_rep_id: "1939090",
      obo_wallet_id: "wallet-uuid",
      obo_selected_rep_id: "1939099",
    });
  });

  it("leaves the wallet out when the session has none", () => {
    expect(identityParams({ repDid: "1939090" }, "1939099").obo_wallet_id).toBeNull();
  });
});

describe("orderParams", () => {
  it("falls back to the recipient's name and phone when the address has none", () => {
    const params = orderParams({
      recipient: { firstName: "Wei", lastName: "Li", phone: "+86 138 0013 8000" },
      address: { address1: "长安街1号", city: "北京市", provinceCode: "BJ" },
      profileUrl: "https://dash.example.com/dashboard",
    });
    expect(params).toEqual({
      obo_type: "obo",
      recipient_name: "Wei Li",
      recipient_profile_url: "https://dash.example.com/dashboard",
      enrollment_first_name: "Wei",
      enrollment_last_name: "Li",
      enrollment_address1: "长安街1号",
      enrollment_city: "北京市",
      enrollment_province: "BJ",
      enrollment_phone: "+8613800138000",
    });
  });

  it("drops a profile URL that isn't http(s), and a phone the normalizer rejects", () => {
    const params = orderParams({ recipient: { firstName: "A", phone: "13800138000" }, address: {}, profileUrl: "javascript:alert(1)" });
    expect(params.recipient_profile_url).toBeUndefined();
    expect(params.enrollment_phone).toBeUndefined();
  });

  it("uses the brand's phone normalizer", () => {
    const cnMobile = (raw: string) => (/^1\d{10}$/.test(raw) ? `+86${raw}` : e164Phone(raw));
    const params = orderParams({ recipient: { phone: "13800138000" }, address: {}, profileUrl: null }, cnMobile);
    expect(params.enrollment_phone).toBe("+8613800138000");
  });
});
