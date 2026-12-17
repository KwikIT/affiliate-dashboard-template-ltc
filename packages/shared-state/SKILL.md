---
name: use-shared-state
description: Use when an affiliate dashboard needs a lock, a rate limit or a short-lived flag shared by every server instance (sync jobs, cron routes, ByDesign backfills, webhook de-duplication), or when wiring Redis for them.
---

# Use shared state

## Why this exists

On Vercel (or any host with several instances) a module-level variable is per instance. Two cron calls can
start the same nightly sync on two instances; two backfill workers can each think they're under ByDesign's
rate limit. AVA solved this once in `lib/sharedState.js` (Redis, in-memory fallback, TTL-only writes, locks,
rate limit). This package is that module, typed and tested, so every brand gets the same primitive.

## Before you start: what to ask the client

| Question | Why it matters | Where it goes |
|---|---|---|
| **What is ByDesign's API rate limit for our account?** | `throttle` enforces it across every instance; too high and ByDesign throttles the whole account, live screens included | The `limit`/`windowMs` you pass to `throttle` (NEWU: `SYNC_BYDESIGN_RATE_LIMIT`, default 2/s until ByDesign confirms) |
| **How long does the longest job run?** (from the first backfill, see integrate-sync-layer) | The lock TTL must cover it with margin, or a second run starts while the first is still going | `withLock(name, { ttlMs })` (sync runner: `lockTtlMs`, default 15 min, renewed while running) |
| Is there a managed Redis for this brand (and for each environment)? | Without it every instance has its own locks and limits | `REDIS_URL` (+ `REDIS_KEY_PREFIX` when it's shared). NEWU's sync refuses to run when deployed without it |

The other sync answers (period close time, root RepDID, alert channel) are in integrate-sync-layer.

## Wire it

```ts
// src/server/sharedState.ts (NEWU's real file)
import { Redis } from "ioredis";
import { createSharedState } from "@kwikit/shared-state";

const client = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL, { commandTimeout: 2_000, maxRetriesPerRequest: 1 }) : undefined;
export const sharedState = createSharedState({ redis: client, prefix: `${process.env.REDIS_KEY_PREFIX || "nul-dashboard:"}state:` });
// sharedState.kind === "memory" when deployed is a bug: the sync refuses to run then.
```

Use the same `REDIS_URL` as session revocation (integrate-login). The prefix keeps brands and environments
apart in one Redis. Other clients (node-redis, @upstash/redis) need a two-method adapter: `get(key)` and
`eval(script, numKeys, ...args)`.

## Use it

| Need | Call |
|---|---|
| Only one nightly sync at a time | `await sharedState.withLock("sync", { ttlMs: 15 * 60_000 }, async (signal) => …)` → `{ acquired: false }` means another run holds it: don't wait, don't queue |
| Stay under ByDesign's limit across workers | `await sharedState.throttle("bydesign", { limit: 5, windowMs: 1_000 })` before every call |
| Answer 429 from a route | `const r = await sharedState.rateLimit(\`otp:${ip}\`, { limit: 5, windowMs: 60_000 })`, then `Retry-After: r.retryAfterMs / 1000` |
| Process a webhook once | `if (!(await sharedState.setIfAbsent(\`webhook:${id}\`, true, 24 * 3_600_000))) return` |
| Keep a cursor between cron calls | `set("backfill:cursor", { page }, 7 * 86_400_000)` (TTL is mandatory) |

## Gotchas

- **TTL is mandatory.** `set` without a positive TTL throws. That's the point: nothing accumulates forever.
- **Pick the lock TTL from the job's real length.** `withLock` renews every third of the TTL. If the process
  dies, the lock frees itself after one TTL.
- **Check the signal.** When renewal fails (Redis blip, takeover) `signal.aborted` turns true and the result
  has `lostLock: true`. Long loops should stop at the next item.
- **Redis down means errors, not "allowed".** Every call throws when Redis does. Locks and rate limits fail
  closed: the job doesn't run rather than run twice.
- **Fixed window, not sliding.** Up to `2 × limit` calls can land around a window edge. Set the limit with that margin.
- **Memory backend = one instance.** Fine for `next dev` and tests, wrong for production.
