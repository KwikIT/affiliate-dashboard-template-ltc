// Market address formatters: how one country's address goes into the store's enrollment_* params.
//
// AVA hard-coded China. Here each market registers a formatter for its country code; a country with no
// formatter uses defaultFormatter (fields as typed, E.164 phone). CN ships as the reference
// implementation (markets/cn.ts). How to add one: see "Add a market formatter" in SKILL.md.

import { e164Phone, type PhoneNormalizer, type StoreAddress } from "@kwikit/obo";
import type { EboCustomerAddress } from "./customer";

// The address as the store's enrollment prefill reads it (no names or phone: links.ts adds those).
export type FormattedAddress = Pick<StoreAddress, "address1" | "address2" | "district" | "city" | "provinceCode" | "zip" | "countryCode">;

export interface MarketFormatter {
  // ISO 3166-1 alpha-2 code this formatter handles, upper case ("CN").
  readonly country: string;
  // Returns the address the store expects. Must be pure: same input, same output.
  format(address: EboCustomerAddress): FormattedAddress;
  // The market's phone rule. Returns "+<digits>" or null for a number it can't accept.
  normalizePhone: PhoneNormalizer;
  // Market-specific form errors, keyed like validateCustomer's ("address.province"). Optional.
  validate?(address: EboCustomerAddress): Record<string, "required" | "invalid">;
}

export type FormatterRegistry = ReadonlyMap<string, MarketFormatter>;

// Any country without its own formatter: the fields as typed, the province as given, E.164 phones.
export const defaultFormatter: MarketFormatter = {
  country: "*",
  format: (address) => ({
    address1: address.address1,
    address2: address.address2 ?? null,
    district: address.district ?? null,
    city: address.city,
    provinceCode: address.province ?? null,
    zip: address.zip ?? null,
    countryCode: address.country.toUpperCase(),
  }),
  normalizePhone: e164Phone,
};

// One formatter per country. Throws on a bad or repeated country code, at startup, not per request.
export function formatterRegistry(formatters: MarketFormatter[]): FormatterRegistry {
  const registry = new Map<string, MarketFormatter>();
  for (const formatter of formatters) {
    const country = formatter.country;
    if (!/^[A-Z]{2}$/.test(country)) throw new Error(`Market formatter country must be an upper-case ISO alpha-2 code, got "${country}"`);
    if (registry.has(country)) throw new Error(`Two market formatters for ${country}`);
    registry.set(country, formatter);
  }
  return registry;
}

export function formatterFor(registry: FormatterRegistry | undefined, country: string): MarketFormatter {
  return registry?.get(country.trim().toUpperCase()) ?? defaultFormatter;
}

// The store address for this customer address, with the market's formatter applied.
export function formatAddress(registry: FormatterRegistry | undefined, address: EboCustomerAddress): FormattedAddress {
  return formatterFor(registry, address.country).format(address);
}
