import { describe, expect, it } from "vitest";
import type { EboCustomerAddress } from "../customer";
import { defaultFormatter, formatAddress, formatterRegistry, type MarketFormatter } from "../formatters";
import { CN_PROVINCE_CODES, cnFormatter, cnMobilePhone, cnProvinceCode } from "../markets/cn";

describe("CN formatter (reference market)", () => {
  // A mainland address: CN, the district as its own field (address1 never touched), Shopify zone code, +86.
  it("keeps the district as its own field", () => {
    const address: EboCustomerAddress = { district: "天河区", address1: "天河路2号", address2: "3栋 401", city: "广州市", province: "广东省", zip: "510000", country: "cn" };
    expect(cnFormatter.format(address)).toEqual({
      address1: "天河路2号",
      address2: "3栋 401",
      district: "天河区",
      city: "广州市",
      provinceCode: "GD",
      zip: "510000",
      countryCode: "CN",
    });
    expect(cnFormatter.normalizePhone("13800138000")).toBe("+8613800138000");
  });

  it("never splits or rewrites address1", () => {
    expect(cnFormatter.format({ district: "天河区", address1: "天河区天河路2号", city: "广州市", province: "GD", country: "CN" })).toMatchObject({ address1: "天河区天河路2号", district: "天河区" });
    expect(cnFormatter.format({ address1: "天河路2号", city: "广州市", province: "GD", country: "CN" }).district).toBeNull();
  });

  it.each([
    ["GD", "GD"],
    ["gd", "GD"],
    ["广东", "GD"],
    ["广东省", "GD"],
    ["Guangdong", "GD"],
    ["guangdong province", "GD"],
    ["北京市", "BJ"],
    ["广西壮族自治区", "GX"],
    ["新疆维吾尔自治区", "XJ"],
    ["宁夏回族自治区", "NX"],
    ["西藏自治区", "YZ"],
    ["Inner Mongolia", "NM"],
    ["Shaanxi", "SN"],
    ["Shanxi", "SX"],
  ])("maps the province %s to %s", (raw, code) => {
    expect(cnProvinceCode(raw)).toBe(code);
  });

  it.each([["Hong Kong"], ["台湾"], ["Narnia"], [""], [null]])("never guesses a province for %s", (raw) => {
    expect(cnProvinceCode(raw)).toBeNull();
  });

  it("covers Shopify's 31 mainland zones", () => {
    expect(Object.keys(CN_PROVINCE_CODES)).toHaveLength(31);
  });

  it("adds +86 only to a bare mainland mobile", () => {
    expect(cnMobilePhone("138-0013-8000")).toBe("+8613800138000");
    expect(cnMobilePhone("+852 9123 4567")).toBe("+85291234567");
    expect(cnMobilePhone("23800138000")).toBeNull();
    expect(cnMobilePhone("12345")).toBeNull();
  });

  it("requires a province it can map", () => {
    const base = { address1: "x", city: "y", country: "CN" };
    expect(cnFormatter.validate!({ ...base, province: "广东" })).toEqual({});
    expect(cnFormatter.validate!({ ...base, province: "Narnia" })).toEqual({ "address.province": "invalid" });
    expect(cnFormatter.validate!(base)).toEqual({ "address.province": "required" });
  });
});

describe("formatter registry", () => {
  it("uses the country's formatter, else the default", () => {
    const registry = formatterRegistry([cnFormatter]);
    expect(formatAddress(registry, { address1: "天河路2号", district: "天河区", city: "广州市", province: "广东", country: "cn" }).address1).toBe("天河路2号");
    expect(formatAddress(registry, { address1: "1 Main St", district: "ignored", city: "SLC", province: "UT", country: "us" })).toEqual({
      address1: "1 Main St",
      address2: null,
      district: "ignored",
      city: "SLC",
      provinceCode: "UT",
      zip: null,
      countryCode: "US",
    });
    expect(formatAddress(undefined, { address1: "a", city: "b", country: "CN" }).countryCode).toBe("CN");
  });

  it("takes a new market without touching the package (the SKILL.md example)", () => {
    // Japan: prefecture name to Shopify's zone code, postal code as 123-4567.
    const PREFECTURES: Record<string, string> = { 東京都: "JP-13", 大阪府: "JP-27" };
    const jpFormatter: MarketFormatter = {
      country: "JP",
      format: (address) => ({
        ...defaultFormatter.format(address),
        provinceCode: PREFECTURES[address.province ?? ""] ?? null,
        zip: address.zip?.replace(/^(\d{3})(\d{4})$/, "$1-$2") ?? null,
      }),
      normalizePhone: (raw) => (/^0\d{9,10}$/.test(raw.replace(/[\s-]/g, "")) ? `+81${raw.replace(/[\s-]/g, "").slice(1)}` : defaultFormatter.normalizePhone(raw)),
    };
    const registry = formatterRegistry([cnFormatter, jpFormatter]);
    expect(formatAddress(registry, { address1: "丸の内1-1", city: "千代田区", province: "東京都", zip: "1000005", country: "JP" })).toMatchObject({
      provinceCode: "JP-13",
      zip: "100-0005",
      countryCode: "JP",
    });
    expect(jpFormatter.normalizePhone("090-1234-5678")).toBe("+819012345678");
  });

  it("refuses a bad or repeated country at startup", () => {
    expect(() => formatterRegistry([cnFormatter, cnFormatter])).toThrow(/Two market formatters for CN/);
    expect(() => formatterRegistry([{ ...cnFormatter, country: "cn" }])).toThrow(/upper-case/);
  });
});
