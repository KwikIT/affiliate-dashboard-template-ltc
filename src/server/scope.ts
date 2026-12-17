// The app's one entry point to @kwikit/rep-scope: the request's rep scope, from the verified session.
// Every route, loader and server action that reads or acts on rep-keyed data builds its scope here
// (see packages/rep-scope/SKILL.md). Never derive the rep from a URL, a body or a profile field.

import { BffError } from "@kwikit/bff-core";
import { scopeConfig, scopeFromSession, type RepScope, type ScopeConfig, type SessionLike } from "@kwikit/rep-scope";
import { oboGenealogy } from "@/server/bff/obo";

// NEWU's own placeholder IDs, on top of the package defaults: the old dashboard's auto-generated "MH-…"
// profile IDs were never real RepDIDs.
const NEWU_PLACEHOLDERS = [/^MH-/i];

// Throws BffError NOT_CONFIGURED for a malformed REP_SCOPE_* value.
export function newuScopeConfig(env: Record<string, string | undefined> = process.env): ScopeConfig {
  try {
    return scopeConfig(env, { placeholders: NEWU_PLACEHOLDERS });
  } catch (err) {
    throw new BffError("NOT_CONFIGURED", { upstream: "rep-scope", detail: err instanceof Error ? err.message : "invalid rep-scope config" });
  }
}

// One scope per request, on the same ByDesign genealogy (and downline cache) as OBO and EBO.
// No session: AuthRequiredError. Placeholder or malformed RepDID: FORBIDDEN (logged).
// Missing BYDESIGN_API_* vars: NOT_CONFIGURED, but only once the downline is needed.
export function requestScope(session: SessionLike | null | undefined): RepScope {
  return scopeFromSession(session, { genealogy: { loadDownline: (repDid) => oboGenealogy().loadDownline(repDid) }, config: newuScopeConfig() });
}
