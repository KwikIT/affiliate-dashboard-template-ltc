---
name: integrate-ebo
description: Use when an affiliate dashboard needs "enroll on behalf of" (EBO), meaning a rep signs up a new customer under a sponsor from their downline and sends them to the store's enrollment prefilled; when wiring the sponsor picker, the customer form or the enrollment redirect; when adding a market (country) address formatter; or when an enrollment lands under the wrong sponsor.
---

# Integrate EBO (enroll on behalf of)

## Why this exists

A rep often signs up a new customer in person. On the dashboard they pick a sponsor, type the
customer's details, and the customer lands in the store's enrollment with everything prefilled.

The person enrolled is a **customer**. They become a rep only after purchase and signup/activation,
and **the store does that**. So the dashboard **never writes to ByDesign**: no terms, no create-rep.
(The old ByDesign enrollment research, `GetTermsForEnrollment` / `AgreeToTerms`, doesn't apply.)
The dashboard's job is narrow, and `@kwikit/ebo` keeps its two rules in one place:

1. **Only sponsors the acting rep is entitled to.** `authorizeEbo` checks it.
2. **A redirect the store already understands.** `buildEnrollLink` builds it.

## The sponsor rule

- The sponsor must be **the acting rep** or **someone in their ByDesign downline**. Nobody else.
- `authorizeEbo(scope, sponsorRepDid)` asks `@kwikit/rep-scope` (`canAccess(scope, sponsor, "downline")`),
  so EBO uses the same downline (ByDesign genealogy, never a local tree) and the same tree rule
  (`REP_SCOPE_TREE_RULE=any|direct`) as every other access.
- The acting rep comes from the **scope** (the session). The sponsor comes from the form, so it is
  checked again on submit, whatever the picker showed.
- **Never guess a sponsor.** Blank → `no_sponsor`. Not in the downline → `not_in_downline`. Both are
  logged (`ebo.refused`, with the acting rep and the sponsor id). ByDesign down → it throws, the route
  answers 502. There is no fallback list and no "default sponsor".
- Admins get nothing extra: they enroll under their own downline like everyone else.
- `buildEnrollLink` only takes the `AuthorizedSponsor` that `authorizeEbo` returns, and throws if it was
  authorized for a different acting rep.

## Session-as-self

The acting rep stays signed in **as themself** the whole time. EBO never impersonates: nothing in the
package reads or writes a session or cookie, the scope's `self` never changes, and the sponsor only
travels in the link (`sponsor_id`, `obo_selected_rep_id`). `obo_rep_id` is always the acting rep.
The test "session-as-self" in `enroll.test.ts` pins this.

## Before you start: what to ask the client

| Question | Why it matters | Where it goes |
|---|---|---|
| **Who may be a sponsor?** The rep's whole downline, or only direct recruits? | It's the sponsor rule | `REP_SCOPE_TREE_RULE=any\|direct` (rep-scope). `direct` needs a downline source with `ParentRepDID` |
| Can some reps not sponsor (status)? | A blocked rep must not get new customers | `sponsorStatus: { blockedStatuses, statusOf }` (NEWU: Call Customer Service, Pre-cancellation, Suspended) |
| Which page is the enrollment page? One per market? A store or a separate enrollment app? Can an admin change it? | The redirect's base URL and contract | `ENROLLMENT_BASE_URL` (may hold `{market}`), `ENROLLMENT_LINK_STYLE=store\|enroll-app`, `ENROLLMENT_BASE_URL_<CC>` per market (store contract); the admin value (if the app stores one) goes to `eboConfig(env, { enrollBaseUrl })` and wins |
| Which countries do reps enroll customers in? | Each needs a market formatter, or the default (fields as typed, E.164 phone) | `formatterRegistry([cnFormatter, …])` |
| Should we refuse an email that already has a store account? | AVA did. Saves a dead end in the store | The `emailHasAccount` hook (Shopify customer lookup) |
| Does NetFi still need `obo_wallet_id`? | The session may have no wallet uuid | `actingWalletUuid`. Without it the param is left out |

## The redirect contract (dashboard → store)

**Base URL:** `ENROLLMENT_BASE_URL_<CC>` for the customer's market if set (always the store contract below),
else the admin-set `enrollBaseUrl` if present, otherwise `ENROLLMENT_BASE_URL` (`enrollTargetFor`).
Params already on the base URL are never overridden.

**Enrollment-app style** (`ENROLLMENT_LINK_STYLE=enroll-app`, NEWU's enroll.newulife.com): only
`?market=<ISO2>&repId=<sponsor>`. No customer details travel in the URL; the app collects them.

**Encoding:** strict percent-encoding. Space → `%20`, `+` → `%2B` (the theme reads a bare `+` as a space),
`@` and non-Latin text fully encoded. Empty values are left out. Snapshot tests in `links.test.ts`.

Params, in this order, and who reads each one (AVA theme, `ava-theme` `main`):

| Param | Value | Read by |
|---|---|---|
| `obo_rep_id` | The acting rep (session) | NetFi only. The theme doesn't read it |
| `obo_wallet_id` | The acting rep's wallet uuid, if known | NetFi only |
| `obo_selected_rep_id` | The sponsor | NetFi only. **The theme takes the sponsor from `sponsor_id`** |
| `link_type` | `2` | `apex-attribution.js` |
| `obo_type` | `ebo` | `obo-session.liquid`, `enrollment-obo-context.js` |
| `sponsor_id` | The sponsor | `obo-session.liquid`, `enrollment-obo-context.js` (stamped as `__obo_sponsor_id`) |
| `recipient_name` | "First Last" of the customer | `obo-session.liquid`, `enrollment-obo-context.js` |
| `customer_first_name`, `customer_last_name`, `customer_email`, `customer_phone` | The customer | `obo-session.liquid`, `enrollment-obo-context.js` |
| `enrollment_first_name`, `enrollment_last_name`, `enrollment_address1`, `enrollment_address2`, `enrollment_city`, `enrollment_province` (zone code), `enrollment_zip`, `enrollment_country`, `enrollment_phone` | The customer's address, after the market formatter | `enrollment-shipping-prefill.js` |

Keep sending the three `obo_*` params even though the theme ignores them: NetFi requires them.

## Wire it into an app

The package has no framework imports. The app reads the session, builds the scope, and maps results
to HTTP.

```ts
// Once per process
const genealogy = createGenealogy({ source: brandDownlineSource });          // @kwikit/bydesign-client/genealogy
const formatters = formatterRegistry([cnFormatter]);                          // the markets this brand enrolls in
```

```ts
// GET /api/obo/sponsors?q=  (the picker; not built in the template yet)
const scope = scopeFromSession(await requireAuth(), { genealogy, config: scopeConfig() });
return json(await searchSponsors(scope, genealogy, q));                       // thrown → 502, no fallback
// The UI adds "Myself" (scope.self) at the top.
```

```ts
// POST /api/obo/enroll-link  { sponsorRepDid, customer: { firstName, lastName, email, phone, address } }
const session = await requireAuth();
const scope = scopeFromSession(session, { genealogy, config: scopeConfig() });
const result = await enrollOnBehalf(
  { scope, config: eboConfig(process.env, { enrollBaseUrl: await adminEnrollUrl() }), formatters,
    actingWalletUuid: walletFromSession(session), emailHasAccount },           // brand hooks, both optional
  await req.json(),
);
// invalid → 400 { error, fields }, no_sponsor / not_in_downline → 403, email_has_account → 409,
// not_configured → 503, ok → 200 { url }, thrown → 502
```

The browser then navigates to `url`. Don't log it (see "PII in the URL").

The template has a working route: `src/app/api/obo/enroll-link/route.ts` (wiring in `src/server/bff/ebo.ts`,
tests in `src/server/bff/__tests__/eboRoute.test.ts`).

Add `@kwikit/ebo` to `transpilePackages` in `next.config.ts` (Next) or the equivalent in Nuxt
(the Nuxt route is `server/api/obo/enroll-link.post.ts`, built in NEWU F1).

## What the dashboard shows (UI contract)

1. **Select sponsor.** "Myself" plus a search over the downline (`searchSponsors`). Never show reps
   outside it; on error show the error, never another list.
2. **Customer details.** First name, last name, email, phone, address (district for CN, province,
   city, zip, country). Show `errors` per field (keys like `address.province`).
3. **Submit.** The server checks the sponsor again and returns the link; open it.

## Add a market formatter

A market formatter turns one country's address into what the store's enrollment form expects. You
don't change the package: you register a formatter in the brand's app.

1. **Find out what the store expects** for that country: which Shopify zone codes
   (`enrollment_province`), whether a field (like CN's district) has to be folded into another, the
   postal code format, and the phone rule.
2. **Write the formatter** (the brand repo, e.g. `src/server/ebo/markets/jp.ts`):

   ```ts
   import { defaultFormatter, type MarketFormatter } from "@kwikit/ebo";

   const PREFECTURES: Record<string, string> = { 東京都: "JP-13", 大阪府: "JP-27" /* … all 47 */ };

   export const jpFormatter: MarketFormatter = {
     country: "JP",                                            // upper-case ISO alpha-2
     format: (address) => ({
       ...defaultFormatter.format(address),                    // start from the default
       provinceCode: PREFECTURES[address.province ?? ""] ?? null,   // never guess: null if unknown
       zip: address.zip?.replace(/^(\d{3})(\d{4})$/, "$1-$2") ?? null,
     }),
     normalizePhone: (raw) => {                                // "+<digits>" or null
       const digits = raw.replace(/[\s-]/g, "");
       return /^0\d{9,10}$/.test(digits) ? `+81${digits.slice(1)}` : defaultFormatter.normalizePhone(raw);
     },
     validate: (address) =>                                    // optional: form errors for this market
       address.province && PREFECTURES[address.province] ? {} : { "address.province": "invalid" },
   };
   ```

3. **Register it** next to the others: `formatterRegistry([cnFormatter, jpFormatter])`. A repeated or
   lower-case country code throws at startup.
4. **Test it** with one real address from the client: `formatAddress(registry, address)` gives the
   exact fields, and a `buildEnrollLink` snapshot pins the URL. Copy the "takes a new market" test in
   `formatters.test.ts`.

Rules for every formatter:
- **Pure.** No network calls, no logging of the address.
- **Never guess.** Unknown province → `null` (and a `validate` error), not the closest match.
- **Don't drop data silently.** If the store has no field for something, ask the theme owner for one;
  never parse or rewrite address1.

The CN reference (`markets/cn.ts`): country always `CN`; the district is its own field
(`enrollment_district`, param name still to confirm with the theme), address1 is sent as typed; the province becomes Shopify's zone code from a
code, a Chinese name (广东 / 广东省 / 广西壮族自治区) or pinyin (Guangdong); a bare 11-digit mobile gets `+86`.

## Risk: PII in the URL

The customer's name, email, phone and address travel in the query string. That's the existing
contract the theme reads, so it stays, but:
- they end up in **browser history**, in **server and proxy logs** (store side) and possibly in
  **analytics** (page-view URLs);
- **never log the URL** or the form body in the dashboard. The package logs only RepDIDs and the
  country (`ebo.link_built`), and a test checks no PII reaches the log;
- ask the store to keep analytics from recording query strings on the enrollment page;
- possible later improvement (out of scope here): a signed, short-lived token in the URL that the
  store exchanges for the details.

## Test it

**Unit tests** (`npm test`): sponsor refused outside the downline + log line, direct-only rule, the
redirect snapshot (CN and a market without a formatter), encoding, CN formatter, adding a market,
form and market errors, session-as-self, no PII in logs.

**End to end, in the sandbox.** Rep A, rep B in A's downline (`npm run bydesign:downline`), rep C not.
1. As A, pick B as sponsor, fill a CN customer, submit. You should get a URL; follow it.
2. The store's enrollment shows the customer prefilled, with the district in its own field and the
   right province selected; the banner names the customer.
3. POST the same body with `sponsorRepDid` = C. It must answer 403 and log `ebo.refused` / `not_in_downline`.
4. After the customer completes enrollment, check in ByDesign that they sit under B (the store did that,
   not the dashboard). If not, stop: that's a store/attribution bug, not a dashboard one.

## Gotchas

- **The theme ignores `obo_selected_rep_id`.** It takes the sponsor from `sponsor_id`. Send both, same value.
- **`direct` without parents refuses everyone but the rep themself.** NEWU's `DownlineLookup` sends no
  `ParentRepDID`.
- **Downline caching.** genealogy caches 5 minutes: a sponsor who joined a minute ago may be refused.
- **The form's address is the customer's, not the sponsor's.** Never prefill from the sponsor.
- **EBO orders after checkout.** `@kwikit/obo`'s `validateObo` answers `skipped` for EBO. This package
  doesn't validate EBO orders in Shopify Flow yet.
