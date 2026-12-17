# @kwikit/wallet

The dashboard's Wallet entry point, brand-agnostic: the rep clicks **Wallet** and lands signed in to
their wallet portal; later, a balance tile.

- **Gateways** (`WalletGateway`): mint a single-use sign-in link for the signed-in rep.
  - `netFiGateway(client)`: NetFi's issuer API, through `@kwikit/netfi-wallet` (not re-implemented here).
  - `createHttpWalletGateway(httpWalletGatewayConfig())`: an OAuth2 client-credentials HTTP gateway
    (AVA's shape) with hosts and paths as config: `WALLET_GATEWAY_URL`, `WALLET_GATEWAY_TOKEN_URL`,
    `WALLET_GATEWAY_CLIENT_ID`, `WALLET_GATEWAY_CLIENT_SECRET`, `WALLET_GATEWAY_SSO_PATH`
    (`{email}` or `{repDid}`), optional `WALLET_GATEWAY_REP_PATH` (`{uuid}`) and `WALLET_PORTAL_ORIGINS`.
    Token cached until expiry, one retry on 401, SSO never retried.
  - Or the brand's own: anything with `name` and `ssoUrl(identity)`.
- **Normalisers:** `extractSsoUrl` (plain, object, nested or double-encoded JSON; https and allowed
  origins only; the link is returned byte for byte), `extractRepDid` (tolerant key spellings, refuses
  ambiguous answers), `redactSsoUrl` (the only form of a link that may be logged).
- **Service** (`createWalletService`): `sso(identity)` → `redirect | no_wallet | not_configured | error`
  with a safe log line, `balance(identity)`, `status()` for the button, and the linkage lookups.
- **Balance:** `BalanceSource` interface. The default `unavailableBalanceSource` answers
  `{ available: false, reason: "not_configured" }`; `walletBalance()` builds a checked live answer
  (decimal strings, ISO currency, optional credits).
- **Linkage** (`WalletLinkage`): `walletForRep` and/or `repDidForWallet`, each optional.
  `netFiLinkage` gives RepDID → wallet; the HTTP gateway gives wallet → RepDID when `WALLET_GATEWAY_REP_PATH` is set.

No brand code: which gateway, balance source and linkage a brand uses is chosen in the app.
The skill is [integrate-wallet](SKILL.md). The AVA review is in [AVA-REVIEW.md](AVA-REVIEW.md).
