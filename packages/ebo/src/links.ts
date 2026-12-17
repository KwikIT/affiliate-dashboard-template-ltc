// The store enrollment link (dashboard → store), per the theme contract.
//
// Reuses @kwikit/obo's link code: the same strict encoding (space → %20, "+" → %2B), the same NetFi
// identity params and the same enrollment_* address params. Who reads each param is in SKILL.md.
//
// Ported from AVA lib/oboLinks.js buildEboParams + POST /api/obo/enroll-link.

import { ADDRESS_PARAMS, fullName, identityParams, storeUrl, type Payer, type StoreAddress } from "@kwikit/obo";
import type { AuthorizedSponsor } from "./authorize";
import type { EnrollLinkStyle } from "./config";
import type { EboCustomer } from "./customer";
import { formatterFor, type FormatterRegistry } from "./formatters";

// apex-attribution.js reads link_type; 2 means an enrollment link.
export const EBO_LINK_TYPE = "2";

export interface EnrollLinkInput {
  // enrollTargetFor(config, market).url: the market's store page, else the admin setting / ENROLLMENT_BASE_URL.
  enrollBaseUrl: string;
  // enrollTargetFor(...).style. Default "store".
  style?: EnrollLinkStyle;
  // The acting rep, from the session. Never from the request. walletUuid only when the session has one.
  actingRep: Payer;
  // From authorizeEbo. Never a raw id from the form.
  sponsor: AuthorizedSponsor;
  // From validateCustomer.
  customer: EboCustomer;
  formatters?: FormatterRegistry;
}

// The params in contract order. Empty values are left out (storeUrl drops them too).
export function enrollParams({ actingRep, sponsor, customer, formatters }: Omit<EnrollLinkInput, "enrollBaseUrl">): Record<string, string | null> {
  if (actingRep.repDid?.trim() !== sponsor.actingRepDid) {
    // The sponsor was authorized for a different rep than the one building the link.
    throw new Error("buildEnrollLink: sponsor was authorized for another acting rep");
  }
  const formatter = formatterFor(formatters, customer.address.country);
  const phone = customer.phone ? formatter.normalizePhone(customer.phone) : null;
  const address: StoreAddress = {
    firstName: customer.firstName,
    lastName: customer.lastName,
    ...formatter.format(customer.address),
    phone,
  };

  return {
    // NetFi requires these three; the theme doesn't read them. obo_selected_rep_id is the sponsor.
    ...identityParams(actingRep, sponsor.sponsorRepDid),
    link_type: EBO_LINK_TYPE,
    obo_type: "ebo",
    sponsor_id: sponsor.sponsorRepDid,
    recipient_name: fullName(customer.firstName, customer.lastName),
    customer_first_name: customer.firstName,
    customer_last_name: customer.lastName,
    customer_email: customer.email,
    customer_phone: phone,
    ...Object.fromEntries((Object.entries(ADDRESS_PARAMS) as [keyof StoreAddress, string][]).map(([field, param]) => [param, clean(address[field])])),
  };
}

// The enrollment app's params: the customer's market and the sponsor, nothing else (no PII).
export function enrollAppParams({ actingRep, sponsor, customer }: Pick<EnrollLinkInput, "actingRep" | "sponsor" | "customer">): Record<string, string> {
  if (actingRep.repDid?.trim() !== sponsor.actingRepDid) {
    throw new Error("buildEnrollLink: sponsor was authorized for another acting rep");
  }
  return { market: customer.address.country.trim().toUpperCase(), repId: sponsor.sponsorRepDid };
}

// The redirect URL. In "store" style it contains the customer's PII: never log it (see SKILL.md, "PII in the URL").
export function buildEnrollLink(input: EnrollLinkInput): string {
  return storeUrl(input.enrollBaseUrl, input.style === "enroll-app" ? enrollAppParams(input) : enrollParams(input));
}

function clean(value: string | null | undefined): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
