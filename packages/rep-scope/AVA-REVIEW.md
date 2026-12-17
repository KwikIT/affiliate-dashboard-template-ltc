# AVA review: rep scope

What we did with each piece of AVA's scope handling when building `@kwikit/rep-scope`.

Reviewed: `newulife/AVA-Affiliate-Dashboard` (references from task LTC-3094). Verdict: **rewrite using AVA as
reference**. AVA had no central policy: each route scoped its own queries.

Verdicts: **reused**, **superseded**, **brand repo**, **left behind**, **other package** (as in the other reviews).

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `lib/referredOrders.js:15`: rep from any `kwikApexId` | superseded (bug) | `resolveRepDid`: the session only, placeholders refused |
| `routes/reports.js:54`: rejects the auto-generated `MH-…` default | reused | `resolveRepDid` with `placeholders`. `MH-` is the brand's pattern, passed in config, not hard-coded |
| Two resolvers that disagreed | superseded | Exactly one `resolveRepDid` |
| Own orders: `eq(orders.clerkUserId, req.userId)` in `routes/orders.js`, `routes/dashboard.js` | superseded | `ownOrders(scope)` on `rep_did`. Clerk is gone (oidc-session) |
| Downline gate via ByDesign DownlineLookup in `lib/obo.js` | reused | `scope.downlineIds()` over `bydesign-client/genealogy`, loaded once per request |
| Placed for others: JSONB match on `__obo_payer_rep_did` (`routes/obo.js:300`) | reused | `placedForOthers(scope)`, same containment match, attribute name configurable |
| Admin checks per route | superseded | `requireAdmin` / `guardAdminPrefix` on one prefix |
| Tests `downline.obo.test.js`, `obo.test.js`, `admin.users.test.js` | reused (intent) | `scope.test.ts` (A/B/C matrix, admin guard), `predicates.test.ts` (real Postgres) |
