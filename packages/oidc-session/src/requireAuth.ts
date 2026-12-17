import { readSession, type ReadOptions, type Session } from "./session";
import type { SessionSettings } from "./settings";

// The guard every data route uses: a verified, unrevoked session, or AuthRequiredError.
// Exactly one identity source: the session cookie. No second login system, no fallback identity.

export interface AuthContext {
  // Scope every back-end query by this.
  repDid: string;
  sessionUser: Session;
}

export class AuthRequiredError extends Error {
  constructor() {
    super("Sign-in required");
    this.name = "AuthRequiredError";
  }
}

export async function requireAuth(settings: SessionSettings, rawSessionCookie: string | undefined, options: ReadOptions = {}): Promise<AuthContext> {
  const session = await readSession(settings, rawSessionCookie, options);
  if (!session) throw new AuthRequiredError();
  return { repDid: session.repDid, sessionUser: session };
}
