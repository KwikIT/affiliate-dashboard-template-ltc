---
name: integrate-obo
description: Use when an affiliate dashboard needs "order on behalf of" (OBO), meaning a rep places a store order for someone in their downline; when wiring the recipient picker, the store link, Shopify Flow validation or OBO attribution on ingest; or when an OBO order shows on the wrong dashboard or is credited to the wrong rep.
---

# Integrate OBO (order on behalf of)

## Why this exists

A rep picks someone in their downline on the dashboard. The dashboard sends them to the store with a
link that tells the theme who the order is for. The rep checks out and pays. The order must then
count for the **recipient** and show the **payer** on their own dashboard.

This is the one flow where a rep acts on another rep's data on purpose, so a scope bug here
becomes a commission bug. `@kwikit/obo` keeps three rules in one place:

1. **The recipient must be in the payer's downline.** `authorizeObo` checks this against ByDesign's
   genealogy, never against a local tree, and logs every refusal.
2. **The payer comes from a session, never from a URL.**
   - On the dashboard, the payer is the signed-in rep (`requireAuth()`).
   - In the store, the payer is the logged-in customer's `apex.rep_id` metafield. The theme stamps it
     as `__obo_payer_rep_did`.
   - The `obo_*` link params can be edited in the address bar, so nothing reads them for attribution.
3. **Fail closed.** If an order's OBO attributes are missing, conflicting or unknown, it gets no
   attribution. The package never guesses.

## Before you start: what to ask the client

