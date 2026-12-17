---
name: integrate-login
description: Use when an affiliate dashboard needs reps to sign in through the client's identity provider (OIDC), when registering a dashboard with a new IdP, when login fails with /login?error=sso_failed&reason=…, when setting up silent SSO or logout, or when deciding where the signed-in rep's RepDID comes from.
---

# Integrate login

## Why this exists

Reps sign in with the account they already have at the client (NewULife SSO run by NetFi, NUL OIDC for
AVA). The dashboard has to turn that sign-in into one trusted fact: **which RepDID is this**. Every
back-end query is then scoped by that RepDID (see `integrate-bydesign`: the back-end account can read every rep).

`@kwikit/oidc-session` does that with the standard authorization-code flow: discovery, PKCE S256, a signed
transaction cookie, code exchange, and ID-token verification against the IdP's JWKS (signature, `iss`,
`aud`, `exp`, `nonce`). It then issues **our own session**.

### Why the session is ours, not the IdP's

- **The IdP knows a person; we need a rep.** The session holds only the verified RepDID and display
  fields. Nothing downstream ever reads IdP tokens.
- **We control its lifetime.** Default 12 hours, set per app. It doesn't depend on the IdP's token lifetimes or
  refresh rules.
- **Logout works even if the IdP is down.** `revokeSession` records the session id (`jti`) in Redis until
  expiry, so a copied cookie stops working at once. Then we redirect to the IdP's end-session
  endpoint, if it has one.
- **One identity source.** The session cookie is the only way in. No second login system, and no
  fallback identity such as an email bridge or a lookup by IdP user id.

## Before you start: what to collect from the client

Ask the client (or whoever runs the IdP; for NEWU, confirm who at NetFi owns client registrations).
You need one set **per environment**, because sandbox and production IdPs differ:

| Value | Env var | Notes |
|---|---|---|
| Issuer URL | `OIDC_ISSUER` | Or the full `OIDC_DISCOVERY_URL` if discovery isn't at `<issuer>/.well-known/openid-configuration` |
| Client ID | `OIDC_CLIENT_ID` | A **confidential** client registered for this dashboard |
| Client secret | `OIDC_CLIENT_SECRET` | Server-side only. Sent as `client_secret_post` |
| Expected audience | `OIDC_EXTRA_AUDIENCE` | Only if ID tokens carry an `aud` other than the client id. The client id is always accepted |
| RepDID claim name | `OIDC_CLAIM_REP_DID` | Default `external_id`. **Get in writing** which claim carries the RepDID, and check that it's the back end's rep id. Never `sub` |
| `prompt=none` supported? | `OIDC_SILENT_SSO=1` | Only turn silent SSO on once they say yes |
| `end_session_endpoint`? | | Read from discovery. Without it, logout is local only |

And give them, for registration:

- **Redirect URI:** `https://<host>/api/auth/callback`. It must match exactly: scheme, host (www vs bare) and path, with no
  trailing slash. Register one per environment, and one per stable preview host if previews must sign in.
- **Post-logout redirect URI:** `https://<host>/login?signedout=1`
- Grant: authorization code with PKCE (S256). Scopes: `openid profile email`.

Ours, not theirs: `SESSION_SECRET` (`openssl rand -base64 32`; rotating it signs everyone out), and
`REDIS_URL` for revocations.

## Wire it into a Next app

This template already has it wired. In another repo, copy these files and change the brand bits:

| File | What it does |
|---|---|
| `src/lib/authCookies.ts` | The brand's cookie name (`nul_session`). Edge-safe, so middleware can read it too |
| `src/server/authSettings.ts` | `sessionSettings({ secret, cookieName, revocations })`, Redis via `REDIS_URL` |
| `src/lib/auth.ts` | `getSession()` (null or session) and `requireAuth()` (`{ repDid, sessionUser }` or a redirect to /login) |
| `src/app/api/auth/{login,callback,silent,logout,dev-login}/route.ts` | Thin Next glue around `startLogin` / `completeLogin` / `logoutUrl` |
| `src/middleware.ts` | Routes on cookie presence only (Next only loads it from `src/` when the app lives there). Sends anonymous page views to `/login`, or to `/api/auth/silent` |
| `src/app/login/page.tsx` | Button and failure messages, one per `reason` code |

Add `@kwikit/oidc-session` to `transpilePackages` in `next.config.ts`. In a page:

```ts
const { repDid } = await requireAuth();       // redirects to /login when there's no valid session
const data = await loadRankProgress(repDid);  // every back-end query scoped by the session's RepDID
```

The middleware check **does not grant access**: it only looks at cookie shape. Every page, route handler
and server action that returns rep data must call `getSession()` or `requireAuth()`.

Other frameworks: the package has no `next/*` imports. Cookies come back as plain descriptors
(`{ name, value, httpOnly, secure, sameSite, path, maxAge }`). In Express, `requireAuth(settings, req.cookies[settings.cookies.session])`
returns `{ repDid, sessionUser }` to put on `req`, or throws `AuthRequiredError`.

### Revocation store

Production needs a store every instance shares, and that store is Redis. `redisRevocations` takes any client with
ioredis's `get` / `set(key, value, "PX", ms)`. For other clients, write a two-line adapter:

```ts
// @upstash/redis
redisRevocations({ get: (k) => upstash.get<string>(k), set: (k, v, _px, ms) => upstash.set(k, v, { px: ms }) });
// node-redis v4
redisRevocations({ get: (k) => client.get(k), set: (k, v, _px, ms) => client.set(k, v, { PX: ms }) });
```

