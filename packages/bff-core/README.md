# @kwikit/bff-core

Plumbing shared by every upstream client (ByDesign, Shopify, NetFi):

- `request`: fetch with a timeout per attempt, retries with backoff for calls that are safe to repeat,
  `Retry-After` honoured (capped at 5 s), one log line per attempt.
- `BffError` / `errorResponse`: the error contract the FE receives, `{ error: { code, message, retryable } }`.
  Upstream details are logged, never returned.
- `createCache`: short-lived cache that merges concurrent loads and never caches failures. In-memory by
  default; pass a `CacheStore` (e.g. Redis) to share entries between instances.
- `log`: one JSON line per event, filtered by `LOG_LEVEL`. Never pass headers, bodies or query strings.
- `requireHttps`: rejects plain-http base URLs, so credentials never travel unencrypted.
- `@kwikit/bff-core/testing`: a real local HTTP server for client tests.

There's no skill for this package on its own: each client's skill (e.g. `integrate-bydesign`) covers it.

Published to GitHub Packages as ESM with type declarations, for Node 20+. Install it next to the client
that needs it (e.g. `npm i @kwikit/shopify-admin-client @kwikit/bff-core`); the `integrate-shopify-admin`
skill has the `.npmrc` and token steps. It's published before `@kwikit/shopify-admin-client`, which
depends on it.
