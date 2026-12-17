import { createRemoteJWKSet, decodeJwt, errors as joseErrors, jwtVerify, type JWTPayload } from "jose";
import type { OidcConfig } from "./config";
import { OidcError } from "./errors";
import { codeChallenge, type Transaction } from "./transaction";

// Talking to the IdP: discovery, authorization URL, code exchange, ID-token verification, end-session URL.
// Every endpoint comes from the discovery document; none are hard-coded.

export interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
}

const DISCOVERY_TTL_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;
// Tolerates small clock drift between the IdP and the server when checking exp / nbf.
const CLOCK_TOLERANCE_S = 60;

// Per-instance caches on purpose: public, re-fetchable metadata and keys.
const discoveryCache = new Map<string, { doc: Discovery; fetchedAt: number }>();
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export function clearProviderCaches() {
  discoveryCache.clear();
  jwksCache.clear();
}

export async function getDiscovery(config: Pick<OidcConfig, "discoveryUrl">, now = Date.now()): Promise<Discovery> {
  const cached = discoveryCache.get(config.discoveryUrl);
  if (cached && now - cached.fetchedAt < DISCOVERY_TTL_MS) return cached.doc;

  let res: Response;
  try {
    res = await fetch(config.discoveryUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { accept: "application/json" } });
  } catch (err) {
    throw new OidcError("provider", "OIDC discovery unreachable", { cause: errorName(err) });
  }
  if (!res.ok) throw new OidcError("provider", "OIDC discovery failed", { status: res.status });
  const doc = ((await res.json().catch(() => null)) ?? {}) as Partial<Discovery>;
  const required = ["issuer", "authorization_endpoint", "token_endpoint", "jwks_uri"] as const;
  const missing = required.filter((k) => typeof doc[k] !== "string" || !doc[k]);
  if (missing.length) throw new OidcError("provider", "OIDC discovery document is incomplete", { missing });

  discoveryCache.set(config.discoveryUrl, { doc: doc as Discovery, fetchedAt: now });
  return doc as Discovery;
}

// Interactive by default. promptNone is for silent SSO.
export function buildAuthorizationUrl(discovery: Discovery, config: Pick<OidcConfig, "clientId" | "scopes">, txn: Transaction, opts: { promptNone?: boolean } = {}): string {
  const url = new URL(discovery.authorization_endpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", txn.redirectUri);
  url.searchParams.set("scope", config.scopes);
  url.searchParams.set("state", txn.state);
  url.searchParams.set("nonce", txn.nonce);
  url.searchParams.set("code_challenge", codeChallenge(txn.verifier));
  url.searchParams.set("code_challenge_method", "S256");
  if (opts.promptNone) url.searchParams.set("prompt", "none");
  return url.toString();
}

// Exchanges the code (client_secret_post + PKCE verifier) and verifies the ID token.
// Throws OidcError("verify") on any failure.
export async function exchangeCode(discovery: Discovery, config: OidcConfig, code: string, txn: Transaction): Promise<{ claims: JWTPayload; idToken: string }> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: txn.redirectUri,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code_verifier: txn.verifier,
  });

  let res: Response;
  try {
    res = await fetch(discovery.token_endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    throw new OidcError("verify", "Token endpoint unreachable", { cause: errorName(err) });
  }
  // The body may echo credentials, so only the status is kept.
  if (!res.ok) throw new OidcError("verify", "Token exchange failed", { status: res.status });
  const tokens = (await res.json().catch(() => null)) as { id_token?: unknown } | null;
  if (typeof tokens?.id_token !== "string" || !tokens.id_token) throw new OidcError("verify", "Token response has no id_token");

  const claims = await verifyIdToken(discovery, config, tokens.id_token, txn.nonce);
  return { claims, idToken: tokens.id_token };
}

// Signature (JWKS), iss, aud, exp and nonce. A token without a nonce is rejected.
export async function verifyIdToken(discovery: Discovery, config: Pick<OidcConfig, "clientId" | "extraAudiences">, idToken: string, nonce: string): Promise<JWTPayload> {
  // The client id is always accepted; extra audiences add to it and never replace it.
  const audience = [...new Set([config.clientId, ...config.extraAudiences])];

  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(idToken, jwks(discovery.jwks_uri), {
      issuer: discovery.issuer,
      audience,
      requiredClaims: ["exp"],
      clockTolerance: CLOCK_TOLERANCE_S,
    }));
  } catch (err) {
    // Report the aud we got, so an audience mismatch is a config change, not a debugging session.
    throw new OidcError("verify", "ID token verification failed", {
      failure: err instanceof joseErrors.JOSEError ? err.code : errorName(err),
      claim: err instanceof joseErrors.JWTClaimValidationFailed ? err.claim : undefined,
      expectedAud: audience,
      receivedAud: receivedAudience(idToken),
    });
  }

  if (typeof payload.nonce !== "string" || payload.nonce !== nonce) {
    throw new OidcError("verify", "ID token nonce missing or mismatched", { failure: "nonce" });
  }
  return payload;
}

// The IdP's end-session URL, or null when it has none (the caller then goes straight to postLogoutRedirectUri).
export function buildEndSessionUrl(discovery: Discovery, clientId: string, postLogoutRedirectUri: string, idTokenHint: string | null): string | null {
  if (!discovery.end_session_endpoint) return null;
  const url = new URL(discovery.end_session_endpoint);
  url.searchParams.set("post_logout_redirect_uri", postLogoutRedirectUri);
  url.searchParams.set("client_id", clientId);
  if (idTokenHint) url.searchParams.set("id_token_hint", idTokenHint);
  return url.toString();
}

function jwks(uri: string) {
  let set = jwksCache.get(uri);
  if (!set) {
    set = createRemoteJWKSet(new URL(uri));
    jwksCache.set(uri, set);
  }
  return set;
}

function receivedAudience(idToken: string): unknown {
  try {
    return decodeJwt(idToken).aud ?? null;
  } catch {
    return null;
  }
}

function errorName(err: unknown): string {
  return err instanceof Error ? err.name : "unknown";
}
