// Login failure categories. They go in the /login?error=sso_failed&reason=<code> URL, so they
// carry no claims, and support can triage from a screenshot:
//   provider      the IdP answered with an error, or couldn't be reached at login start
//   session       transaction cookie missing, expired or tampered, or state mismatch
//   verify        code exchange or ID-token verification failed
//   provisioning  a verified token but the session couldn't be built
//   config        SSO isn't configured
//   no_rep        the token carries no RepDID
export type FailureCode = "provider" | "session" | "verify" | "provisioning" | "config" | "no_rep";

export class OidcError extends Error {
  constructor(
    readonly code: FailureCode,
    message: string,
    // Safe to log: status codes, claim names, audiences. Never tokens, codes or claim values.
    readonly detail: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "OidcError";
  }
}
