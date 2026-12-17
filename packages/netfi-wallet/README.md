# @kwikit/netfi-wallet

Client for NetFi's wallet platform (uWallet), issuer API only.

- **Issuer token** (`signIssuerToken`): the RS512 JWT NetFi expects (`sub` = issuer API code,
  `iss` = `moola-buisness`, 50-minute lifetime), sent as `Authorization: Token <jwt>`. Uses
  `node:crypto` only; no JWT library.
- **Client lookup** (`findClients`): `POST /api/admin/clients` by email or external ID.
- **RepDID → wallet uuid** (`walletUuidForRep`): exact `external_id` match only. Hits are cached for
  an hour, misses aren't. It returns null for no wallet or an ambiguous answer, and throws when NetFi
  can't answer.
- **Wallet SSO** (`walletSsoUrl`, `ssoLoginUrl`): AVA's `GET /wallet/sso`. Finds the signed-in rep's
  wallet (RepDID, else exact email), mints a login token (`POST /login/token`, never retried) and
  returns the single-use `/#/ssologin/<token>` link. The link is a credential: never cached or logged.
- **Config** (`netFiWalletConfig`): `NETFI_WALLET_API_URL`, `NETFI_WALLET_ISSUER_API_CODE`,
  `NETFI_WALLET_ISSUER_PRIVATE_KEY`, and optionally `NETFI_WALLET_PORTAL_URL` (defaults to the API URL).
  It accepts a PEM pasted on one line.

Framework-free, and brand-agnostic (any brand on NetFi). The skill is [integrate-netfi-wallet](SKILL.md).
The AVA review is in [AVA-REVIEW.md](AVA-REVIEW.md).
