// China (CN): the reference market formatter, matching AVA's EBO output.
//
// - enrollment_country is always CN.
// - The district is its own field (enrollment_district), never folded into address1: AVA never parses
//   address1 and keeps the district per address (customer metafield apex.districtList).
// - enrollment_province is Shopify's China zone code (e.g. "GD"), from a code, a Chinese name
//   (广东 / 广东省) or a pinyin name (Guangdong).
// - Phones: a bare 11-digit mainland mobile gets +86; anything else must already be E.164.

import { e164Phone, type PhoneNormalizer } from "@kwikit/obo";
import type { EboCustomerAddress } from "../customer";
import type { FormattedAddress, MarketFormatter } from "../formatters";

// Shopify's zone codes for China, with the names people type for each.
export const CN_PROVINCE_CODES: Readonly<Record<string, readonly string[]>> = {
  AH: ["安徽", "Anhui"],
  BJ: ["北京", "Beijing"],
  CQ: ["重庆", "Chongqing"],
  FJ: ["福建", "Fujian"],
  GS: ["甘肃", "Gansu"],
  GD: ["广东", "Guangdong"],
  GX: ["广西", "Guangxi"],
  GZ: ["贵州", "Guizhou"],
  HI: ["海南", "Hainan"],
  HE: ["河北", "Hebei"],
  HL: ["黑龙江", "Heilongjiang"],
  HA: ["河南", "Henan"],
  HB: ["湖北", "Hubei"],
  HN: ["湖南", "Hunan"],
  NM: ["内蒙古", "Inner Mongolia", "Nei Mongol"],
  JS: ["江苏", "Jiangsu"],
  JX: ["江西", "Jiangxi"],
  JL: ["吉林", "Jilin"],
  LN: ["辽宁", "Liaoning"],
  NX: ["宁夏", "Ningxia"],
  QH: ["青海", "Qinghai"],
  SN: ["陕西", "Shaanxi"],
  SD: ["山东", "Shandong"],
  SH: ["上海", "Shanghai"],
  SX: ["山西", "Shanxi"],
  SC: ["四川", "Sichuan"],
  TJ: ["天津", "Tianjin"],
  XJ: ["新疆", "Xinjiang"],
  YZ: ["西藏", "Tibet", "Xizang"],
  YN: ["云南", "Yunnan"],
  ZJ: ["浙江", "Zhejiang"],
};

// Administrative suffixes dropped before matching: 广西壮族自治区 → 广西, 广东省 → 广东, "Guangdong Province" → guangdong.
const SUFFIXES = /(壮族自治区|回族自治区|维吾尔自治区|自治区|省|市)$|\s+(province|sheng|shi|municipality|autonomous region)$/i;

const BY_NAME = new Map<string, string>();
for (const [code, names] of Object.entries(CN_PROVINCE_CODES)) {
  BY_NAME.set(code.toLowerCase(), code);
  for (const name of names) BY_NAME.set(key(name), code);
}

// The zone code for a province as typed, or null when it isn't a mainland province. Never guesses.
export function cnProvinceCode(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  return BY_NAME.get(key(value)) ?? BY_NAME.get(key(value.replace(SUFFIXES, ""))) ?? null;
}

// AVA's rule: a bare 11-digit mainland mobile (starts with 1) gets +86. Otherwise E.164 or nothing.
export const cnMobilePhone: PhoneNormalizer = (raw) => {
  const phone = raw.replace(/[\s()-]/g, "");
  return /^1\d{10}$/.test(phone) ? `+86${phone}` : e164Phone(phone);
};

export const cnFormatter: MarketFormatter = {
  country: "CN",
  format(address: EboCustomerAddress): FormattedAddress {
    return {
      address1: address.address1,
      address2: address.address2 ?? null,
      district: address.district?.trim() || null,
      city: address.city,
      provinceCode: cnProvinceCode(address.province),
      zip: address.zip ?? null,
      countryCode: "CN",
    };
  },
  normalizePhone: cnMobilePhone,
  validate(address): Record<string, "required" | "invalid"> {
    // The store's CN checkout needs a province; one we can't map would leave it blank there.
    if (!address.province?.trim()) return { "address.province": "required" };
    return cnProvinceCode(address.province) ? {} : { "address.province": "invalid" };
  },
};

function key(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}