| Question | Why it matters | Where it goes |
|---|---|---|
| **Who may order for whom?** Anyone in the downline, or only direct recruits? | It's the authorization rule. AVA allows any depth | `OBO_TREE_RULE=any\|direct`. `direct` needs the member's parent: from the downline source's `ParentRepDID`, or filled by the brand's `DownlineLookup` (NEWU fills it from BD01 `SponsorRepDID`) |
| Can some reps not be ordered for (status)? | A blocked rep must not receive OBO orders | `blockedStatuses` on `recipientOptions` / `authorizeObo`; the lookup sets `member.status` (NEWU: BD01 `RepStatusType`) |
| One store or one per market? | The link's host | `OBO_STORE_URL` may hold `{market}`; `OBO_STORE_URL_<CC>` overrides a market; `marketOf` gives the recipient's market |
| **How does ByDesign credit an OBO order?** Ask the comp-plan owner whose volume (CV/QV) it is, the payer's or the recipient's, and who earns on it | Decides what the two dashboards should show. The package records both reps; it doesn't decide commissions | Skill notes and the two-dashboard test below |
| Which store page should OBO links open? | Any page works: the theme reads the params site-wide | `OBO_STORE_URL` |
| Where do recipients' saved addresses come from? (Shopify customer, or ByDesign `api/order/Address`) | One link is built per saved address | The `lookupRecipient` hook |
| How is a wallet uuid turned into a RepDID? | The theme identifies the recipient by wallet uuid only | The `resolveRecipientRepDid` hook (AVA used ORDS) |
| Does NetFi still need `obo_wallet_id` (the payer's wallet)? | The rep session has no wallet uuid unless the IdP sends one | Read the wallet claim in the app and pass it as `payer.walletUuid`. Without it the param is left out |
| What are the theme's attribute names? | They must match the theme exactly | `oboConfig(env, { … })`. Defaults are AVA's |
| Will Shopify Flow call a validate endpoint after each order? | Flow is AVA's way of checking orders after checkout | `OBO_VALIDATE_SECRET`, shared with whoever sets up the Flow |

## The link contract (dashboard → store)

`recipientOptions` builds one URL per saved address. Every param, and who reads it:

| Param | Value | Read by |
|---|---|---|
| `obo_rep_id` | The payer's RepDID (session) | NetFi only. **Never used for attribution** |
| `obo_wallet_id` | The payer's wallet uuid, if known | NetFi only |
| `obo_selected_rep_id` | The recipient's RepDID | NetFi only. The theme takes the recipient from `recipient_uuid` |
| `obo_type` | `obo` | Theme → `__netfi_obo_type` |
| `recipient_uuid` | The recipient's wallet uuid (left out if unknown) | Theme → `__netfi_obo_recipient_uuid`. Must match `[A-Za-z0-9-]{1,64}` |
| `recipient_name` | "First Last" | Theme → `__netfi_obo_recipient_name` (banner, listings) |
| `recipient_profile_url` | Dashboard profile link (http/https only) | Theme → `__netfi_obo_recipient_profile_url` |
| `customer_id` | The recipient's Shopify customer id, if found | Theme (existing-customer checkout) |
| `enrollment_first_name`, `_last_name`, `_address1`, `_address2`, `_city`, `_province` (Shopify zone code), `_zip`, `_country`, `_phone` (`+` and 7–15 digits) | The saved address, falling back to the recipient's name and phone | Theme `enrollment-shipping-prefill.js` (checkout prefill) |

**Encoding:**
- Spaces become `%20`, `+` becomes `%2B` (the theme reads a bare `+` as a space), and non-Latin text
  and nested URLs are fully encoded.
- Empty values are left out, and params already on `OBO_STORE_URL` are never overridden.
- The snapshot test in `recipients.test.ts` pins this format.

## The order contract (store → us)

The theme copies the session onto the cart, and Shopify copies cart attributes onto the order
(REST `note_attributes`, GraphQL `customAttributes`):

| Attribute (AVA name) | Set from | Used for |
|---|---|---|
| `__netfi_obo_type` | `?obo_type` | The order type. **This key, not `__obo_type` / `obo_type`** |
| `__obo_payer_rep_did` | The **logged-in customer's** `apex.rep_id` metafield | The payer: "placed for others" listing and attribution |
| `__netfi_obo_recipient_uuid` | `?recipient_uuid` | The recipient, through `resolveRecipientRepDid` |
| `__netfi_obo_recipient_name` | `?recipient_name` | Display only |
| `__obo_started_at` | The theme, when the session starts | The theme expires sessions after 2 hours |

If the rep isn't logged in to the store, `__obo_payer_rep_did` is blank and the order fails closed.
Tell reps to sign in to the store before following the link.

## Wire it into an app

The package has no framework imports. The app's routes read the session, call the package and map
the results to HTTP:

```ts
// GET /api/obo/search?q= (the picker's list)
const { repDid } = await requireAuth();
return json((await genealogy.searchDownline(repDid, q)).slice(0, 50));    // thrown → 502, no fallback list
```

```ts
// GET /api/obo/recipients/[repDid]
const { repDid, sessionUser } = await requireAuth();                       // payer = the session, always
const result = await recipientOptions(
  { downline: genealogy, config: oboConfig(), lookupRecipient, profileUrl: `${origin}/dashboard` },
  { repDid, walletUuid: walletFromSession(sessionUser) },                   // brand: wallet claim, if any
  params.repDid,                                                             // untrusted: checked against the downline
);
// forbidden → 403 (every refusal, same body), ok → 200 with result, thrown → 502
```

```ts
// POST /api/obo/validate (called by Shopify Flow; no session)
if (!secretMatches(req.headers.get("x-obo-secret"), config.validateSecret)) return 401;
try {
  const outcome = await validateObo(body, { downline: genealogy, resolveRecipientRepDid, treeRule: config.treeRule });
  log("info", "obo.validate", outcome);                                     // log every call
  return json(outcome);
} catch {
  return json({ result: "error", reason: "upstream lookup failed" }, 502);   // Flow retries; never guess
}
```

- **Orders intake:** wrap the intake's store, so every ingested order is decided before it's written:
  ```ts
  store: withOboAttribution(createDrizzleOrderStore(db()), {
    names: config.attributes, downline: genealogy, treeRule: oboTreeRule(), resolveRecipientRepDid,
  }),
  ```
  - `allowed`: rep = the recipient, `rep_source = "obo"` (`OBO_REP_SOURCE`). The payer stays in the note attributes.
  - `rejected` / `incomplete`: **no rep**. Never the buyer's metafield, which is the payer.
  - Lookup down: it throws, the webhook answers 503 and Shopify retries. The intake keeps an attribution once
    stored, so a guess would be permanent; an empty rep is filled by a later event or re-sync.
  - Without `resolveRecipientRepDid`, OBO orders are `incomplete` (no rep) until the brand has the lookup.
- **Listings** (`@kwikit/rep-scope` predicates; the rep always comes from the request's scope):
  ```ts
  const scope = scopeFromSession(session, scopeDeps);
  const cols = { rep: shopifyOrders.repDid, repSource: shopifyOrders.repSource, noteAttributes: shopifyOrders.noteAttributes };
  db.select().from(shopifyOrders).where(placedForOthersWhere(scope, config.attributes, cols)); // I paid, for someone else
  db.select().from(shopifyOrders).where(placedForMeWhere(scope, cols));                       // someone paid, for me
  ```
  Without Drizzle, `placedForOthers(scope, names)` and `placedForMe(scope)` return the same predicates.
  "Placed for others" includes orders whose recipient was refused (the rep still paid). Then
  `summarizePlacedOrder(row.noteAttributes, names, row.customerName)` for each row.
- **Brand hooks:**
  - `lookupRecipient(member)` returns the Shopify customer, wallet uuid and addresses. It's best
    effort: return null or throw, and the link is still built from ByDesign data. For the wallet,
    use `@kwikit/netfi-wallet`'s `walletUuidForRep(member.repDid)` (integrate-netfi-wallet).
  - `resolveRecipientRepDid(uuid)` returns the RepDID that owns the wallet, or null. It must throw
    when the lookup is down.
  - `normalizePhone`: AVA adds `+86` to bare 11-digit mainland numbers.
- `genealogy` is `createGenealogy({ source: <brand downline source> })` from
  `@kwikit/bydesign-client/genealogy`. Create it once per process, so its cache covers every check in a
  request.

Add `@kwikit/obo` and `@kwikit/rep-scope` to `transpilePackages` in `next.config.ts` (Next) or the equivalent build setting in
Nuxt.

## What the dashboard shows (UI contract)

The template has a working example: `src/app/(app)/orders/on-behalf` and `src/app/api/obo/*`.

- **Picker:** search the downline (`genealogy.searchDownline`). Never show reps outside it, and never
  fall back to another list (attributed customers, a local sponsor tree) when ByDesign fails: show
  the error. AVA's fallbacks listed people who then got refused.
- **After picking:**
  - Show the recipient's name. With several saved addresses, one radio button each, then a single
    order button that opens the chosen `option.url` in the store.
  - If `eligible: false`, show `reason`.
  - If `hasWallet: false`, warn that the theme will block checkout ("incomplete") until the recipient
    has a wallet.
- **In the store** (theme, not the dashboard): a "Shopping for {recipient_name}" banner with Clear.
  Checkout is blocked while the session is incomplete.
- **"Placed for others" list:** order, recipient name, type, amount, status, date.

## Test it: rep A orders for rep B

**Unit tests** (`npm test`) cover:
- refusals outside the downline, including the log line;
- the direct-only rule;
- the AVA link snapshot;
- `obo_*` params being ignored;
- fail-closed parsing;
- Flow validation;
- attribution on ingest (allowed → recipient, refused → no rep, lookup down → throws);
- both listings on a real Postgres (PGlite).

**End to end, in the sandbox.** You need rep A (the payer) and rep B, who is in A's ByDesign downline
(check `npm run bydesign:downline`), plus rep C, who isn't.

1. Sign in to the dashboard as A. Open the OBO picker and choose B.
   - You should get one link per B's saved address.
   - Request `/api/obo/recipients/<C's RepDID>` directly. It should return 403, and the log should
     show `obo.refused` with `not_in_downline`. Your own RepDID and a made-up one get the same 403.
2. Sign in to the store as A and follow a link. The banner should read "Shopping for B" and checkout
   should be prefilled with B's address.
3. Before paying, edit `obo_rep_id` in the URL to C and reload. The order must still be stamped with
   A as the payer.
4. Place the order. In Shopify admin, the order's additional details should show `__netfi_obo_type=obo`,
   `__obo_payer_rep_did=A` and B's wallet uuid.
5. If Flow is configured, its run log should show `allowed` from the validate endpoint.
6. **A's dashboard:** "Placed for others" lists the order with B's name.
7. **B's dashboard:** "Placed for me" (`placedForMeWhere`) lists it once the intake has ingested it. Show it however the comp-plan owner said it should (B's volume, A's, or
   both).
8. In ByDesign, check that the volume and commissions landed where the comp-plan owner said they
   would. If they didn't, stop: that's a commissions bug, not a display bug.

## Gotchas

- **The type key.** The theme writes `__netfi_obo_type`. AVA's listing read `__obo_type` / `obo_type`, so
  its type column was always empty. Read keys only through `config.attributes`.
- **A payer from the URL is a commission bug.** Don't add a fallback that reads `obo_rep_id` "when the
  attribute is missing". Missing means no attribution.
- **Shopify note attributes can be edited** by the customer in some checkout setups. That's why
  validation re-checks the downline after checkout instead of trusting the attributes.
- **No unverified-webhook attribution path.** Only attribute orders the intake received through a
  verified webhook (see AVA fix 1ame4r309zf).
- **PII in the URL.** The recipient's address and phone travel in the link. They end up in browser
  history and possibly in analytics. Don't log the URLs, and keep the store's analytics from
  recording query strings if you can.
- **Downline caching.** genealogy caches each rep's downline for 5 minutes. A rep who joined B's team a
  minute ago may be refused until the cache expires.
- **Orders ingested before the wrapper keep the payer as rep.** The intake never overwrites a stored rep.
  Re-attribute those once (set `rep_did` to null for rows with `__netfi_obo_type=obo`, then re-sync).
- **`direct` without parents refuses everyone.** That's deliberate: it can't tell a direct recruit from a
  deeper one.

## What OBO does not do

- **Enroll on behalf (EBO).** Registering a new person under a sponsor is the `ebo` package.
  `validateObo` answers `skipped` for EBO orders.
- **Decide commissions.** ByDesign does. The package records who paid and who the order was for.
