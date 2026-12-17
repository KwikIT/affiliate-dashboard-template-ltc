import { createHmac, timingSafeEqual } from "node:crypto";

// "<base64url JSON>.<base64url HMAC-SHA256>": the format of the session and transaction cookies.
// Middleware gates on this shape (SIGNED_VALUE_PATTERN in cookies.ts), so keep both halves base64url.

export function encodeSigned(value: unknown, secret: string): string {
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

// The parsed JSON when the signature matches, else null. Callers still validate the shape.
export function decodeSigned(token: string | undefined, secret: string): unknown {
  if (!token || !secret) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const actual = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(payload, secret));
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}
