import type { Identity } from "./claims";
import { createSession, type Session } from "./session";

// Development sign-in: lets `npm run dev` sign in as one fixed rep without the IdP.
//
// Enabled only when DEV_LOGIN_REP_DID is set AND either NODE_ENV is "development" (next dev)
// or DEV_LOGIN_ENABLED is "1". The flag is the opt-in for a deployment (e.g. a Vercel preview
// with no IdP yet), which runs with NODE_ENV=production; anyone who can reach that URL can
// sign in as the rep, so set it only behind deployment protection. Its sessions are marked
// loginMethod "dev", which readSession rejects unless the caller allows dev sessions
// (pass allowDev: devSessionsAllowed()).

type Env = Record<string, string | undefined>;

const REP_DID_PATTERN = /^[A-Za-z0-9]{1,20}$/;

// The rep to sign in as, or null when the development sign-in is off.
export function devLoginRepDid(env: Env = process.env): string | null {
  if (!devSessionsAllowed(env)) return null;
  const repDid = env.DEV_LOGIN_REP_DID?.trim();
  return repDid && REP_DID_PATTERN.test(repDid) ? repDid : null;
}

export function devSessionsAllowed(env: Env = process.env): boolean {
  return env.NODE_ENV === "development" || env.DEV_LOGIN_ENABLED === "1";
}

// profile: name and email from the back end when available, so the shell shows the real rep.
export function createDevSession(repDid: string, profile: Partial<Omit<Identity, "repDid">> = {}, now = Date.now()): Session {
  return createSession({
    repDid,
    email: profile.email ?? null,
    firstName: profile.firstName ?? null,
    lastName: profile.lastName ?? null,
  }, now, "dev");
}
