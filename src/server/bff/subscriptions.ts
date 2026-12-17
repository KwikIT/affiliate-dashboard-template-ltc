// The subscriptions service the app uses (@kwikit/netfi-subscriptions), one per server instance.
//
// NetFi's subscription API isn't available yet (LTC-3096), so the only source is a mock built from the
// seeded dataset in src/lib/data, and the scope is the dataset's rep with the dataset's downline. When
// the NetFi source exists: pass it as `source`, and build the scope from the session (rep-scope
// scopeFromSession + ByDesign genealogy) instead of mockSubscriptionScope().

import { createMockSubscriptionSource, createSubscriptionsService, type SubscriptionsService } from "@kwikit/netfi-subscriptions";
import { scopeConfig, scopeFor, type DownlineLoader, type RepScope } from "@kwikit/rep-scope";
import { getData } from "@/lib/data";
import { downline } from "@/lib/data/queries";
import type { Dataset } from "@/lib/data/types";

let service: SubscriptionsService | undefined;

export function subscriptionsService(): SubscriptionsService {
  service ??= createSubscriptionsService({ source: createMockSubscriptionSource({ name: "mock-dataset", records: datasetRecords(getData()), live: true }) });
  return service;
}

// The dataset's signed-in rep, with the dataset's downline (REP_SCOPE_TREE_RULE still applies).
export function mockSubscriptionScope(): RepScope {
  const ds = getData();
  return scopeFor(ds.meId, { genealogy: datasetGenealogy(ds), config: scopeConfig() });
}

// Dataset autoships as raw upstream records, so the mock goes through the package's normalisers.
// Customer autoships belong to their sponsor (repDid); amounts are per shipment, item values per unit.
function datasetRecords(ds: Dataset): unknown[] {
  const custById = new Map(ds.customers.map((c) => [c.id, c]));
  const repById = new Map(ds.reps.map((r) => [r.id, r]));
  return ds.autoships.map((a) => {
    const repDid = a.ownerType === "rep" ? a.ownerId : custById.get(a.ownerId)?.sponsorId;
    return {
      id: a.id,
      repDid,
      ownerType: a.ownerType,
      ownerId: a.ownerId,
      ownerName: a.ownerName,
      status: a.status,
      frequency: a.frequency,
      createdOn: a.createdDate,
      lastOrderOn: a.lastDate,
      nextBillingOn: a.nextDate,
      cancelledOn: a.cancelledDate,
      successfulOrders: a.successfulOrders,
      currency: "USD",
      amount: (a.amount * a.qty).toFixed(2),
      market: (repDid ? repById.get(repDid)?.market : null) ?? null,
      items: [{ sku: a.sku, name: a.productName, quantity: a.qty, unitPrice: a.amount.toFixed(2), qv: String(a.qv), cv: String(a.cv) }],
    };
  });
}

// The dataset's downline (everyone below the signed-in rep, minus cancelled reps), shaped like ByDesign genealogy.
function datasetGenealogy(ds: Dataset): DownlineLoader {
  return {
    async loadDownline(repDid) {
      if (repDid !== ds.meId) return [];
      return downline(ds).map((r) => ({ repDid: r.id, firstName: r.first, lastName: r.last, parentRepDid: r.sponsorId, email: null }));
    },
  };
}
