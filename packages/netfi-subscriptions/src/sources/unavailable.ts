import { BffError } from "@kwikit/bff-core";
import type { SubscriptionSource } from "../types";

// The default until a brand wires a real source: not live, so the UI hides subscriptions. Reading
// from it is a wiring mistake and answers NOT_CONFIGURED, never an empty list.
export const unavailableSubscriptionSource: SubscriptionSource = {
  name: "none",
  live: false,
  async listForReps() {
    throw new BffError("NOT_CONFIGURED", { upstream: "subscriptions" });
  },
  async get() {
    throw new BffError("NOT_CONFIGURED", { upstream: "subscriptions" });
  },
};
