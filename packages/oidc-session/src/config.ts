// OIDC relying-party settings, read from env vars.
// Deployed: the hosting provider's environment variables. Locally: .env.local.
//
// Each getter returns null when unconfigured, so callers can report "not configured"
// instead of crashing. CI builds with no env vars.

type Env = Record<string, string | undefined>;
type Claims = Record<string, unknown>;

export interface OidcConfig {
  discoveryUrl: string;
  clientId: string;
  clientSecret: string;
  // Pinned in production. Null only outside production, where the route derives it from the request.
  redirectUri: string | null;
  // Same rule as redirectUri: required in production, derived from the request elsewhere.
  postLogoutRedirectUri: string | null;
  // Accepted ID-token audiences in addition to the client id, never instead of it (see the 2026-08-13 audience outage).
  extraAudiences: string[];
  // The claim that carries the RepDID. Never "sub" (oidcConfig refuses it).
  repDidClaim: string;
  // Brand hook, set in code rather than env: called only when the RepDID claim is missing, e.g. to look the
  // rep up by email. Return null to reject the login. A result equal to the token's sub is rejected too.
  resolveRepDidFromClaims?: (claims: Claims) => Promise<string | null> | string | null;
  scopes: string;
}

export const DEFAULT_SCOPES = "openid profile email";
export const DEFAULT_REP_DID_CLAIM = "external_id";

export function oidcConfig(env: Env = process.env): OidcConfig | null {
  const discoveryUrl = env.OIDC_DISCOVERY_URL || discoveryFromIssuer(env.OIDC_ISSUER);
  const clientId = env.OIDC_CLIENT_ID;
  const clientSecret = env.OIDC_CLIENT_SECRET;
  if (!discoveryUrl || !clientId || !clientSecret) return null;

  // Building these from Host / X-Forwarded-Host would let a spoofed header choose where the code goes.
  // Preview deployments with NODE_ENV=production need their own registered URIs, or they can't sign in.
  const production = env.NODE_ENV === "production";
  const redirectUri = env.OIDC_REDIRECT_URI || null;
  const postLogoutRedirectUri = env.OIDC_POST_LOGOUT_REDIRECT_URI || null;
  if (production && (!redirectUri || !postLogoutRedirectUri)) return null;

  const repDidClaim = env.OIDC_CLAIM_REP_DID || DEFAULT_REP_DID_CLAIM;
  if (repDidClaim === "sub") throw new Error("OIDC_CLAIM_REP_DID can't be sub: sub is the IdP's user id, not the RepDID");

  return {
    discoveryUrl: requireHttps("OIDC discovery URL", discoveryUrl),
    clientId,
    clientSecret,
    redirectUri: redirectUri && requireHttps("OIDC redirect URI", redirectUri),
    postLogoutRedirectUri: postLogoutRedirectUri && requireHttps("OIDC post-logout redirect URI", postLogoutRedirectUri),
    extraAudiences: (env.OIDC_EXTRA_AUDIENCE ?? "").split(",").map((a) => a.trim()).filter(Boolean),
    repDidClaim,
    scopes: DEFAULT_SCOPES,
  };
}

// Signs the session and transaction cookies. There is no default: unset means no sessions at all.
export function sessionSecret(env: Env = process.env): string | null {
  return env.SESSION_SECRET || null;
}

function discoveryFromIssuer(issuer: string | undefined): string | null {
  return issuer ? `${issuer.replace(/\/+$/, "")}/.well-known/openid-configuration` : null;
}

// Secrets and codes must never travel over plain http. Localhost is allowed for local IdPs and tests.
function requireHttps(name: string, value: string): string {
  const url = new URL(value);
  const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !isLocal) throw new Error(`${name} must use https`);

  return value;
}
