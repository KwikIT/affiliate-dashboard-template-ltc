import { describe, expect, it } from "vitest";
import type { AuthorizedSponsor } from "../authorize";
import { formatterRegistry } from "../formatters";
import { buildEnrollLink, enrollParams } from "../links";
import { cnFormatter } from "../markets/cn";
import { CN_CUSTOMER, US_CUSTOMER } from "./helpers";

const sponsor: AuthorizedSponsor = { actingRepDid: "1939090", sponsorRepDid: "1939099", self: false };
const actingRep = { repDid: "1939090", walletUuid: "wallet-uuid-1" };
const formatters = formatterRegistry([cnFormatter]);

describe("buildEnrollLink", () => {
  it("matches the redirect contract exactly, including encoding (CN)", () => {
    const url = buildEnrollLink({ enrollBaseUrl: "https://shop.example.com/pages/enroll", actingRep, sponsor, customer: CN_CUSTOMER, formatters });
    expect(url).toMatchInlineSnapshot(
      `"https://shop.example.com/pages/enroll?obo_rep_id=1939090&obo_wallet_id=wallet-uuid-1&obo_selected_rep_id=1939099&link_type=2&obo_type=ebo&sponsor_id=1939099&recipient_name=%E4%B8%BD%20%E6%9D%8E&customer_first_name=%E4%B8%BD&customer_last_name=%E6%9D%8E&customer_email=li%2Bnew%40example.com&customer_phone=%2B8613800138000&enrollment_first_name=%E4%B8%BD&enrollment_last_name=%E6%9D%8E&enrollment_address1=%E5%A4%A9%E6%B2%B3%E8%B7%AF2%E5%8F%B7&enrollment_address2=3%E6%A0%8B%20401&enrollment_district=%E5%A4%A9%E6%B2%B3%E5%8C%BA&enrollment_city=%E5%B9%BF%E5%B7%9E%E5%B8%82&enrollment_province=GD&enrollment_zip=510000&enrollment_country=CN&enrollment_phone=%2B8613800138000"`,
    );
  });

  it("matches the redirect contract exactly, including encoding (a market without a formatter)", () => {
    const url = buildEnrollLink({ enrollBaseUrl: "https://shop.example.com/", actingRep, sponsor, customer: US_CUSTOMER, formatters });
    expect(url).toMatchInlineSnapshot(
      `"https://shop.example.com/?obo_rep_id=1939090&obo_wallet_id=wallet-uuid-1&obo_selected_rep_id=1939099&link_type=2&obo_type=ebo&sponsor_id=1939099&recipient_name=Ann%20Marie%20O%27Neil&customer_first_name=Ann%20Marie&customer_last_name=O%27Neil&customer_email=ann%2Btest%40example.com&customer_phone=%2B18015550100&enrollment_first_name=Ann%20Marie&enrollment_last_name=O%27Neil&enrollment_address1=1%20Main%20St&enrollment_city=Salt%20Lake%20City&enrollment_province=UT&enrollment_zip=84101&enrollment_country=US&enrollment_phone=%2B18015550100"`,
    );
  });

  it("sends only the market and the sponsor to an enrollment app (no PII)", () => {
    const url = buildEnrollLink({ enrollBaseUrl: "https://enroll.example.com/", style: "enroll-app", actingRep, sponsor, customer: US_CUSTOMER });
    expect(url).toBe("https://enroll.example.com/?market=US&repId=1939099");
  });

  it("never encodes a space as + or leaves a + bare", () => {
    const url = buildEnrollLink({ enrollBaseUrl: "https://shop.example.com/", actingRep, sponsor, customer: US_CUSTOMER });
    const query = url.split("?")[1];
    expect(query).not.toContain("+");
    expect(query).not.toContain(" ");
  });

  it("sends every contract param, and the theme decodes them back", () => {
    const url = buildEnrollLink({ enrollBaseUrl: "https://shop.example.com/", actingRep, sponsor, customer: CN_CUSTOMER, formatters });
    const params = Object.fromEntries(new URL(url).searchParams);
    expect(Object.keys(params)).toEqual([
      "obo_rep_id",
      "obo_wallet_id",
      "obo_selected_rep_id",
      "link_type",
      "obo_type",
      "sponsor_id",
      "recipient_name",
      "customer_first_name",
      "customer_last_name",
      "customer_email",
      "customer_phone",
      "enrollment_first_name",
      "enrollment_last_name",
      "enrollment_address1",
      "enrollment_address2",
      "enrollment_district",
      "enrollment_city",
      "enrollment_province",
      "enrollment_zip",
      "enrollment_country",
      "enrollment_phone",
    ]);
    expect(params).toMatchObject({ customer_email: "li+new@example.com", recipient_name: "丽 李", obo_selected_rep_id: "1939099", sponsor_id: "1939099" });
  });

  it("leaves out the wallet when the session has none, and empty address fields", () => {
    const params = enrollParams({ actingRep: { repDid: "1939090" }, sponsor, customer: US_CUSTOMER });
    expect(params.obo_wallet_id).toBeNull();
    const url = buildEnrollLink({ enrollBaseUrl: "https://shop.example.com/", actingRep: { repDid: "1939090" }, sponsor, customer: US_CUSTOMER });
    expect(url).not.toContain("obo_wallet_id");
    expect(url).not.toContain("enrollment_address2");
  });

  it("keeps params already on the base URL", () => {
    const url = buildEnrollLink({ enrollBaseUrl: "https://shop.example.com/pages/enroll?link_type=9&ref=x", actingRep, sponsor, customer: US_CUSTOMER });
    expect(new URL(url).searchParams.getAll("link_type")).toEqual(["9"]);
    expect(url.startsWith("https://shop.example.com/pages/enroll?link_type=9&ref=x&obo_rep_id=1939090")).toBe(true);
  });

  it("leaves out a phone the market can't accept", () => {
    const params = enrollParams({ actingRep, sponsor, customer: { ...US_CUSTOMER, phone: "555-0100" } });
    expect(params.customer_phone).toBeNull();
    expect(params.enrollment_phone).toBeNull();
  });

  it("refuses a sponsor authorized for a different acting rep", () => {
    expect(() => buildEnrollLink({ enrollBaseUrl: "https://shop.example.com/", actingRep: { repDid: "SOMEONE" }, sponsor, customer: US_CUSTOMER })).toThrow(
      /another acting rep/,
    );
  });
});
