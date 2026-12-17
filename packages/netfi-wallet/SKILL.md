---
name: integrate-netfi-wallet
description: Use when an affiliate dashboard needs a rep's NetFi / uWallet wallet uuid (for OBO links, wallet SSO or payouts), when NetFi's issuer API answers 401 or "invalid token", or when OBO recipients all show "No wallet on file".
---

# Integrate the NetFi wallet (uWallet)

## Why this exists

Brands on NetFi pay through uWallet. Each wallet holder has a **wallet uuid**, and for reps NetFi
stores the ByDesign RepDID as the holder's **`external_id`**. The dashboard needs the uuid wherever
NetFi or the store identifies a person by wallet. Today that's OBO: the theme stamps the recipient's
wallet uuid on the order and blocks checkout without it.

AVA got wallet uuids three ways: the IdP's `wallet_uuid` claim, the `uwallet.uuid` Shopify customer
metafield, and a Shopify gateway call. This package uses NetFi's own issuer API instead. One call,
keyed by RepDID, works for any rep, whether or not they have a Shopify customer or are signed in.

## Before you start: what to ask the client (or NetFi)

| Question | Why it matters | Where it goes |
|---|---|---|
| The issuer API host, API code and private key for each environment | Every call is signed with them | `NETFI_WALLET_*` env vars. AVA has the same values as `UWALLET_*` (see `.env.example`) |
| **Is a rep's `external_id` exactly their ByDesign RepDID?** NetFi's examples show `RD100` and "distributorId without a leading R" | `walletUuidForRep` only takes an exact match. A prefixed ID gives "no wallet" for everyone | Ask NetFi. If there's a prefix, add it in the app before calling |
| Is `/login/token` on the same host as `/api/admin/clients`? Postman splits them (`BaseUrl_ClientPortal` vs `BaseUrl_AutoDebit`); AVA used one URL | The ssologin link is built on the portal host | `NETFI_WALLET_PORTAL_URL`, only when they differ |
| Can NetFi look a client up **by wallet uuid** (uuid → `external_id`)? | OBO's Flow validation and order intake need wallet → RepDID. The collection only has lookup by email or external ID | Until then, the app's `resolveRecipientRepDid` hook has no NetFi source (AVA used ORDS) |

## Wire it into an app

```ts
// One client per server instance, so its cache is shared.
const config = netFiWalletConfig();                          // null when unset; throws on a bad key
const wallet = config ? createNetFiWalletClient(config) : null;

// OBO (see integrate-obo): the recipient's wallet, best effort.
lookupRecipient: async (member) => ({ walletUuid: await wallet.walletUuidForRep(member.repDid) }),

// GET /api/wallet/sso (the Wallet nav item): session values only, then a 302. See the template's route.
const url = await wallet.walletSsoUrl({ repDid: session.repDid, email: session.email });
return url ? redirect(url) : noWalletPage();                   // thrown → 502 page, never a guess
```

- **Wallet SSO:** `walletSsoUrl` only for the signed-in rep, with `repDid` and `email` from the
  session, never from the request. The returned link signs whoever opens it in to that wallet: send it
  as a `Cache-Control: no-store` redirect, and never log it, store it or put it in a page.
- **Scope:** the issuer key reads every wallet holder. Only look up RepDIDs the signed-in rep may
  see: themselves, or a downline member already checked by `authorizeObo`.
- **Errors:** `walletUuidForRep` throws BffErrors (`UPSTREAM_DENIED` for a bad key or API code,
  `UPSTREAM_*` for outages). Null means "NetFi has no single wallet for this RepDID". Don't treat a
  throw as null on paths that decide anything (validation, attribution).
- Add `@kwikit/netfi-wallet` to `transpilePackages` in `next.config.ts`.

## Test it

- **Unit tests** (`npm test`) cover:
  - the JWT, verified against the public key;
  - single-line PEM handling;
  - the request shape;
  - error mapping;
  - exact-match and ambiguous RepDIDs;
  - hit-only caching;
  - no bodies in logs;
  - SSO: the login-token request, no retry, RepDID then email fallback, no token without a wallet,
    the token never logged.
- **Sandbox:** set the three vars, sign in with the dev login, open Orders → Order on Behalf and pick
  someone. The "No wallet on file" warning should go away for reps who have a wallet. If every rep
  still shows it, check the `external_id` format with NetFi before anything else.
- **Wallet SSO:** signed in, click **Wallet** in the left nav (`/api/wallet/sso`). It should land
  signed in on the NetFi portal. The log shows `wallet.sso` with `outcome: redirect`, `no_wallet` or
  `error` (with a code), never the link.

## Gotchas

- **`iss` is `moola-buisness`**, misspelled on NetFi's side. Don't "fix" it.
- **Token lifetime:** NetFi rejects tokens that live over an hour. The package signs a fresh one per
  call, valid for 50 minutes.
- **Private key in env:** a PEM pasted on one line (with `\n` escapes, or newlines turned into spaces)
  is re-wrapped. A key that still doesn't parse throws at config time, without echoing the key.
- **Slow IPv6 DNS (every call +5 s):** the sandbox wallet host's AAAA lookup takes 5 s to answer
  (IPv4: a few ms), and Node waits for both, so each call takes ~5.7 s and the first Wallet click
  ~11 s. Seen locally (Nov 2026), not only on AKS, where AVA's resolver failed the lookup outright
  (`EAI_AGAIN`) and AVA forced IPv4. This package uses the default resolver. Ask NetFi to fix the AAAA
  record, or force IPv4 for this upstream.
- **Never log** response bodies, tokens or keys: bodies identify wallet holders.

## What this package does not do (yet)

- **Writes:** onboarding, profile edits, credits, payouts and refunds are all in the collection but
  aren't needed by any feature yet. Add them one method per endpoint when they are, and never retry them.
- **Client-authenticated** calls (balances, the rep's own transactions).
