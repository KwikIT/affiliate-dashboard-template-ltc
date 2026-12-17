# Shared packages

Brand-agnostic foundations for affiliate dashboards. Each package is an npm workspace that this app
compiles from its TypeScript source (list it in `transpilePackages` in `next.config.ts`).

## Published packages

`@kwikit/bff-core` and `@kwikit/shopify-admin-client` are also published to GitHub Packages
(`npm.pkg.github.com`, private). The other packages are not published.

- **Build:** `npm run build:packages` runs tsup in both, into `dist/`: ESM (`.js`) and type
  declarations. `npm pack --dry-run -w @kwikit/<name>` lists what would ship: `dist/`, the
  README and (Shopify package) `SKILL.md`.
- **This repo never needs `dist/`.** The `exports` of both packages point at `dist/`, plus an
  `@kwikit/source` condition that points at `src/`. The template turns that condition on (tsconfig
  `customConditions`, Vitest's `ssr.resolve.conditions`, Next's webpack `conditionNames`, and
  `tsx --conditions` in the scripts), so a fresh clone typechecks, tests and builds without a build step.
  Other repos install the published build.
- **Publish:** push a tag `<package>@<version>` matching the package's `package.json` version, e.g.
  `bff-core@0.1.0`. [`.github/workflows/publish-packages.yml`](../.github/workflows/publish-packages.yml)
  runs the tests, builds and publishes that package. It can also be run by hand from the Actions tab.
- **Order: publish `bff-core` before `shopify-admin-client`.** The Shopify client depends on
  `@kwikit/bff-core` (`^0.1.0`), so installing it fails until a matching bff-core is in the registry.
  When both changed, publish bff-core, wait for the run to finish, then tag the Shopify client.
- **Installing elsewhere:** see "Install" in [shopify-admin-client/SKILL.md](shopify-admin-client/SKILL.md)
  (`.npmrc`, a classic GitHub token with `read:packages` as `NPM_TOKEN`).

