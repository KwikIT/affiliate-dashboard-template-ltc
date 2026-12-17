# @kwikit/shopify-admin-client

Shopify Admin GraphQL client for affiliate dashboards. Plumbing only.

- **Client** (`createShopifyAdminClient`): `query<T>(gql, variables)` and `ping()` against
  `https://<shop>/admin/api/<version>/graphql.json` with the `X-Shopify-Access-Token` header (a fixed
  token: `shpat_…` or `shpca_…`; no token refresh). Reads are retried on 429/5xx (bff-core transport);
  mutations are refused (a check on the start of the document, see the skill's "Known limitations").
- **Errors**: Shopify's in-200 errors are mapped to `BffError`s: `THROTTLED` → `UPSTREAM_RATE_LIMITED`,
  `ACCESS_DENIED` (missing scope) and 401/403 → `UPSTREAM_DENIED`, anything else (including unapproved
  protected customer data fields) → `UPSTREAM_ERROR`. Partial data next to errors is never returned.
- **Config** (`shopifyAdminConfig`): `SHOPIFY_SHOP_DOMAIN` (myshopify.com), `SHOPIFY_ADMIN_ACCESS_TOKEN`,
  `SHOPIFY_API_VERSION` (required, no default). Null when unset; throws on a malformed domain or version.
  One store per config.
- **Helpers**: `searchValue` (quote input in search queries), `legacyId` / `toGid`, and the
  `ShopifyPage<T>` / `ShopMoney` types.

No queries, loaders or rep resolution: those are per widget and live in the brand repo.
Framework-free. The AVA review is in [AVA-REVIEW.md](AVA-REVIEW.md).

## Install

Published to GitHub Packages as ESM with type declarations, for Node 20+ (Next.js, or Express and plain
Node as ES modules). Needs `.npmrc` pointing `@kwikit` at `https://npm.pkg.github.com` and an
`NPM_TOKEN` (classic GitHub token with `read:packages`):

```bash
npm i @kwikit/shopify-admin-client @kwikit/bff-core
```

The skill, [integrate-shopify-admin](SKILL.md), has the full steps: prerequisites, what to ask the client,
install (local, Vercel, Azure DevOps, Docker), a smoke test that fetches one order, wiring, and a worked
loader. Copy it to `.claude/skills/integrate-shopify-admin/SKILL.md` in the consuming repo.

## Build and publish

`npm run build:packages` at the template root builds `dist/` with tsup. The
`.github/workflows/publish-packages.yml` workflow publishes on a `shopify-admin-client@<version>` tag,
**after** `@kwikit/bff-core` at a matching version is published (see [../README.md](../README.md)).
