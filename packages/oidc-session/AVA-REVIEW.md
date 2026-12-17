# AVA review: OIDC login and session

What we did with each piece of AVA's login when building `@kwikit/oidc-session`.
Reviewed: `newulife/AVA-Affiliate-Dashboard`, `main` @ `9c94da0`.

Verdicts: **reused** (logic carried over, possibly cleaned up), **superseded** (we do it differently, reason
given), **brand repo** (brand-specific, so it belongs in the brand's own code), **left behind** (not carried over).

## Relying party: `server/src/lib/oidc.js`, `routes/ssoAuth.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| Discovery with a 1 h cache, JWKS via `jose` `createRemoteJWKSet` | reused | `provider.ts` `getDiscovery`. Also validates that the required discovery fields are present |
| Transaction cookie `nul_oidc_txn` (state, nonce, PKCE verifier, return_to, `silent`), HMAC-signed, 10 min | reused | `transaction.ts`. Name derived from the session cookie name; every field type-checked on read |
| PKCE S256, authorization URL, `prompt=none` option | reused | `buildAuthorizationUrl` |
| Code exchange (`client_secret_post` + verifier), ID-token verification (iss, aud, exp, nonce) | reused | `exchangeCode` / `verifyIdToken`. Failures carry claim-free details (`expectedAud` / `receivedAud`) |
| `NUL_EXPECTED_AUD` workaround | superseded | Audience is first-class config: `extraAudiences` (`OIDC_EXTRA_AUDIENCE`, comma-separated), always *in addition to* the client id |
| Silent SSO route + `nul_silent_failed` guard cookie (not httpOnly, the SPA reads it) | reused | `startLogin({ silent })`, `silentGuardCookie`. httpOnly here, because the middleware reads it server-side |
| Callback failure codes `provider \| session \| verify \| provisioning \| config` | reused + extended | `FailureCode` adds `no_rep` (token without a RepDID) |
| `safeReturnTo` | reused | `returnTo.ts`, same rules (plus DEL), run at login start and again on the callback |
| `buildEndSessionUrl` with local fallback | reused | `logoutUrl` |
| `resolveIdentity`: RepDID from `external_id`, never `sub` | reused | `claims.ts`. Claim name configurable; `sub` refused as the claim name; brand fallback via `resolveRepDidFromClaims` (a result equal to `sub` is rejected) |
| Wallet uuid claim (falls back to `sub`) | left behind | Not needed for a rep identity. A brand that needs it reads it in its own code |
| Shopify customer-tags claim, HKCM/China flag heuristic | left behind | Brand-specific guesswork |
| `storeClaims` / `getStoredClaims` (raw claims and ID token in Redis for diagnostics and id_token_hint) | superseded | The ID token is kept in an httpOnly cookie scoped to `/api/auth` for id_token_hint; diagnostics come from the claim-names-only failure logs |

## Session: `server/src/lib/session.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| HMAC-signed cookie, 12 h, `jti` per session | reused | `session.ts`. TTL and name configurable via `sessionSettings` |
| `ava_session` cookie name | left behind | `cookieName` setting, per brand |
| Revocation `rev:<jti>` in shared state with the remaining TTL, fail-open on read | reused | `revocation.ts` + `readSession` / `revokeSession`. The store is an interface (`RevocationStore`); `redisRevocations` takes any ioredis-shaped client |
| `sharedState.js` (ioredis, key prefix, locks, rate limit) | superseded | Only revocation is needed here; the app passes a Redis client and prefix |
| `sessionUserId` with the `manual:` key prefix | left behind | A legacy DB key format. The session exposes `repDid` directly |
| Session fields `walletUuid`, `tags`, `hkcm` | left behind | The session carries `repDid`, email and name only |

## Guard: `server/src/middlewares/requireAuth.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| Three-way arbitration: Clerk admin, then email-bridge session, then SSO session | left behind | Deliberately not carried over. `requireAuth` has exactly one identity source, the session cookie |
| Clerk (`getAuth`), the email login bridge (`tryEmailRepAutoBridge`) | left behind | Separate login systems |
| `req.userId` / `req.sessionUser` | superseded | `requireAuth` returns `{ repDid, sessionUser }`, or throws `AuthRequiredError` |
| ORDS wallet → rep fallback | left behind | If a brand needs a fallback, it goes in `resolveRepDidFromClaims` |

## Tests

AVA's `oidc.resolveIdentity.test.js`, `session.manual-rejection.test.js` and `ssoAuth.walletFallback.test.js`
cover AVA-specific behaviour (wallet fallback, `manual:` cookies). Their generic cases are covered in
`src/__tests__/`: claims, session (including revocation), provider (wrong iss, aud and nonce, wrong key,
unsigned token) and flow (every failure code, the resolver, silent SSO, and a full round trip against a local IdP).
