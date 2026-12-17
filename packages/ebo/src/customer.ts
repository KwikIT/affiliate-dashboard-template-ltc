// The customer details form, checked on the server before a link is built.
//
// The person enrolled is a customer, not a rep: they become a rep only after purchase and signup in
// the store. So this only checks what the store's enrollment prefill needs; ByDesign is never called.

export interface EboCustomerAddress {
  address1: string;
  address2?: string | null;
  // Its own field (CN). Never folded into address1.
  district?: string | null;
  city: string;
  // A zone code or a name: the market formatter turns it into the code the store expects.
  province?: string | null;
  zip?: string | null;
  // ISO 3166-1 alpha-2, e.g. "CN".
  country: string;
}

export interface EboCustomer {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  address: EboCustomerAddress;
}

export type CustomerFieldError = "required" | "invalid" | "too_long";

export type CustomerValidation = { ok: true; customer: EboCustomer } | { ok: false; errors: Record<string, CustomerFieldError> };

// Long values would only make the URL longer: the store's own form has its own limits.
const MAX_LENGTH = 255;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Trims every field, drops empty optional ones and reports errors per field ("address.city").
// Market rules (phone format, known provinces) are checked by the formatter, in enrollOnBehalf.
export function validateCustomer(input: unknown): CustomerValidation {
  const raw = isRecord(input) ? input : {};
  const address = isRecord(raw.address) ? raw.address : {};
  const errors: Record<string, CustomerFieldError> = {};

  const field = (source: Record<string, unknown>, key: string, path: string, required: boolean): string | null => {
    const value = typeof source[key] === "string" ? (source[key] as string).trim() : "";
    if (!value) {
      if (required) errors[path] = "required";
      return null;
    }
    if (value.length > MAX_LENGTH) errors[path] = "too_long";
    return value;
  };

  const firstName = field(raw, "firstName", "firstName", true);
  const lastName = field(raw, "lastName", "lastName", true);
  const email = field(raw, "email", "email", true);
  if (email && !errors.email && !EMAIL.test(email)) errors.email = "invalid";
  const phone = field(raw, "phone", "phone", false);
  const address1 = field(address, "address1", "address.address1", true);
  const address2 = field(address, "address2", "address.address2", false);
  const district = field(address, "district", "address.district", false);
  const city = field(address, "city", "address.city", true);
  const province = field(address, "province", "address.province", false);
  const zip = field(address, "zip", "address.zip", false);
  const country = field(address, "country", "address.country", true)?.toUpperCase() ?? null;
  if (country && !errors["address.country"] && !/^[A-Z]{2}$/.test(country)) errors["address.country"] = "invalid";

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    customer: {
      firstName: firstName!,
      lastName: lastName!,
      email: email!,
      phone,
      address: { address1: address1!, address2, district, city: city!, province, zip, country: country! },
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
