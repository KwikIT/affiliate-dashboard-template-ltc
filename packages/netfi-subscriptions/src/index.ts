// Subscriptions (autoship): one shape, a pluggable read-only source, rep-scoped reads.
// NetFi's subscription API isn't available yet: wire the mock (or nothing) until it is. See SKILL.md.

export type {
  OwnerType,
  Subscription,
  SubscriptionFrequency,
  SubscriptionItem,
  SubscriptionOrderRef,
  SubscriptionOwner,
  SubscriptionSource,
  SubscriptionStatus,
} from "./types";
export {
  DEFAULT_FIELDS,
  normalizeDate,
  normalizeDecimal,
  normalizeFrequency,
  normalizeStatus,
  normalizeSubscription,
  normalizeSubscriptions,
  type NormalizeOptions,
  type SubscriptionFields,
} from "./normalize";
export {
  countByStatus,
  createSubscriptionsService,
  type SubscriptionsService,
  type SubscriptionsServiceDeps,
  type SubscriptionsStatus,
  type TeamOptions,
} from "./service";
export { unavailableSubscriptionSource } from "./sources/unavailable";
export { createMockSubscriptionSource, type MockSourceOptions } from "./sources/mock";
export { SUBSCRIPTION_FIXTURE } from "./fixture";
