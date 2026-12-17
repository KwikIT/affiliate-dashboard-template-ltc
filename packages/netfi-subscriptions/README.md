# @kwikit/netfi-subscriptions

Subscriptions (autoship) for affiliate dashboards: one normalised `Subscription` shape, a pluggable
read-only `SubscriptionSource`, tolerant normalisers, and rep-scoped reads (`mine`, `team`, `get`)
through `@kwikit/rep-scope`.

NetFi's subscription API isn't available yet (LTC-3096 is blocked on it). Until it is, use
`createMockSubscriptionSource` in development, or no source (the page stays hidden).

```ts
import { createSubscriptionsService, createMockSubscriptionSource, SUBSCRIPTION_FIXTURE } from "@kwikit/netfi-subscriptions";

const subscriptions = createSubscriptionsService({ source: createMockSubscriptionSource({ records: SUBSCRIPTION_FIXTURE }) });
await subscriptions.mine(scope);      // the rep's own autoship
await subscriptions.team(scope);      // own + downline reps + their customers
await subscriptions.get(scope, id);   // 403 out of scope, 404 unknown
subscriptions.status();               // { source, live, actions: false }
```

| Export | What it does |
|---|---|
| `createSubscriptionsService` | Rep-scoped reads; filters the source's answer by `repDid` again; logs `subscriptions.list` |
| `normalizeSubscription(s)` | Any record → `Subscription`, or null when it can't be scoped (no id / RepDID) |
| `normalizeStatus`, `normalizeFrequency`, `normalizeDate`, `normalizeDecimal` | Field normalisers; unknown → `unknown` / null, never a guess |
| `DEFAULT_FIELDS` | Accepted key spellings per field (extend with `fields`) |
| `createMockSubscriptionSource`, `SUBSCRIPTION_FIXTURE` | In-memory source over raw records; not live by default |
| `unavailableSubscriptionSource` | The default: not live, reads answer `NOT_CONFIGURED` |
| `countByStatus` | Counts for the summary tiles |

How to wire it, what to ask the client and NetFi, and the gotchas: [SKILL.md](SKILL.md).
