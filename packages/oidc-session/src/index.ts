// Rep login over OIDC plus the dashboard's own session. Framework-free: no next/* or express imports,
// cookies come back as descriptors. Middleware (Edge) imports "@kwikit/oidc-session/edge" instead.

export { oidcConfig, sessionSecret, DEFAULT_REP_DID_CLAIM, type OidcConfig } from "./config";
export { sessionSettings, DEFAULT_SESSION_MAX_AGE_MS, type SessionSettings, type SessionSettingsInput } from "./settings";
export { cookieNames, type CookieDescriptor, type CookieNames } from "./cookies";
export { memoryRevocations, redisRevocations, type RedisLike, type RevocationStore } from "./revocation";
export { OidcError, type FailureCode } from "./errors";
export { safeReturnTo } from "./returnTo";
export { transactionCookie, clearTransactionCookie } from "./transaction";
export { createSession, decodeSession, readSession, revokeSession, sessionCookie, idTokenCookie, clearSessionCookies, type ReadOptions, type Session } from "./session";
export { requireAuth, AuthRequiredError, type AuthContext } from "./requireAuth";
export { silentGuardCookie, clearSilentGuardCookie } from "./silent";
export { createDevSession, devLoginRepDid, devSessionsAllowed } from "./dev";
export { startLogin, completeLogin, logoutUrl, DEFAULT_RETURN_TO, type CallbackResult, type StartOptions } from "./flow";
export type { Identity } from "./claims";
