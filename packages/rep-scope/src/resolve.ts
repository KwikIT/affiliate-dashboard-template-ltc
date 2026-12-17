// The one and only place the acting rep's RepDID is derived. Every route, loader and server action gets
// the rep from here (through scopeFromSession), never from a URL, a profile field or a second resolver.
//
// AVA had two resolvers that disagreed: one trusted any profile ID, the other rejected the auto-generated
// placeholder. Here there is one, and it rejects placeholders and malformed IDs.

import { BffError, log } from "@kwikit/bff-core";
import { AuthRequiredError, type Session } from "@kwikit/oidc-session";
import type { ScopeConfig } from "./config";

export type SessionLike = Pick<Session, "repDid">;

// The session's RepDID, trimmed. No session: AuthRequiredError (sign in). A session whose RepDID is a
// placeholder or malformed: FORBIDDEN, logged, because that rep must not see anyone's data, theirs included.
export function resolveRepDid(session: SessionLike | null | undefined, config: Pick<ScopeConfig, "repDidPattern" | "placeholders">): string {
  if (!session) throw new AuthRequiredError();
  const repDid = typeof session.repDid === "string" ? session.repDid.trim() : "";
  const reason = !repDid ? "missing" : config.placeholders.some((p) => p.test(repDid)) ? "placeholder" : !config.repDidPattern.test(repDid) ? "malformed" : null;
  if (reason) {
    // Never log the value itself: a malformed one may be an email or a token.
    log("warn", "scope.rep_rejected", { reason, length: repDid.length });
    throw new BffError("FORBIDDEN", { detail: `session RepDID rejected: ${reason}` });
  }
  return repDid;
}
