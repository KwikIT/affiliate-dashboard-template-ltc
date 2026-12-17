# AVA review: NetFi wallet (uWallet)

What we did with each piece of AVA's wallet code when building `@kwikit/netfi-wallet`.

Reviewed: `newulife/AVA-Affiliate-Dashboard`, `main` @ `9c94da0`, plus the "NetFi Wallet - External"
Postman collection.

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `uwalletDirect.js` `signIssuerToken` (jose, RS512, `moola-buisness`, 3000 s) | reused | `signIssuerToken`, on `node:crypto` (no `jose` dependency). Same claims and lifetime |
| `normalizePem` | reused | `normalizePem`. A bad key now throws without the parser's message, which can quote key material |
| `issuerPost` (status mapping, `Token` header, 15 s timeout) | reused | The client's `post`, on bff-core's `request` (timeouts, retries, logs without bodies). Lookups are retried |
| `pickClientUuid`: exact email match, else **the first client** | superseded | `walletUuidForRep` matches `external_id` exactly and never falls back to the first row. Two wallets for one RepDID give null and a log line |
| Lookup by email (`lookupWalletUuidByEmail`) | reused, generalised | `findClients({ email })`. RepDID lookup is preferred: emails change and aren't unique across stores |
| `getWalletSsoUrlDirect` (`/login/token`, ssologin URL) | reused | `ssoLoginUrl` and `walletSsoUrl`. The wallet is found by RepDID first, then by exact email (AVA: session uuid, else email, else the first client). Minting is never retried. Optional `NETFI_WALLET_PORTAL_URL` for when the portal host differs, as in the Postman collection |
| `routes/wallet.js` `GET /wallet/sso` (session email, 302, "unavailable" HTML pages, URL never logged) | reused | The template's `src/app/api/wallet/sso/route.ts`, plus a "no wallet" page (AVA showed the generic error for that). Logs the outcome, never the link or the email |
| `GET /wallet/status` ("configured?" for the button) | left behind | The route answers 503 with a page when unset. Add it if a UI needs to hide the button |
| `ipv4Agent` (forced IPv4 DNS on AKS) | left behind | Specific to AVA's cluster. Documented as a gotcha |
| `WALLET_SSO_PROVIDER` switch between ORDS and direct | left behind | The template has no ORDS. NetFi is called directly |
| `uwalletGateway.js` (Shopify customer id → uuid, Bearer token) | left behind | Needs the Shopify customer first. RepDID → uuid via `/api/admin/clients` needs nothing else |
| `uwallet.uuid` Shopify customer metafield | brand repo | A brand may read it in its own `lookupRecipient` if it already has the customer |
| `ords.js` `ordsLookupRepByWalletUuid` (uuid → RepDID) | brand repo / open | ORDS is NewULife-specific. NetFi's collection has no lookup by uuid; asked in the skill |
| OIDC `wallet_uuid` claim, falling back to `sub` | left behind | The login package never reads wallets (scope rule). The payer's uuid is looked up by RepDID instead |
