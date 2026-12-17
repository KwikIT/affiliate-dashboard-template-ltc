# AVA review: subscriptions

What we did with AVA's subscription logic when building `@kwikit/netfi-subscriptions`.

Source: the LTC-3096 brief (AVA reference section). AVA's source was not re-read for this package.

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `lib/byDesign.js` `fetchActiveSubscriptions` | not reused | Only called from the unmounted `routes/reports.js`; never ran in AVA. If a brand's subscriptions live in ByDesign, write a ByDesign `SubscriptionSource` instead |
| `/subscriptions` route in `src/App.jsx` | not reused | UI stub only, no data |
| Everything else | built fresh | Shape, normalisers, rep-scoped service and mock source are new (epic F7: not present in AVA) |
