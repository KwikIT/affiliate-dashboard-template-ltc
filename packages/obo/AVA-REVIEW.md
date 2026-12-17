# AVA review: order on behalf of (OBO)

What we did with each piece of AVA's OBO when building `@kwikit/obo`.

Reviewed:
- `newulife/AVA-Affiliate-Dashboard`, `main` @ `9c94da0`;
- the theme, `ava-theme` `main` @ `249d586`.

Verdicts:
- **reused**: the logic was carried over, possibly cleaned up;
- **superseded**: we do it differently, for the reason given;
- **brand repo**: brand-specific, so it belongs in the brand's own code;
- **left behind**: not carried over;
- **other package**: belongs to another shared package.

## Links: `server/src/lib/oboLinks.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `storeUrl` (strict percent-encoding, skip empty and existing params) | reused | `links.ts` `storeUrl`. Same output (snapshot test with AVA's fixture) |
| `buildOboOrderParams`, `ADDRESS_PARAMS`, `fullName` | reused | `orderParams`, `ADDRESS_PARAMS`, `fullName` |
| `buildOboIdentityParams` (all three or null) | superseded | `identityParams` returns each value when known, as AVA's recipients route actually did. The rep session may have no wallet uuid |
| `normalizePhone`, which adds `+86` to bare 11-digit numbers | brand repo | The package defaults to E.164 only (`e164Phone`). Brands pass their own `normalizePhone` |
| `buildEboParams`, `CN_PROVINCE_CODES` | other package | EBO (`ebo` package) |

## Routes: `server/src/routes/obo.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `GET /obo/recipients/:repDid`: payer from the session, `findDownlineMember`, best-effort Shopify and wallet lookups, one link per address, `eligible: false` without a store URL | reused | `recipientOptions`. Returns a status the app maps to 403, 200 or 502 (every refusal is 403, so a 404 never reveals whether a rep exists). Shopify and wallet lookups are the `lookupRecipient` hook |
| Store URL from the per-store OBO URL, then the admin setting, then `SHOPPING_BASE_URL` | superseded | One `OBO_STORE_URL`. An admin override is app config if a brand needs it |
| `POST /obo/validate` (Shopify Flow, `X-OBO-Secret`, constant-time compare, 502 on upstream failure) | reused | `validateObo` and `secretMatches`. The route stays in the app (see the skill) |
| `validateObo` for OBO: wallet uuid → rep via ORDS, then the downline check | reused | `validateObo`. ORDS is the `resolveRecipientRepDid` hook. The result now names `payerRepDid` and `recipientRepDid`, so the intake can attribute from it (`attributeOboOrder`) |
| `validateObo` for EBO (sponsor check, email already has an account) | other package | `ebo`. `validateObo` answers `skipped` |
| `POST /obo/enroll-link` | other package | `ebo` |
| `GET /obo/orders`: JSONB `@>` match on `__obo_payer_rep_did` | reused | `placedForOthers` (a `@kwikit/rep-scope` predicate; `placedForOthersWhere` for Drizzle) and `summarizePlacedOrder` |
| …which read the type from `__obo_type` / `obo_type` | left behind (bug) | The theme writes `__netfi_obo_type`. The type is read through `config.attributes` only |
| …which took the rep from `resolveRepDid` (session, else profile `kwikApexId`) | superseded | The session's RepDID only. The profile fallback could resolve to the `MH-…` placeholder |
| `onOrAfterCutoff` (reporting cutoff) on the listing | brand repo | A brand's reporting rule. The app adds it to its query |

## Picker search: `server/src/routes/downline.js`

`GET /obo/customers/search?q=`, which feeds the `/order-behalf` page's list.

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| ByDesign downline for the session's RepDID (`searchDownline`) | reused | `genealogy.searchDownline`, called straight from the app's search route. The package adds nothing on top |
| Fallback to customers from orders attributed to the rep, when ByDesign errors or returns nobody | left behind | It lists people outside the downline (names and emails) who then get refused by `/obo/recipients`. A privacy leak and a dead end. On error, the picker shows an error |
| Fallback to the local sponsor tree (`user_profiles` recursive query, "temporary, requested by the business") | left behind | Same reason. The downline must come from ByDesign |
| "Unavailable" when the session has no wallet uuid | left behind | `/obo/recipients` didn't require it, so the two endpoints disagreed. The wallet is optional (`identityParams` leaves it out) |
| `shopOnBehalfUrl` / `enrollOnBehalfUrl` per row | left behind | The page never used them; it takes the link from `/obo/recipients` |
| Avatars from Clerk, AVA profile email enrichment | brand repo | The genealogy `enrich` hook, if a brand wants it |

## Page: `src/components/mockups/growth-hub/OrderOnBehalf.jsx`

Ported to the template as `/orders/on-behalf` (search with 300 ms debounce, quick-select chips, one
expanded row, radio buttons per saved address, one order button). The "Register for another" button
belongs to EBO and is not ported.

## Downline: `server/src/lib/obo.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `loadDownline`, `searchDownline`, `findDownlineMember` | reused (earlier) | `@kwikit/bydesign-client/genealogy`, cached per rep. `authorizeObo` sits on top of it |
| `emailHasAccount`, `enrollmentBaseUrl` | other package | EBO |
| `dashboardBaseUrl(req)` | superseded | The app passes `profileUrl` |
| Sponsor-tree fallback when ByDesign errors (`downline.obo.test.js`) | left behind | The downline must come from ByDesign. On error, OBO refuses (the route answers 502) and never falls back to a local tree |

## Theme contract: `ava-theme`

| Theme piece | What we took |
|---|---|
| `assets/enrollment-obo-context.js`: URL param → cart attribute mapping, payer from `apex.rep_id` | The attribute names (`DEFAULT_ATTRIBUTE_NAMES`) and the per-param "read by" table in the skill |
| `normalizeUuid` (`[A-Za-z0-9-]{1,64}`), `normalizeProfileUrl` (http/https) | Documented in the skill. `orderParams` already drops non-http profile URLs |
| `snippets/obo-session.liquid`: banner, "incomplete" checkout block, 2 h session TTL | The UI contract and gotchas in the skill |

## New in the package (not in AVA)

- **Fail-closed parsing** (`readOboAttributes`): an attribute repeated with different values, an unknown
  type, or a missing payer, recipient or sponsor gives `invalid`. AVA's `attr()` took the first match.
- **`OBO_TREE_RULE=direct`**, for brands that only allow ordering for direct recruits. It refuses everyone
  when the downline source has no parents.
- **A refusal log** (`obo.refused`) for every denied attempt, from one place.

## Tests

AVA's `routes/obo.test.js` cases for OBO are ported:
- validate: allowed, outside the downline, 502 on upstream failure, secret check;
- recipients: no Shopify customer, no wallet, lookup errors, outside the downline, links per address.

They live in `src/__tests__/`. The EBO and enroll-link cases move to `ebo`. The sponsor-tree fallback
cases in `downline.obo.test.js` are dropped on purpose (see above).
