# @kwikit/oidc-session

Rep login for affiliate dashboards: an OIDC relying party plus a session the dashboard owns.

- **Relying party** (`startLogin`, `completeLogin`, `logoutUrl`): discovery, PKCE S256, a signed transaction
  cookie, authorization URL, code exchange, `jose` JWKS verification (`iss`, `aud`, `exp`, `nonce`) and the end-session URL.
  `startLogin(…, { silent: true })` sends `prompt=none`, and the silent guard cookie stops redirect loops.
- **Session** (`sessionSettings`, `createSession`, `readSession`, `revokeSession`, `requireAuth`): an HMAC-signed
  httpOnly cookie. Name, TTL and revocation store are configurable. Revocation is by `jti`, in Redis
  (`redisRevocations`) or in memory (`memoryRevocations`, dev and tests).
- **Identity**: the RepDID comes from one configured claim (default `external_id`) and **never** from `sub`. A login
  without it is rejected. Brands can add a fallback with `OidcConfig.resolveRepDidFromClaims`.
- **Edge entry** (`@kwikit/oidc-session/edge`): cookie names and the signed-value shape, for middleware.

Framework-free: no `next/*` imports, and cookies come back as descriptors. The skill is [integrate-login](SKILL.md).
The AVA review is in [AVA-REVIEW.md](AVA-REVIEW.md).
