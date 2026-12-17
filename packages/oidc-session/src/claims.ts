import type { OidcConfig } from "./config";

// ID-token claims → identity. The only place claim mapping lives.
//
// - RepDID (the rep's id in the commission engine) comes from the configured claim (default external_id).
//   It is opaque: no number parsing, prefix stripping or case changes; only surrounding whitespace is trimmed.
//   It NEVER falls back to sub: sub is the IdP's own user id, and sending it to the back end as a rep id is wrong.
//   A brand that needs a fallback sets OidcConfig.resolveRepDidFromClaims (see flow.ts).

export interface Identity {
  repDid: string | null;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
}

export type Claims = Record<string, unknown>;

export function resolveIdentity(claims: Claims, config: Pick<OidcConfig, "repDidClaim">): Identity {
  return {
    repDid: claimString(claims, config.repDidClaim),
    email: claimString(claims, "email"),
    ...resolveName(claims),
  };
}

export function resolveName(claims: Claims): { firstName: string | null; lastName: string | null } {
  const firstName = claimString(claims, "given_name");
  const lastName = claimString(claims, "family_name");
  if (firstName || lastName) return { firstName, lastName };

  const parts = claimString(claims, "name")?.split(/\s+/) ?? [];
  return { firstName: parts[0] ?? null, lastName: parts.length > 1 ? parts.slice(1).join(" ") : null };
}

// Strings (trimmed, non-empty) and finite numbers as their string form; anything else is null.
export function claimString(claims: Claims, key: string): string | null {
  const value = claims[key];
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}
