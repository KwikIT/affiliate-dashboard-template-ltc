---
name: integrate-wallet
description: Use when an affiliate dashboard needs a Wallet button (SSO into the rep's uWallet / NetFi portal), a wallet balance tile, or a wallet uuid ↔ RepDID mapping; when the Wallet link lands on the wrong account or shows "ShopifyGuest…"; or when a wallet SSO link shows up in logs.
---

# Integrate the wallet

## Why this exists

Brands on NetFi pay reps through **uWallet**. Each wallet holder has a **wallet uuid**; for reps, the
wallet should also carry their ByDesign **RepDID** (NetFi's `external_id`). The rep expects a
**Wallet** item in the dashboard that opens their wallet portal already signed in, and later a balance.

Signing in works with a **single-use link** (`https://<portal>/#/ssologin/<token>…`) minted server
side for one wallet. Whoever opens that link is in that wallet, so the link is a credential. Getting
this wrong means one rep lands in another rep's wallet, so the rules below are not optional.

Brands reach the wallet differently: AVA went through a gateway (ORDS, OAuth client credentials),
others call NetFi's issuer API directly (`@kwikit/netfi-wallet`). This package keeps the parts that
are the same everywhere (the flow, the normalisers, safe logging, the balance shape) and makes the
part that differs a **gateway** you pick per brand.

## Before you start: what to ask the client

| Question | Why it matters | Where it goes |
|---|---|---|
| **How is wallet SSO minted for this brand?** Directly on NetFi's issuer API, or through a gateway (ORDS or similar)? | Picks the gateway | NetFi → `netFiGateway` + `NETFI_WALLET_*` vars (see integrate-netfi-wallet). Gateway → `createHttpWalletGateway` + `WALLET_GATEWAY_*` vars |
| For a gateway: token URL, client id/secret, the SSO path, and whether it takes the **email or the RepDID** | The path template (`/uwallet/login/{email}`) | `WALLET_GATEWAY_SSO_PATH` |
| **The wallet portal origin(s)** per environment | Links pointing anywhere else are refused | `WALLET_PORTAL_ORIGINS` (gateway); NetFi uses `NETFI_WALLET_PORTAL_URL` |
| **Does the wallet know the rep's RepDID?** (is `external_id` exactly the RepDID?) | Without it, SSO falls back to email, and the portal can show a guest name (AVA: `ShopifyGuest…`) | Ask NetFi; fix upstream. Not something the dashboard can patch |
| **Can we map a wallet uuid back to a RepDID?** Which endpoint? | Needed for OBO attribution and SSO recovery | `WALLET_GATEWAY_REP_PATH` (`{uuid}`), or a brand `WalletLinkage`. NetFi's issuer API has none |
| **Is there a live balance (and product / qualifying credits)?** From NetFi, ByDesign or elsewhere? | Until there is, the tile stays hidden | A brand `BalanceSource`; default is "not available" |

Don't guess any of these for a brand. Leave the piece unwired (null gateway, default balance, no
linkage) and the UI degrades cleanly.

## Wire it into an app

```ts
// src/server/bff/wallet.ts — one service per server instance.
import { createWalletService, netFiGateway, netFiLinkage, createHttpWalletGateway, httpWalletGatewayConfig } from "@kwikit/wallet";

const netfi = netFiWallet();                                  // @kwikit/netfi-wallet client, or null
const http = httpWalletGatewayConfig();                        // null when WALLET_GATEWAY_* unset
const viaGateway = http ? createHttpWalletGateway(http) : null;   // is both a gateway and a linkage

export const wallet = createWalletService({
  gateway: viaGateway ?? (netfi ? netFiGateway(netfi) : null),
  linkage: viaGateway ?? (netfi ? netFiLinkage(netfi) : null),
  // balance: brandBalanceSource,                             // only when the client confirms a source
});
```

```ts
// GET /api/wallet/sso — the Wallet nav item. Identity from the session only.
const session = await getSession();
if (!session) return redirect("/login?next=/api/wallet/sso");
const repDid = resolveRepDid(session, scopeConfig());          // @kwikit/rep-scope: the one resolver
const result = await wallet.sso({ repDid, email: session.email });
switch (result.outcome) {
  case "redirect":       return noStore(NextResponse.redirect(result.url, 302));
  case "no_wallet":      return page(404, "No wallet found");
  case "not_configured": return page(503, "Your wallet isn't set up yet");
  case "error":          return page(502, "Wallet is unavailable");
}
```

```ts
// GET /api/wallet/status — whether to show the button / the balance tile. No upstream call.
return Response.json(wallet.status());                         // { sso, balance, walletForRep, repDidForWallet }

// GET /api/wallet/balance — only when status().balance is true.
return Response.json(await wallet.balance({ repDid, email: session.email }));   // BffError → errorResponse
```

- **Identity from the session, never the request.** No `?email=` or `?repDid=` on these routes. The
  wallet is `own` data in rep-scope terms: there is no "open another rep's wallet".
- **Linkage results are lookups, not permission.** After `repDidForWallet`, check the RepDID with
  `assertInScope` before showing or acting on it.
- Add `@kwikit/wallet` (and `@kwikit/netfi-wallet`) to `transpilePackages` in `next.config.ts`.

## Test it

- **Unit tests** (`npm test`): normalisers (all shapes, double-encoding, origins, ambiguous answers,
  redaction), the service (outcomes, no link or email in logs), the HTTP gateway against a local
  server (Basic token request, token reuse and expiry, one retry on 401, no SSO retry, 404 → no
  wallet, refused origins), the balance builder and the NetFi adapters.
- **By hand:** sign in, click **Wallet**. You should land signed in, on the right account (check the
  name shown in the portal). The log line is `wallet.sso` with `outcome` and `target` like
  `https://portal…/#/ssologin/…`, never the token.

## Gotchas

- **The link is a credential.** Send it only as a `Cache-Control: no-store` 302. Never log it (use
  `redactSsoUrl`), store it, cache it, or render it in a page.
- **Double-encoded answers:** AVA's gateway sometimes returned the link as JSON inside a JSON string.
  `extractSsoUrl` handles it; don't add your own `JSON.parse`.
- **`#/ssologin/<token>&refreshToken=…`** has an `&` with no `?`. That's what the portal expects.
  Don't "fix" it, and don't rebuild the link through `new URL().toString()`.
- **`iss: "moola-buisness"`** in NetFi tokens is misspelled upstream and load-bearing. It lives in
  `@kwikit/netfi-wallet`; don't copy AVA's vendor `uwallet.cjs` (dead code with real-looking uuids).
- **Wrong account in the portal (`ShopifyGuest…`):** the wallet isn't linked to the rep's RepDID
  upstream. Report it to the client/NetFi; don't work around it with email guesses.
- **Never show 0 when the balance source fails.** `balance()` throws; show "try again".
- **Not login's job.** Wallet lookups stay out of `oidc-session` (the AVA OIDC "wallet fallback" was dropped).
