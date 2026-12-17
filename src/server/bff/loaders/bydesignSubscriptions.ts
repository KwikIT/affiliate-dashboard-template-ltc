// Subscriptions pages (F7, phase A): live from ByDesign, for the signed-in rep or someone in their downline
// (rep-scope). See ../bydesign/subscriptions.ts for what each endpoint returns. Read-only, nothing computed.

import { BffError } from "@kwikit/bff-core";
import type { ByDesignClient } from "@kwikit/bydesign-client";
import { assertInScope, type RepScope } from "@kwikit/rep-scope";
import {
  getActiveSubscriptions, getSubscriptionOrders, type ActiveSubscriptions, type SubscriptionOrders, type SubscriptionWindow,
} from "@/server/bff/bydesign/subscriptions";

// Default window: the last 90 days up to tomorrow (ByDesign's end date is exclusive of later that day).
export const DEFAULT_WINDOW_DAYS = 90;
// Longest window a request may ask for.
export const MAX_WINDOW_DAYS = 731;

export interface SubscriptionsQuery {
  repDid?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}

interface Deps {
  bd: ByDesignClient;
  scope: RepScope;
  today?: Date;
}

export async function loadSubscriptionOrders({ bd, scope, today }: Deps, query: SubscriptionsQuery = {}): Promise<SubscriptionOrders & { window: SubscriptionWindow }> {
  const rep = await target(scope, query.repDid);
  const window = resolveWindow(query, today);
  return { ...(await getSubscriptionOrders(bd, rep, window)), window };
}

export async function loadTeamSubscriptions({ bd, scope, today }: Deps, query: SubscriptionsQuery = {}): Promise<ActiveSubscriptions & { repDid: string; window: SubscriptionWindow }> {
  const rep = await target(scope, query.repDid);
  const window = resolveWindow(query, today);
  return { repDid: rep, ...(await getActiveSubscriptions(bd, rep, window)), window };
}

async function target(scope: RepScope, repDid: string | null | undefined): Promise<string> {
  return repDid?.trim() ? assertInScope(scope, repDid) : scope.self;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function resolveWindow(query: SubscriptionsQuery, today = new Date()): SubscriptionWindow {
  const day = 86_400_000;
  const endDate = query.endDate || new Date(today.getTime() + day).toISOString().slice(0, 10);
  const startDate = query.startDate || new Date(Date.parse(endDate) - (DEFAULT_WINDOW_DAYS + 1) * day).toISOString().slice(0, 10);
  if (!DATE.test(startDate) || !DATE.test(endDate)) throw new BffError("BAD_REQUEST");
  const start = Date.parse(startDate);
  const end = Date.parse(endDate);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || end - start > MAX_WINDOW_DAYS * day) throw new BffError("BAD_REQUEST");
  return { startDate, endDate };
}
