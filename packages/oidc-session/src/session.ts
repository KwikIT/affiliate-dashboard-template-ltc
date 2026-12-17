import { randomUUID } from "node:crypto";
import { log } from "@kwikit/bff-core";
import type { Identity } from "./claims";
import { clearCookie, cookie, type CookieDescriptor } from "./cookies";
import type { SessionSettings } from "./settings";
import { decodeSigned, encodeSigned } from "./signed";

// The rep's session: a signed httpOnly cookie, verified on every server read, plus a revocation check.
// Verifying this cookie is what grants access to data; a middleware presence check only routes.
//
// The session is the dashboard's, not the IdP's: it carries only the verified RepDID and display fields,
// lives for the dashboard's own TTL, and logout revokes it here whatever the IdP does.

export interface Session {
  // Always set: a login without a RepDID is rejected, never turned into an anonymous session.
  repDid: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  // Epoch milliseconds.
  iat: number;
  jti: string;
  // "dev" only from the development sign-in (dev.ts), and only accepted when allowDev is set.
  loginMethod: "sso" | "dev";
}

export interface ReadOptions {
  now?: number;
  // Accept "dev" sessions. Only the development server sets this.
  allowDev?: boolean;
}

export function createSession(identity: Identity & { repDid: string }, now = Date.now(), loginMethod: Session["loginMethod"] = "sso"): Session {
  if (!identity.repDid) throw new Error("A session needs a RepDID");
  return { ...identity, iat: now, jti: randomUUID(), loginMethod };
}

export function encodeSession(session: Session, secret: string): string {
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return encodeSigned(session, secret);
}

// Signature, age and shape only; no revocation check. Null unless the signature holds, it's within
// maxAgeMs and every field has exactly the right type. A "dev" session is null too, unless allowDev is set.
export function decodeSession(raw: string | undefined, settings: Pick<SessionSettings, "secret" | "maxAgeMs">, { now = Date.now(), allowDev = false }: ReadOptions = {}): Session | null {
  if (!settings.secret) return null;
  const s = decodeSigned(raw, settings.secret) as Record<string, unknown> | null;
  if (!s || typeof s !== "object" || Array.isArray(s)) return null;
  if (typeof s.iat !== "number" || now - s.iat > settings.maxAgeMs) return null;
  if (typeof s.jti !== "string" || !s.jti) return null;
  if (typeof s.repDid !== "string" || !s.repDid) return null;
  const loginMethod = s.loginMethod;
  if (loginMethod !== "sso" && !(loginMethod === "dev" && allowDev)) return null;
  const { email, firstName, lastName } = s;
  if (![email, firstName, lastName].every(isStringOrNull)) return null;

  return {
    repDid: s.repDid,
    email: email as string | null,
    firstName: firstName as string | null,
    lastName: lastName as string | null,
    iat: s.iat,
    jti: s.jti,
    loginMethod,
  };
}

// The verified, unrevoked session, or null. This is the check that grants access.
// Fails OPEN when the revocation store errors: the cookie is still signed and unexpired, and failing
// closed would sign every rep out during a Redis blip.
export async function readSession(settings: SessionSettings, raw: string | undefined, options: ReadOptions = {}): Promise<Session | null> {
  const session = decodeSession(raw, settings, options);
  if (!session) return null;
  try {
    if (await settings.revocations.isRevoked(session.jti)) return null;
  } catch (err) {
    log("error", "session.revocation_check_failed", { cause: err instanceof Error ? err.name : "unknown" });
  }
  return session;
}

// Records the session's jti until it would have expired. Call on logout, before clearing the cookies.
// A failure is logged, not thrown: the cookies are still cleared, and only a copied cookie keeps working.
export async function revokeSession(settings: SessionSettings, raw: string | undefined, now = Date.now()): Promise<void> {
  // Dev sessions can be revoked too; revoking never grants anything.
  const session = decodeSession(raw, settings, { now, allowDev: true });
  if (!session) return;
  const remainingMs = session.iat + settings.maxAgeMs - now;
  if (remainingMs <= 0) return;
  try {
    await settings.revocations.revoke(session.jti, remainingMs);
  } catch (err) {
    log("error", "session.revoke_failed", { cause: err instanceof Error ? err.name : "unknown" });
  }
}

export function sessionCookie(settings: SessionSettings, session: Session): CookieDescriptor {
  return cookie(settings.cookies.session, encodeSession(session, settings.secret), "/", settings.maxAgeMs / 1000, settings.secure);
}

// The raw ID token, kept only so logout can send id_token_hint. Scoped to the auth path so pages never see it.
export function idTokenCookie(settings: SessionSettings, idToken: string): CookieDescriptor {
  return cookie(settings.cookies.idToken, idToken, settings.authPath, settings.maxAgeMs / 1000, settings.secure);
}

export function clearSessionCookies(settings: SessionSettings): CookieDescriptor[] {
  return [clearCookie(settings.cookies.session, "/", settings.secure), clearCookie(settings.cookies.idToken, settings.authPath, settings.secure)];
}

function isStringOrNull(v: unknown): boolean {
  return v === null || typeof v === "string";
}
