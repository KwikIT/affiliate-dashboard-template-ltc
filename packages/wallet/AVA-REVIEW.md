# AVA review: wallet (SSO, linkage, balance)

What we did with each piece of AVA's wallet logic when building `@kwikit/wallet`.

Sources: the LTC-3318 brief (Kwik doc "AVA Balance → Developer Docs → 11. Dashboard — ORDS, Wallet and
Integrations") and the earlier `@kwikit/netfi-wallet` review of `newulife/AVA-Affiliate-Dashboard`
`main` @ `9c94da0` ([netfi-wallet/AVA-REVIEW.md](../netfi-wallet/AVA-REVIEW.md)). AVA's source was not
re-read for this package.

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `GET /api/wallet/sso`: email from the session, gateway login call, 302 | reused, generalised | `createWalletService().sso()` + a gateway. Identity (RepDID and email) only from the session |
| ORDS as gateway (OAuth client_credentials, 1 h token cached, retry once on 401) | reused, generalised | `createHttpWalletGateway`: same token handling, hosts and paths as config, nothing named after ORDS |
| ORDS `GET …/uwallet/login/{email}` | reused as config | `WALLET_GATEWAY_SSO_PATH=/uwallet/login/{email}` (or `{repDid}`) |
| `extractSsoUrl` (plain or double-JSON-encoded) | reused, hardened | `extractSsoUrl`: more shapes, https only, optional portal-origin allow-list, ambiguous answers refused, string returned unchanged |
| `#/ssologin/<token>&refreshToken=…` fragment | kept as is | Never rebuilt or "fixed"; tested |
| Logging only origin and path prefix of the link | reused | `redactSsoUrl`, used by the service's `wallet.sso` log line |
| `GET /api/wallet/status` (secrets set?) | reused | `status()`: gateway, balance and linkage flags, config only |
| ORDS `GET …/uwallet/rep/{uuid}` + `extractRepDid` (several key spellings) | reused, hardened | `WALLET_GATEWAY_REP_PATH` + `extractRepDid`: case/underscore-insensitive keys, RepDID shape check, two different ids → null |
| NetFi direct SSO (`getWalletSsoUrlDirect`) | superseded | Already in `@kwikit/netfi-wallet`; wrapped by `netFiGateway`, not duplicated |
| Vendor `uwallet.cjs` | confirmed dead, not copied | Nothing imported it; it embeds real-looking uuids |
| ORDS wallet fallback in AVA's OIDC code | left behind | Dropped from `oidc-session`; wallet logic lives here |
| Earnings / balance page | mock in AVA | `BalanceSource` interface + `unavailableBalanceSource`; no live source exists yet |
| Account linkage showing `ShopifyGuest…` (AVA F18) | open, upstream | Documented in the skill as a client question; not patched in code |
