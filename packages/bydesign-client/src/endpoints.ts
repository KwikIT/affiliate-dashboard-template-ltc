// What each endpoint module receives from the client, and checks shared by the modules.

import { BffError } from "@kwikit/bff-core";
import type { GetOptions } from "./client";

export interface Endpoints {
  get: <T = unknown>(path: string, options?: GetOptions) => Promise<T>;
  // Number reader configured with the tenant's currency symbols.
  asNum: (value: unknown) => number | null;
}

// RepDIDs are short alphanumeric IDs, e.g. "1939099".
const REP_DID_PATTERN = /^[A-Za-z0-9]{1,20}$/;

// Rejects anything that isn't a RepDID, so it can't be used to build another path.
export function assertRepDID(repDID: string): void {
  if (!REP_DID_PATTERN.test(repDID)) throw new BffError("BAD_REQUEST", { detail: "invalid repDID" });
}