If Redis is down, `readSession` **fails open**: it accepts the signed, unexpired cookie and logs
`session.revocation_check_failed`, so a Redis outage doesn't sign everyone out. Without `REDIS_URL`, revocations are in memory.
That's fine locally; deployed, it's per-instance, and `auth.revocations_in_memory` is logged.

### When the RepDID claim is missing

The default is to **reject the login** (`reason=no_rep`). There's no anonymous or degraded session. If a
brand has a real fallback (e.g. look the rep up by verified email), set it in code:

```ts
const config = { ...oidcConfig()!, resolveRepDidFromClaims: async (claims) => lookUpRepByEmail(claims.email) };
```

It's called only when the claim is absent. Return `null` to reject. A result equal to the token's `sub` is
rejected anyway, so a resolver can't bring back the sub fallback.

## Test it

**Unit tests** (`npm test`) run a real local IdP (`src/__tests__/idp.ts`). They cover wrong `iss`, wrong `aud` and wrong `nonce`,
the full login → `requireAuth` → logout round trip, revoked-cookie refusal, the missing-claim rejection and silent SSO.

**Against the sandbox IdP**, with the values above in `.env.local` and `npm run dev`:

1. Open `/dashboard` signed out. It should go to `/login`. Click **Sign in**, sign in at the IdP, and you should land on `/dashboard`.
   In devtools you'll see `<name>` (path `/`) and `<name>_idt` (path `/api/auth`), both httpOnly.
2. Failure? The URL says `/login?error=sso_failed&reason=<code>` and the server log has `auth.callback_rejected`
   with details (never tokens or claim values):

   | reason | Usually |
   |---|---|
   | `config` | An env var is missing, or a URL is http in production (`auth.config_invalid` in the log) |
   | `provider` | The IdP sent an error (`providerError` in the log), or discovery is unreachable |
   | `session` | Login started on another host (www vs bare, a preview URL), took over 10 minutes, or the cookie was blocked |
   | `verify` | Token exchange or verification failed. For an audience mismatch the log shows `expectedAud` and `receivedAud`: add the received one to `OIDC_EXTRA_AUDIENCE` |
   | `no_rep` | The token lacks the RepDID claim. The log lists the claim **names** it did carry |

3. **Logout:** copy the session cookie value, sign out, then replay it:
   `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -b '<name>=<value>' http://localhost:3000/dashboard`.
   It should redirect to `/login`. You should also be signed out at the IdP: visiting the IdP shows its login form.
4. **Silent SSO** (only once the IdP supports `prompt=none`): set `OIDC_SILENT_SSO=1`, sign in at the IdP in
   another tab, then open `/dashboard` in a fresh session. You should land on it with no click. Then sign out at
   the IdP, clear cookies and open `/dashboard`: you should land on `/login` with no error, and `<name>_silent` should be set.
   While that cookie exists (10 minutes) there are no more silent attempts, so no redirect loop.

`npm run dev` with `DEV_LOGIN_REP_DID` set adds a "Dev sign-in" button that skips the IdP. It only works under
`next dev`, and its sessions are refused everywhere else, unless `DEV_LOGIN_ENABLED=1` is also set. That flag turns
it on in a deployment (e.g. a Vercel preview before the IdP is set up). Anyone who can reach that URL can sign in
as the rep, so set it only behind deployment protection, and never in a production that has real users.

## Gotchas

- **Audience.** On 2026-08-13 a misconfigured expected audience *replaced* the client id and broke every login.
  Extra audiences only ever add to the client id.
- **Redirect URIs are pinned in production.** They're never built from `Host` / `X-Forwarded-Host`, since a spoofed header
  could choose where the code goes. Preview deployments run with `NODE_ENV=production`, so they can't sign in
  unless their host is registered and pinned.
- **Same host end to end.** The transaction cookie is set on the host that started the login. If the redirect URI is
  on a different host, the callback fails with `reason=session`.
- **The RepDID is opaque.** No trimming of leading zeros, no case changes, no number parsing.
- **A degraded "no RepDID" login creates identity debt.** AVA let such users in under another id and later
  needed a merge routine when their RepDID turned up. That's why the default is to reject.
- **SameSite=Lax is right** *because* the IdP returns with a top-level GET. An IdP set to `response_mode=form_post`
  won't send Lax cookies back, and every callback fails with `session`.
- **Logout must be a top-level navigation**: a real form POST answered with a 303. A `fetch()` won't follow the
  cross-origin redirect with the IdP's cookies, so the IdP session would survive.
- **The ID-token cookie can outgrow 4 KB** if the IdP adds big claims. The browser then drops it silently, and
  logout loses `id_token_hint`. Watch for "do you want to log out?" pages from the IdP.
- **jose checks `exp` only if it's present.** The package passes `requiredClaims: ["exp"]` and 60 s of clock tolerance.
- **Framework request logs contain the code.** `next dev` and the host's request logs record `?code=`. That's acceptable
  because the code is single-use and bound to the PKCE verifier, but don't forward those logs anywhere treated as safe.
- **Config must not throw during the build.** A bad value (an http discovery URL) throws when read. Catch it in the
  framework layer (`loadAuth` here), log it and show "SSO not configured".
- **Renaming the cookie, changing the secret or changing the session shape signs everyone out.** That's intended; expect it on deploy.
- **Never log** the callback query string, tokens or claim values. The package's failure details are already safe to log.

## What login does not do

- **Decide what data a rep may see.** Login proves *who* the rep is. Restricting queries to the rep's own data and
  downline is `integrate-scope`.
- **Admin or staff access.** That's a separate decision, and it never runs through this session.
- **Account linking or creation.** Onboarding a customer into a rep is its own flow.
