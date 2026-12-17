# AVA review: enroll on behalf of (EBO)

What we did with each piece of AVA's EBO when building `@kwikit/ebo`.

Reviewed from the task (LTC-3099) and the AVA review already done for `@kwikit/obo`
(`newulife/AVA-Affiliate-Dashboard` `main` @ `9c94da0`, `ava-theme` `main` @ `249d586`).
**The AVA source itself was not available when this package was written** (see "Still to check").

Verdicts: **reused**, **superseded**, **brand repo**, **left behind** (same meaning as in obo's review).

## Links: `server/src/lib/oboLinks.js`, `lib/buildShareLinks.js`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `buildEboParams` | reused | `enrollParams` / `buildEnrollLink`. Same params, same order as the task's contract |
| `storeUrl` encoding, `buildOboIdentityParams`, `ADDRESS_PARAMS`, `fullName` | reused | Imported from `@kwikit/obo` (one copy of the encoding) |
| China hard-coded: `enrollment_country=CN`, district in front of `enrollment_address1`, `CN_PROVINCE_CODES` | superseded | A `MarketFormatter` per country (`formatterRegistry`). CN is the reference: `cnFormatter`, `CN_PROVINCE_CODES`, `cnProvinceCode` |
| `normalizePhone` (+86 for bare 11-digit mainland numbers) | reused | `cnMobilePhone`, the CN formatter's `normalizePhone`. Other markets: E.164 by default |

## Routes: `POST /api/obo/enroll-link`

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| Acting rep from the session, sponsor from the body, `findDownlineMember` check | reused | `enrollOnBehalf` + `authorizeEbo`, on rep-scope's scope (`canAccess(…, "downline")`), so EBO follows the same tree rule as every other access |
| `enrollmentBaseUrl()` in `lib/obo.js` (admin `enrollBaseUrl`, else `ENROLLMENT_BASE_URL`) | reused | `enrollmentBaseUrl` / `eboConfig`. Fails loudly on a non-absolute URL |
| `emailHasAccount` | brand repo | The optional `emailHasAccount` hook (Shopify customer lookup lives in the brand) |
| ByDesign enrollment (`GetTermsForEnrollment`, `AgreeToTerms`, create rep) | left behind | Terms and rep creation happen in the store's enrollment. The dashboard never writes to ByDesign |

## Validation: `validateObo` for EBO (Shopify Flow)

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| Sponsor check and "email already has an account" after checkout | left behind (for now) | Not in LTC-3099's acceptance criteria. `@kwikit/obo`'s `validateObo` still answers `skipped` for EBO. Add a `validateEbo` here if the brand keeps the Flow check |

## New in the package (not in AVA)

- A refusal log (`ebo.refused`) from one place, and an `ebo.link_built` log with no PII.
- `buildEnrollLink` takes an `AuthorizedSponsor` (from `authorizeEbo`) and throws if it was authorized for
  another acting rep, so a raw sponsor id from the form can't reach a link.
- Server-side form check (`validateCustomer`) plus the market's own check (CN: a province we can map).

## Still to check against AVA's source

- `cnFormatter` follows the task's description of AVA's output. The CN test (`formatters.test.ts`,
  "reproduces AVA's output") should be compared with AVA's `buildEboParams` fixture: the district
  separator (none here), the province names accepted, and whether AVA sent `enrollment_address2`.
