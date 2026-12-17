---
name: integrate-subscriptions
description: Use when an affiliate dashboard needs a Subscriptions / Autoship page (the rep's own autoship and their organisation's), when wiring NetFi (or another upstream) subscriptions, or when the subscriptions page shows mock data, another rep's customers, or an empty list on an upstream error.
---

# Integrate subscriptions (autoship)

## Why this exists

Reps want to see their own autoship and every autoship across their organisation (downline reps and
their customers): status, frequency, next billing date, what ships. Every brand on NetFi asks for the
same screen. AVA had nothing reusable (an unused ByDesign wrapper and a UI stub), so this is built once.

**State today (Dec 2026): NetFi's subscription API is not available.** The package ships the shape,
the normalisers, rep-scoped reads and a mock source. The NetFi source is plugged in when NetFi
delivers endpoints; nothing here guesses them.

## Before you start: what to ask the client / NetFi

| Question | Why it matters | Where it goes |
|---|---|---|
| **Where does subscription data live for this brand: NetFi, ByDesign, or both?** | Decides whether the source is a NetFi client or a ByDesign wrapper | The `SubscriptionSource` you write |
| **NetFi access:** sandbox + prod base URLs, auth method (issuer JWT like the wallet, OAuth, API key), credentials | Without them there's no live source | `NETFI_SUBSCRIPTIONS_*` env vars (define them in the source, with the vars) |
| **Endpoints:** list by rep (several reps per call?), detail by id, paging, rate limits | `listForReps` batching; the team view can be hundreds of reps | The source |
| **How does a subscription name its rep?** RepDID on the record (`external_id`?) or a wallet uuid to map | Scope checks run on `repDid`; a record without one is dropped | `fields.repDid`, or map uuid → RepDID via `@kwikit/wallet` linkage first |
| **Customer subscriptions:** are they returned with the sponsor's RepDID? | Customers of downline reps must show under that rep | `repDid` = sponsor for customers |
| **Field list and status values** actually returned | Fill `fields` and the status words in `normalizeStatus` | `normalize.ts` / `fields` |
| **QV/CV per subscription:** in NetFi, or only from ByDesign? | The page shows recurring QV | `items[].qv/cv`; else join from ByDesign in the app |
| **Order links:** does NetFi give the Shopify / ByDesign order ids it produced? | Lets the page link to orders | `orderRefs` |
| **Actions:** may reps pause / resume / skip / cancel from the dashboard, and does NetFi expose them? | This version is read-only | A later version; `status().actions` is false |

Don't guess any of these. Until answered, wire the mock (dev) or nothing (prod).

## The shape

`Subscription` (see `src/types.ts`; the exact mapping is pinned by the fixture test in
`src/__tests__/normalize.test.ts`):

- `id`, `source`, `owner { type: "rep" | "customer", id, name }`
- `repDid`: the rep it's scoped to (owner when a rep, sponsor when a customer)
- `status`: `active | paused | payment_failed | cancelled | unknown`, plus `statusRaw`
- `frequency { unit: day | week | month, every }` or null
- `createdOn`, `lastOrderOn`, `nextBillingOn`, `cancelledOn`: `YYYY-MM-DD` or null
- `successfulOrders`, `currency`, `amount` (decimal string), `market`
- `items[] { sku, name, quantity, unitPrice, qv, cv }` (decimals as strings)
- `orderRefs[] { system, id }`

## Wire it into an app

```ts
// src/server/bff/subscriptions.ts — one service per server instance.
import { createSubscriptionsService, createMockSubscriptionSource, SUBSCRIPTION_FIXTURE } from "@kwikit/netfi-subscriptions";

// Dev/demo only: the mock. Prod: leave `source` out (page hidden) until the real source exists.
const source = process.env.SUBSCRIPTIONS_SOURCE === "mock"
  ? createMockSubscriptionSource({ records: SUBSCRIPTION_FIXTURE, live: true })
  : undefined;

export const subscriptions = createSubscriptionsService({ source });
```

```ts
// GET /api/subscriptions — the page. Scope from the session only.
const scope = scopeFromSession(await getSession(), scopeDeps());   // @kwikit/rep-scope
try {
  const [mine, team] = await Promise.all([subscriptions.mine(scope), subscriptions.team(scope)]);
  return noStore(Response.json({ mine, team, counts: countByStatus(team) }));
} catch (err) {
  return errorResponse(err);                                        // @kwikit/bff-core: 502/503, never []
}

// GET /api/subscriptions/[id] — detail. 403 out of scope, 404 unknown.
return Response.json(await subscriptions.get(scope, params.id));

// GET /api/subscriptions/status — show the nav item? Config only.
return Response.json(subscriptions.status());                      // { source, live, actions }
```

- **Scope from the session, never the request.** No `?repDid=`. `team()` uses rep-scope's downline,
  so `REP_SCOPE_TREE_RULE` applies here as everywhere.
- **The service filters the source's answer again** by `repDid`. Don't remove that to "save time".
- Add `@kwikit/netfi-subscriptions` to `transpilePackages` in `next.config.ts`.

## Writing the real source (when NetFi delivers)

1. Implement `SubscriptionSource` in `src/sources/netfi.ts`: `name: "netfi"`, `live: true`,
   `listForReps(repDids)` (batch and page as the API allows), `get(id)`.
2. Transport through `@kwikit/bff-core` `request` (timeouts, retries, error contract). If auth is the
   same issuer JWT as the wallet, reuse `@kwikit/netfi-wallet`'s token code; don't copy it.
3. Pass each answer through `normalizeSubscriptions(raw, { source: "netfi", fields })`; log `dropped`.
4. Add NetFi's real spellings to `fields` (or `DEFAULT_FIELDS`) and its status words to
   `normalizeStatus`, with a fixture of a real (anonymised) answer.
5. Throw `BffError` on any failure. Never return `[]` for "upstream down".

## Test it

- **Unit tests** (`npm test`): normalisers (all spellings, unknown status, ambiguous dates, decimals),
  the fixture shape, the service (own vs team, tree rule, out-of-scope rows filtered and logged,
  403/404/400 on detail, downline or source failure throws, default source not configured).
- **By hand (mock):** `SUBSCRIPTIONS_SOURCE=mock`, open `/orders/subscriptions`. Log lines are
  `subscriptions.list` with `view`, `reps`, `count`, `outOfScope` (should be 0).

## Gotchas

- **Unknown status is not active.** It shows as unknown; add the word to `normalizeStatus`.
- **"Bimonthly"** is read as every 2 months. If a brand means twice a month, pass a unit pair instead.
- **Dates are taken as written** (`2026-12-15T23:30-08:00` → `2026-12-15`), never shifted to UTC.
- **Records without a RepDID are dropped**, because they can't be scoped. A high `dropped` count means the
  rep link is missing upstream (ask NetFi), not a normaliser bug.
- **The mock is not live by default**, so it can't pass for real data in prod.
- **Not a write API.** Pause / cancel buttons on the page stay disabled until a later version.
