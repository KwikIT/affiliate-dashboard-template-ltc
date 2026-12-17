---
name: integrate-scope
description: Use when an affiliate dashboard route, loader or server action reads or acts on rep-keyed data (orders, reports, downline, profiles); when adding a new rep-keyed table or endpoint; when guarding admin routes; or when one rep can see another rep's data.
---

# Integrate rep scope

## Why this exists

An affiliate dashboard is multi-tenant: thousands of reps share one app and one database, and each may
only see their own data and their downline. **ByDesign doesn't enforce this for us**: it answers any
`repDID` we send. So the scope check is the dashboard's job.

AVA did it per route, at the query layer, with no central policy. It had two RepDID resolvers that
disagreed (one trusted any profile ID, one rejected the auto-generated `MH-…` placeholder), and every
new route was one forgotten `WHERE` away from a leak. `@kwikit/rep-scope` makes the check one layer
that every access goes through:

1. **One resolver.** `resolveRepDid(session)` is the only place the acting rep's RepDID is derived. It
   comes from the verified session (`@kwikit/oidc-session`), never from a URL, a profile field or a body.
   Placeholders and malformed IDs are refused.
2. **One scope per request.** `scopeFromSession(session, deps)` returns `{ self, isAdmin, treeRule,
   downlineIds() }`. The downline is loaded from ByDesign genealogy on first use and reused for the rest
   of the request: never once per row.
3. **Predicates, not hand-written `WHERE`s.** Every rep-keyed query takes its filter from the package.
4. **`assertInScope` for live upstream calls** (ByDesign, Shopify), where there's no DB filter to lean on.
5. **Fail closed.** Out of scope is 403. A ByDesign failure while loading the downline is 502, never
   "allowed" and never "empty".

## Before you start: what to ask the client

| Question | Why it matters | Where it goes |
|---|---|---|
| **May a rep see their whole downline, or only direct recruits?** | It's the scope rule for every downline view | `REP_SCOPE_TREE_RULE=any\|direct` (default `any`, as AVA). `direct` needs a downline source that returns `ParentRepDID`. **NEWU: open question.** Its `DownlineLookup` sends no parent, so `direct` there means an empty downline (logged as `scope.tree_unknown`) |
| Who are the admins? | `requireAdmin` lets only them through | `REP_SCOPE_ADMIN_REP_DIDS=id1,id2` (or an IdP role later) |
| What placeholder IDs can a session carry? | They must never reach ByDesign or a query | `scopeConfig(env, { placeholders: [/^MH-/] })`. Defaults cover `null`, `unknown`, `pending`, `0`… |
| What does a real RepDID look like? | Anything else is refused | `repDidPattern` (default `^[A-Za-z0-9-]{1,32}$`) |
| Should OBO's tree rule match scope's? | A rep who can order for someone but not see them (or the reverse) is confusing | Keep `OBO_TREE_RULE` and `REP_SCOPE_TREE_RULE` the same unless the client says otherwise |

## The three access shapes

| Shape | Who passes | Use for |
|---|---|---|
| `own` | Only the rep themself | Personal orders, own profile, own commissions, wallet |
| `downline` | The rep and anyone in their downline (per the tree rule) | Team views, a downline member's profile or orders, genealogy |
| `admin` | Admins only (`isAdmin`), for any target | Everything under the admin prefix |

Admins get nothing extra under `own` or `downline`: an admin looking at their own dashboard sees their own
data. Admin access is explicit (`access: "admin"` or the admin prefix), so it's never granted by accident.

## Wire it into an app

Create the dependencies once per process, so genealogy's cache is shared:

```ts
// src/server/scope.ts
import { scopeConfig, scopeFromSession, type RepScope } from "@kwikit/rep-scope";
const config = scopeConfig(process.env, { placeholders: [/^MH-/] });   // brand placeholders here
export function requestScope(session: Session | null): RepScope {
  return scopeFromSession(session, { genealogy, config });             // genealogy: createGenealogy({ source })
}
```

**A DB route** (the filter comes from the package):

```ts
// GET /api/orders/referred
import { referredOrders } from "@kwikit/rep-scope";
import { scopeWhere } from "@kwikit/rep-scope/drizzle";
const orderScope = { rep: shopifyOrders.repDid, sponsor: shopifyOrders.sponsorRepDid, noteAttributes: shopifyOrders.noteAttributes };

try {
  const scope = requestScope(await getSession());                       // no session → AuthRequiredError
  const rows = await db.select().from(shopifyOrders)
    .where(and(scopeWhere(referredOrders(scope), orderScope), eq(shopifyOrders.status, "paid")));
  return Response.json(rows);
} catch (err) {
  return errorResponse(err);                                             // FORBIDDEN → 403, upstream → 502
}
```

