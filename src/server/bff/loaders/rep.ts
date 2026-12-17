// The signed-in rep's display name for loaders, from the session.

import type { Session } from "@kwikit/oidc-session";

export function repName(session: Pick<Session, "firstName" | "lastName" | "repDid">): string {
  return [session.firstName, session.lastName].filter(Boolean).join(" ") || session.repDid;
}
