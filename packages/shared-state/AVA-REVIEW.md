# AVA review: shared state

What we did with AVA's `lib/sharedState.js` when building `@kwikit/shared-state`.

Task LTC-3100 says to reuse it as is. **The AVA source was not available when this package was written**:
it was rebuilt from the task's description (Redis or in-memory KV, TTL-only writes, locks, rate limit,
three test suites). See "Still to check".

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| Redis client with in-memory fallback | reused | `createSharedState({ redis })`; no `redis` → memory. `kind` exposes which one, so the app can refuse memory in production |
| TTL-only writes | reused | `set`/`setIfAbsent` throw without a positive TTL |
| Locks | reused | `acquireLock` (SET NX PX with a random token), owner-only release and extend (Lua compare-and-delete / compare-and-expire), plus `withLock` with renewal and an abort signal (new) |
| Rate limit | reused | `rateLimit` (INCR + PEXPIRE in one script, fixed window), plus `throttle` that waits for a slot (new, for backfills) |
| Three test suites | reused (intent) | `kv.test.ts`, `lock.test.ts`, `rateLimit.test.ts`. Each runs on memory, and on a real Redis when `SHARED_STATE_TEST_REDIS_URL` is set |

## Still to check

- Compare the API names and key layout with `lib/sharedState.js` when the AVA repo is available. If AVA code
  will share a Redis with this package, the key prefixes must not collide.
- Port any case AVA's three suites cover that ours don't.