| Package | What it is | Skill |
|---|---|---|
| [`@kwikit/bff-core`](bff-core) | HTTP transport (timeouts, retries, `Retry-After`), the FE error contract, cache with a pluggable store, safe logging | used by every client below |
| [`@kwikit/bydesign-client`](bydesign-client) | ByDesign (Freedom Web API) client for the standard endpoints, with normalizers; `/genealogy` for the downline; discovery command | [integrate-bydesign](bydesign-client/SKILL.md) |
| [`@kwikit/oidc-session`](oidc-session) | Rep login: OIDC relying party (PKCE, JWKS-verified ID tokens, silent SSO, logout) and the dashboard's own signed session with Redis-backed revocation; RepDID never from `sub` | [integrate-login](oidc-session/SKILL.md) |
| [`@kwikit/rep-scope`](rep-scope) | Central rep scope: the one RepDID resolver (session only, placeholders refused), a per-request scope (self, ByDesign downline loaded once, admin), query predicates for own / referred / placed-for-others / downline with a Drizzle adapter, `assertInScope` for upstream calls, `requireAdmin`, and a tripwire for unscoped files | [integrate-scope](rep-scope/SKILL.md) |
| [`@kwikit/netfi-wallet`](netfi-wallet) | NetFi (uWallet) issuer API: RS512 issuer token, client lookup, RepDID → wallet uuid (exact `external_id` match, hit-only cache) | [integrate-netfi-wallet](netfi-wallet/SKILL.md) |
| [`@kwikit/wallet`](wallet) | Wallet entry point: SSO through a pluggable gateway (NetFi issuer API via `netfi-wallet`, or an OAuth HTTP gateway as config), normalisers (`extractSsoUrl`, `extractRepDid`), link redaction for logs, status check, a balance interface ("not available" until a live source exists) and rep ↔ wallet linkage hooks | [integrate-wallet](wallet/SKILL.md) |
| [`@kwikit/netfi-subscriptions`](netfi-subscriptions) | Subscriptions (autoship): one normalised shape, a pluggable read-only source (NetFi once its API exists; a mock until then), tolerant normalisers, rep-scoped reads (own, downline, detail) through `rep-scope` | [integrate-subscriptions](netfi-subscriptions/SKILL.md) |
| [`@kwikit/obo`](obo) | Order on behalf of: downline authorization, recipient store links (theme contract), fail-closed order-attribute parsing, the Flow/ingest validation decision; payer always from the session | [integrate-obo](obo/SKILL.md) |
| [`@kwikit/ebo`](ebo) | Enroll on behalf of: sponsor must be the acting rep or in their downline (rep-scope), the store enrollment redirect (theme contract, strict encoding), market address formatters per country (CN reference); never writes to ByDesign, session stays the acting rep | [integrate-ebo](ebo/SKILL.md) |
| [`@kwikit/shopify-orders-intake`](shopify-orders-intake) | Shopify orders into Postgres: HMAC-verified webhooks per store (N stores), paged resumable re-sync, cancellations and refunds, attribution keys as config, volume only from ByDesign (or a recorded brand fallback), never from a price | [integrate-shopify-orders](shopify-orders-intake/SKILL.md) |
| [`@kwikit/shared-state`](shared-state) | Shared state across instances: Redis or in-memory KV with TTL-only writes, owner-token locks with renewal, fixed-window rate limit and a waiting throttle (from AVA `lib/sharedState.js`) | [use-shared-state](shared-state/SKILL.md) |
| [`@kwikit/sync-core`](sync-core) | Sync layer: local copy of ByDesign reps, downline, periods, volumes, ranks, commissions and order links (migrations, keyed on ByDesign ids, values never recalculated), locked job runner with run log and alerts, nightly reconciliation with a drift report, rep-scoped read helpers | [integrate-sync-layer](sync-core/SKILL.md) |
| [`@kwikit/shopify-admin-client`](shopify-admin-client) | Shopify Admin GraphQL client: access-token auth, retried reads, Shopify's in-200 errors mapped to the FE error contract, config per store; queries and loaders stay in the brand repo | [integrate-shopify-admin](shopify-admin-client/SKILL.md) |

## Rules

- **Only what's identical across brands.** Anything that differs (custom endpoints, period calendars,
  comp-plan rules, copy) stays in the brand repo or becomes config, until a third brand proves the pattern.
- **Each package has a `SKILL.md`** next to it: why it exists, what to ask the client, how to wire it,
  gotchas. That's what a new developer reads first.
- **Each package records its AVA review** (`AVA-REVIEW.md`): what was reused, superseded or left out, and why.
- Packages never import from the app (`@/…`).
- `npm run check:package-scope` (run in CI) fails if `bydesign-client` contains `api/Personal` or NetFi code,
  if `oidc-session` contains Clerk, ORDS, wallet or `manual:` code, or if `obo` contains Personal API, Clerk,
  ORDS, uWallet or China-address code (those are brand hooks), or if `ebo` contains Personal API, Clerk, ORDS, uWallet, NEWU
  or ByDesign enrollment calls (the store enrolls; CN address code is allowed there as the reference market formatter), or if `netfi-wallet` contains Personal API,
  Clerk, ORDS or Shopify code, or if `shopify-admin-client` names NEWU (or its store), ByDesign, NetFi,
  uWallet, Clerk or ORDS, or if `shopify-orders-intake` names NEWU, its store or metafield namespace, the
  Personal API, Clerk, uWallet, ORDS or placeholders, or if `sync-core` or `shared-state` name NEWU, the Personal API, NetFi,
  Clerk, uWallet or ORDS, or if `wallet` names NEWU, the Personal API, Clerk, Shopify, ByDesign or ORDS
  (gateways are config; NetFi is reached only through `netfi-wallet`), or if `netfi-subscriptions` names NEWU, the Personal API, Clerk, uWallet or ORDS.
