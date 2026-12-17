// A rep's or customer's addresses.
// AVA used api/order/Address/Profiles and had no normalizer; this follows the documented
// IAddressDataViewModel of api/order/Address.

import { BffError } from "@kwikit/bff-core";
import { assertRepDID, type Endpoints } from "./endpoints";
import { asInt, asStr, pick, pickArray } from "./normalize";

export interface Address {
  // -1 = profile billing, -2 = profile shipping, positive = address book entry.
  id: number | null;
  description: string | null;
  firstName: string | null;
  lastName: string | null;
  company: string | null;
  street1: string | null;
  street2: string | null;
  city: string | null;
  county: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  phone: string | null;
  email: string | null;
  isDefaultProfile: boolean;
}

export interface AddressQuery {
  repDID?: string;
  customerDID?: string;
  // e.g. "en-us" (ByDesign's default).
  language?: string;
}

export function addressEndpoints({ get }: Endpoints) {
  function normalizeAddress(raw: unknown): Address {
    const isDefault = pick(raw, "IsDefaultProfile");
    return {
      id: asInt(pick(raw, "ID", "AddressID")),
      description: asStr(pick(raw, "Description")),
      firstName: asStr(pick(raw, "FirstName")),
      lastName: asStr(pick(raw, "LastName")),
      company: asStr(pick(raw, "Company")),
      street1: asStr(pick(raw, "Street1")),
      street2: asStr(pick(raw, "Street2")),
      city: asStr(pick(raw, "City")),
      county: asStr(pick(raw, "County")),
      state: asStr(pick(raw, "State")),
      postalCode: asStr(pick(raw, "PostalCode")),
      country: asStr(pick(raw, "Country")),
      phone: asStr(pick(raw, "Phone")),
      email: asStr(pick(raw, "Email")),
      // Sent as a boolean or as 0/1 depending on the endpoint.
      isDefaultProfile: isDefault === true || isDefault === 1 || isDefault === "1" || String(isDefault).toLowerCase() === "true",
    };
  }

  // GET api/order/Address?repDID&customerDID&language
  // Pass repDID for a rep, customerDID for a customer. Not cached: addresses change during checkout.
  async function getAddresses({ repDID, customerDID, language }: AddressQuery): Promise<Address[]> {
    if (!repDID && !customerDID) throw new BffError("BAD_REQUEST", { detail: "repDID or customerDID required" });
    if (repDID) assertRepDID(repDID);
    if (customerDID) assertRepDID(customerDID);
    const raw = await get("api/order/Address", { params: { repDID, customerDID, language } });
    return pickArray(raw, "Addresses").map(normalizeAddress);
  }

  return { getAddresses, normalizeAddress };
}
