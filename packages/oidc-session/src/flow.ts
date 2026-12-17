import { claimString, resolveIdentity, type Claims } from "./claims";
import type { OidcConfig } from "./config";
import { OidcError, type FailureCode } from "./errors";
import { buildAuthorizationUrl, buildEndSessionUrl, exchangeCode, getDiscovery } from "./provider";
import { safeReturnTo } from "./returnTo";
import { createSession, type Session } from "./session";
import type { SessionSettings } from "./settings";
import { createTransaction, decodeTransaction, type Transaction } from "./transaction";

// The three steps of rep login, as plain functions. The framework layer turns the results
// into redirects and cookies; nothing here touches a request or response object.

export const DEFAULT_RETURN_TO = "/dashboard";

export interface StartOptions {
  // prompt=none: sign in with the IdP's existing session, without showing it. Only for anonymous page
  // views; check the silent guard cookie first (silent.ts).
  silent?: boolean;
  now?: number;
}

// Login start: a new transaction (for the cookie) and the IdP URL to redirect to.
export async function startLogin(config: OidcConfig, redirectUri: string, returnTo: unknown, { silent = false, now = Date.now() }: StartOptions = {}): Promise<{ url: string; transaction: Transaction }> {
  const discovery = await getDiscovery(config, now);
  const transaction = createTransaction(redirectUri, returnTo, { now, silent });
  return { url: buildAuthorizationUrl(discovery, config, transaction, { promptNone: silent }), transaction };
}

export type CallbackResult =
  | { ok: true; session: Session; idToken: string; returnTo: string; redirectUri: string }
  // reason and detail are for logs only; code is what goes in the URL.
  // silent: a prompt=none attempt failed. Set the silent guard and show the login page without an error.
  | { ok: false; code: FailureCode; reason: string; detail: Record<string, unknown>; silent: boolean; returnTo: string | null };

// Callback: transaction cookie, state, code exchange, ID-token verification, claims → session.
// Never logs or returns the code, tokens or claim values in a failure.
export async function completeLogin(config: OidcConfig, settings: Pick<SessionSettings, "secret">, params: URLSearchParams, transactionCookie: string | undefined, now = Date.now()): Promise<CallbackResult> {
  // Usually cookies: login started on another host (www vs bare, a preview URL), or it took over 10 minutes.
  const txn = decodeTransaction(transactionCookie, settings.secret, now);
  const fail = (code: FailureCode, reason: string, detail: Record<string, unknown> = {}): CallbackResult =>
    ({ ok: false, code, reason, detail, silent: txn?.silent ?? false, returnTo: safeReturnTo(txn?.returnTo) });

  // The IdP's error code is a fixed vocabulary (login_required, access_denied, ...); its description is free text, so it's dropped.
  const providerError = params.get("error");
  if (providerError) return fail("provider", "IdP returned an error", { providerError: providerError.slice(0, 64) });

  if (!txn) return fail("session", transactionCookie ? "transaction cookie invalid or expired" : "transaction cookie missing");
  if (params.get("state") !== txn.state) return fail("session", "state mismatch");
  const code = params.get("code");
  if (!code) return fail("session", "missing code");

  let claims: Claims;
  let idToken: string;
  try {
    const discovery = await getDiscovery(config, now);
    ({ claims, idToken } = await exchangeCode(discovery, config, code, txn));
  } catch (err) {
    if (err instanceof OidcError) return fail("verify", err.message, err.detail);
    return fail("verify", "token exchange failed", { cause: err instanceof Error ? err.name : "unknown" });
  }

  try {
    const identity = resolveIdentity(claims, config);
    const repDid = identity.repDid ?? (config.resolveRepDidFromClaims ? claimValue(await config.resolveRepDidFromClaims(claims)) : null);
    // No RepDID means no session: there is no anonymous or degraded login. Only claim names are logged, never values.
    if (!repDid) return fail("no_rep", "ID token has no RepDID", { repDidClaim: config.repDidClaim, resolver: !!config.resolveRepDidFromClaims, claimKeys: Object.keys(claims).sort() });
    if (repDid === claimString(claims, "sub")) return fail("no_rep", "RepDID equals sub", { repDidClaim: config.repDidClaim });

    return {
      ok: true,
      session: createSession({ ...identity, repDid }, now),
      idToken,
      // Re-validated even though the cookie is signed: defense in depth.
      returnTo: safeReturnTo(txn.returnTo) ?? DEFAULT_RETURN_TO,
      redirectUri: txn.redirectUri,
    };
  } catch (err) {
    return fail("provisioning", "session could not be built", { cause: err instanceof Error ? err.name : "unknown" });
  }
}

// Logout: the IdP's end-session URL. Falls back to postLogoutRedirectUri when discovery fails or
// the IdP has no end_session_endpoint, so logout always completes locally.
export async function logoutUrl(config: OidcConfig, postLogoutRedirectUri: string, idTokenHint: string | null): Promise<{ url: string; fallback: FailureCode | null }> {
  try {
    const discovery = await getDiscovery(config);
    const url = buildEndSessionUrl(discovery, config.clientId, postLogoutRedirectUri, idTokenHint);
    return url ? { url, fallback: null } : { url: postLogoutRedirectUri, fallback: "config" };
  } catch {
    return { url: postLogoutRedirectUri, fallback: "provider" };
  }
}

// The resolver's answer, cleaned the same way as a claim.
function claimValue(value: unknown): string | null {
  return claimString({ value }, "value");
}
