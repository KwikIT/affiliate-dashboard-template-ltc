# @kwikit/shared-state

Shared state for jobs and routes that run on several server instances: the coordination primitive under
the sync layer.

- **Key-value, TTL-only** (`get`, `set`, `setIfAbsent`, `del`): JSON values, every write has a TTL.
  State that must survive belongs in Postgres.
- **Locks** (`acquireLock`, `withLock`, `isLocked`): owned by a random token, expire on their own, only the
  owner can release or extend. `withLock` renews while the work runs and aborts a signal if the lock is lost.
- **Rate limit** (`rateLimit`, `throttle`): a fixed window counter shared by every instance; `throttle`
  waits for a free slot (e.g. before every ByDesign call during a backfill).

Backends: Redis (`createSharedState({ redis })`, any ioredis client) for production, memory for development
and tests (`kind` says which one the app got). Framework-free, no dependencies.

Lifted from AVA's `lib/sharedState.js`. The skill is [use-shared-state](SKILL.md). The AVA review is in
[AVA-REVIEW.md](AVA-REVIEW.md).
