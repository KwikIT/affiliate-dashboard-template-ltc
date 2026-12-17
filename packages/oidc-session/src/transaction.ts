import { createHash, randomBytes } from "node:crypto";
import { clearCookie, cookie, type CookieDescriptor } from "./cookies";
import { safeReturnTo } from "./returnTo";
import type { SessionSettings } from "./settings";
import { decodeSigned, encodeSigned } from "./signed";

// One login attempt: state, nonce and PKCE verifier, kept in a short-lived signed httpOnly cookie
// between the login redirect and the callback. Nothing is stored server-side.

export interface Transaction {
  state: string;
  nonce: string;
  verifier: string;
  redirectUri: string;
  returnTo: string | null;
  // A prompt=none attempt: a failed callback falls back to the login page quietly instead of showing an error.
  silent: boolean;
  // Epoch milliseconds.
  iat: number;
}

export const TRANSACTION_MAX_AGE_MS = 10 * 60 * 1000;

export function createTransaction(redirectUri: string, returnTo: unknown, { now = Date.now(), silent = false }: { now?: number; silent?: boolean } = {}): Transaction {
  return {
    state: randomBytes(24).toString("base64url"),
    nonce: randomBytes(24).toString("base64url"),
    verifier: randomBytes(48).toString("base64url"),
    redirectUri,
    returnTo: safeReturnTo(returnTo),
    silent,
    iat: now,
  };
}

// Scoped to the auth path: only the callback reads it.
export function transactionCookie(settings: SessionSettings, txn: Transaction): CookieDescriptor {
  return cookie(settings.cookies.transaction, encodeSigned(txn, settings.secret), settings.authPath, TRANSACTION_MAX_AGE_MS / 1000, settings.secure);
}

export function clearTransactionCookie(settings: SessionSettings): CookieDescriptor {
  return clearCookie(settings.cookies.transaction, settings.authPath, settings.secure);
}

// Null unless the signature holds, it's under 10 minutes old and every field has the right type.
export function decodeTransaction(raw: string | undefined, secret: string, now = Date.now()): Transaction | null {
  const t = decodeSigned(raw, secret) as Partial<Transaction> | null;
  if (!t || typeof t !== "object") return null;
  if (typeof t.iat !== "number" || now - t.iat > TRANSACTION_MAX_AGE_MS) return null;
  if (!isNonEmpty(t.state) || !isNonEmpty(t.nonce) || !isNonEmpty(t.verifier) || !isNonEmpty(t.redirectUri)) return null;
  if (t.returnTo !== null && typeof t.returnTo !== "string") return null;
  if (typeof t.silent !== "boolean") return null;

  return { state: t.state, nonce: t.nonce, verifier: t.verifier, redirectUri: t.redirectUri, returnTo: t.returnTo, silent: t.silent, iat: t.iat };
}

// PKCE S256.
export function codeChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

function isNonEmpty(v: unknown): v is string {
  return typeof v === "string" && v.length > 0;
}
