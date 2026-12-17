// NEWU's downline source for @kwikit/bydesign-client/genealogy.
//
// No standard Freedom endpoint returns a downline, so each brand supplies its own. NewULife's is
// the tenant-specific api/Personal/Enrollment/DownlineLookup, which is why it lives here and not
// in the package. Verified sandbox shape:
//   { IsSuccessful, MessageTranslationKey, Message, Result: [{ RepDID, RepName: "Last, First" }] }
// The result includes the searching rep (genealogy drops it). An unknown repDID comes back as
// IsSuccessful: false, which the client turns into an UPSTREAM_ERROR.

import type { ByDesignClient } from "@kwikit/bydesign-client";
import { createGenealogy, type DownlineSource, type DownlineSourceRow, type GenealogyOptions } from "@kwikit/bydesign-client/genealogy";

interface DownlineLookupResponse {
  IsSuccessful: boolean;
  Message?: string;
  Result: DownlineSourceRow[];
}

export function newuDownlineSource(bd: ByDesignClient): DownlineSource {
  return async (repDid) => {
    // No searchString: omitted, it returns the whole downline. (Sent empty, it's rejected.)
    const response = await bd.get<DownlineLookupResponse>("api/Personal/Enrollment/DownlineLookup", { params: { repDID: repDid } });
    return response.Result;
  };
}

export function createNewuGenealogy(bd: ByDesignClient, options: Omit<GenealogyOptions, "source"> = {}) {
  return createGenealogy({ source: newuDownlineSource(bd), ...options });
}
