import { cookieNames, type CookieNames } from "./cookies";
import type { RevocationStore } from "./revocation";

// Everything about the dashboard's own session: how it's signed, named, how long it lasts and where
// revocations live. Built once per app and passed to every session and cookie function.

export interface SessionSettings {
  secret: string;
  cookies: CookieNames;
  maxAgeMs: number;
  revocations: RevocationStore;
  // False only for local http development.
  secure: boolean;
  // Path of the auth routes. The transaction and ID-token cookies are scoped to it, so pages never see them.
  authPath: string;
}

export interface SessionSettingsInput {
  secret: string;
  revocations: RevocationStore;
  secure: boolean;
  // Default "session". Name it per brand so two dashboards on one domain don't collide.
  cookieName?: string;
  // Default 12 hours.
  maxAgeMs?: number;
  // Default "/api/auth".
  authPath?: string;
}

export const DEFAULT_SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function sessionSettings(input: SessionSettingsInput): SessionSettings {
  if (!input.secret) throw new Error("SESSION_SECRET is not set");
  const maxAgeMs = input.maxAgeMs ?? DEFAULT_SESSION_MAX_AGE_MS;
  if (!Number.isInteger(maxAgeMs) || maxAgeMs <= 0) throw new RangeError(`Session max age must be a positive integer (ms), got ${maxAgeMs}`);

  return {
    secret: input.secret,
    cookies: cookieNames(input.cookieName ?? "session"),
    maxAgeMs,
    revocations: input.revocations,
    secure: input.secure,
    authPath: input.authPath ?? "/api/auth",
  };
}
