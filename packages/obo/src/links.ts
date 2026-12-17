// The store link a rep follows to order for someone, per the theme contract.
//
// Ported from AVA lib/oboLinks.js. The theme reads obo_type, recipient_* , customer_id and the
// enrollment_* address params; NetFi requires the three obo_* identity params, which the theme
// never reads and attribution never uses.

export interface StoreAddress {
  firstName?: string | null;
  lastName?: string | null;
  address1?: string | null;
  address2?: string | null;
  // Its own field, never folded into address1 (CN: the district, as AVA keeps it in apex.districtList).
  district?: string | null;
  city?: string | null;
  // Shopify's zone code (e.g. "GD"), which the theme expects.
  provinceCode?: string | null;
  zip?: string | null;
  countryCode?: string | null;
  phone?: string | null;
}

export interface Recipient {
  // Shopify customer id, when found.
  customerId?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  // The recipient's wallet uuid, when found. The theme stamps it as the recipient on the order.
  walletUuid?: string | null;
}

export interface Payer {
  // From the session. Never from the request.
  repDid: string | null;
  walletUuid?: string | null;
}

export type PhoneNormalizer = (raw: string) => string | null;

// Theme param per address field.
export const ADDRESS_PARAMS: Record<keyof StoreAddress, string> = {
  firstName: "enrollment_first_name",
  lastName: "enrollment_last_name",
  address1: "enrollment_address1",
  address2: "enrollment_address2",
  // TODO(client): confirm the theme's param name for the district before CN goes live.
  district: "enrollment_district",
  city: "enrollment_city",
  provinceCode: "enrollment_province",
  zip: "enrollment_zip",
  countryCode: "enrollment_country",
  phone: "enrollment_phone",
};

// "+<7–15 digits>" (the form the theme accepts) after dropping spaces, dashes and brackets, else null.
// Brands with a local mobile format pass their own (AVA adds +86 to bare 11-digit mainland numbers).
export const e164Phone: PhoneNormalizer = (raw) => {
  const phone = raw.replace(/[\s()-]/g, "");
  return /^\+\d{7,15}$/.test(phone) ? phone : null;
};

export function fullName(firstName: string | null | undefined, lastName: string | null | undefined): string {
  return [clean(firstName), clean(lastName)].filter(Boolean).join(" ");
}

// Appends params with strict percent-encoding: spaces as %20 and "+" as %2B (the theme reads a bare
// "+" as a space), non-Latin text, "@" and nested URLs fully encoded. Empty values are left out, and
// params already on the base URL are never overridden.
export function storeUrl(base: string, params: Record<string, string | null | undefined>): string {
  const url = new URL(base);
  const existing = url.search.replace(/^\?/, "");
  const added = Object.entries(params)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0 && !url.searchParams.has(entry[0]))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  url.search = [existing, ...added].filter(Boolean).join("&");
  return url.toString();
}

// NetFi's identity params. Each only when known; the payer always comes from the session.
export function identityParams(payer: Payer, selectedRepDid: string): Record<string, string | null> {
  return {
    obo_rep_id: clean(payer.repDid),
    obo_wallet_id: clean(payer.walletUuid),
    obo_selected_rep_id: clean(selectedRepDid),
  };
}

// The recipient params for one address. recipient_uuid and customer_id are left out when the wallet or
// Shopify customer wasn't found.
export function orderParams(
  { recipient, address, profileUrl }: { recipient: Recipient; address: StoreAddress | null; profileUrl: string | null },
  normalizePhone: PhoneNormalizer = e164Phone,
): Record<string, string> {
  const params: Record<string, string | null> = {
    obo_type: "obo",
    recipient_uuid: clean(recipient.walletUuid),
    recipient_name: fullName(recipient.firstName, recipient.lastName),
    recipient_profile_url: profileUrl && /^https?:\/\//.test(profileUrl) ? profileUrl : null,
    customer_id: clean(recipient.customerId),
    ...(address
      ? addressParams(
          {
            ...address,
            firstName: address.firstName ?? recipient.firstName,
            lastName: address.lastName ?? recipient.lastName,
            phone: address.phone ?? recipient.phone,
          },
          normalizePhone,
        )
      : {}),
  };
  return Object.fromEntries(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1])));
}

function addressParams(address: StoreAddress, normalizePhone: PhoneNormalizer): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [field, param] of Object.entries(ADDRESS_PARAMS) as [keyof StoreAddress, string][]) {
    const raw = clean(address[field]);
    const value = raw && field === "phone" ? normalizePhone(raw) : raw;
    if (value) params[param] = value;
  }
  return params;
}

function clean(value: string | null | undefined): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