**A live upstream call for another rep** (the target comes from the URL, so it's checked):

```ts
// GET /api/downline/[repDid]/profile
const scope = requestScope(await getSession());
const target = await assertInScope(scope, params.repDid, "downline");    // 403 and a log line if not
return Response.json(await bydesign.rep(target));
```

**Admin routes:** call `guardAdminPrefix(url.pathname, scope)` in the shared route wrapper (default prefix
`/api/admin`), or `requireAdmin(scope)` at the top of each admin handler. Middleware only routes: the
session check that grants access is in the handler (see integrate-login).

Map `AuthRequiredError` to 401 or a `/login` redirect; `errorResponse` maps `FORBIDDEN` to 403.

Add `@kwikit/rep-scope` to `transpilePackages` in `next.config.ts`.

### Predicates

| Predicate | Matches | Column roles |
|---|---|---|
| `ownOrders(scope)` | Orders attributed to the rep | `rep` |
| `referredOrders(scope)` | Orders the rep sponsored (their customers) | `sponsor` |
| `placedForOthers(scope, attr?)` | OBO orders the rep paid for (`note_attributes @> [{name: "__obo_payer_rep_did", value: self}]`) | `noteAttributes` |
| `await downlineOrders(scope)` | Orders attributed to the rep's downline (loads it once) | `rep` |

An empty downline becomes `false`, never "no filter". A predicate whose column role isn't mapped throws.

## Adding a new rep-keyed table

1. Give it a `rep_did` column (indexed) filled from the session or a verified source on write, never from
   a request body.
2. Map its columns to roles: `{ rep: table.repDid, … }`.
3. Read it only through a predicate and `scopeWhere`. If you need a new shape (e.g. "assigned to me"), add
   a predicate to the package with a test, don't write the `WHERE` in the route.
4. Add the table's identifier to the app's tripwire test:

```ts
// src/server/__tests__/scope-tripwire.test.ts
import { findUnscopedFiles } from "@kwikit/rep-scope";
const files = globSync("src/{app,server}/**/*.{ts,tsx}").map((path) => ({ path, source: readFileSync(path, "utf8") }));
expect(findUnscopedFiles(files, { tables: ["shopifyOrders", "newTable"], allow: ["server/bff/ordersIntake.ts"] })).toEqual([]);
```

   `allow` is for code that touches the table without a rep (ingest, sync jobs): add a comment with the reason.
5. Add the endpoint to the "A requests B" test below.

## Verify an endpoint: log in as A, request B

**Unit tests** (`npm test`) cover the resolver (placeholders, malformed IDs), the access matrix for every
shape, the once-per-request downline load, the tree rules, the admin guard, and every predicate against a
real Postgres (PGlite), including "A's predicates never return C's rows".

**Per endpoint, in the app's tests:** for each rep-keyed endpoint, sign in as A (a dev session) and request:

| Target | Expected |
|---|---|
| A's own data | 200 with A's rows only |
| B, in A's downline | 200 for `downline` endpoints; 403 or empty for `own` endpoints |
| C, outside A's downline | 403 (upstream calls) or empty (DB lists): never C's rows |
| A non-admin on `/api/admin/*` | 403 |
| A session with a placeholder RepDID | 403 everywhere |
| ByDesign down | 502, never 200 with an empty or full list |

**In the sandbox:** sign in as A, copy a request from the network tab, change the RepDID in the URL to C's
(check with `npm run bydesign:downline`), and resend it. You must get 403 and a `scope.refused` log line.

## OBO and EBO: acting on another rep on purpose

Order on behalf (and enroll on behalf) are the flows where a rep acts on someone else's data by design.
They don't bypass scope; they use it:
- The **payer** is always `scope.self`. Never take it from `obo_*` link params.
- The **recipient** must pass `assertInScope(scope, recipient, "downline")` or OBO's own `authorizeObo`
  (same genealogy, same rule).
- "Orders I placed for others" is `placedForOthers(scope)`: matched on the payer attribute, so the
  recipient's orders don't leak to the payer beyond what they paid for.
- Anything after checkout (Shopify Flow validate, ingest attribution) has no session; it re-checks the
  downline in `@kwikit/obo`'s `validateObo`. See integrate-obo.

## Gotchas

- **Don't add a second resolver.** Not "the session, else the profile's ID", not a header for tests. If
  the session has no valid RepDID, the rep sees nothing. Note: `oidc-session`'s `OidcConfig.resolveRepDidFromClaims`
  is a different thing (a login-time claim fallback, before a session exists); it still only feeds the session.
- **Never trust a RepDID from the URL, query or body** without `assertInScope`.
- **One scope per request.** Don't keep a scope in a module variable: the next request is someone else.
- **Downline caching.** genealogy caches each downline for 5 minutes (shared across requests); the scope
  memoizes it within the request. A new recruit may be out of scope for up to 5 minutes.
- **`direct` without parents sees nobody.** Deliberate: it can't tell a direct recruit from a deeper one.
- **Large downlines.** `downlineOrders` sends an `IN (…)` list. For reps with tens of thousands of members,
  page the downline or store it in a temp table; measure with `npm run bydesign:downline` first.
- **Empty is a valid answer, an error isn't.** Don't catch a downline failure and return `[]`.

## What scope does not do

- **Sign in.** That's `@kwikit/oidc-session` (integrate-login).
- **Decide who may order for whom.** That's `@kwikit/obo` (integrate-obo), on the same genealogy.
- **Row-level security in Postgres.** The predicates are applied by the app. RLS could back them up later.
