// Sample raw records for the mock source and the tests. Mixed spellings on purpose (camelCase,
// snake_case, nested items, a customer row, an unknown status, a broken row) so the mock goes through
// the same normalisers a live source will. Ids and names are made up.
//
// Tree (same as rep-scope's tests): A recruited B1 and B2; B3 is under B1. C1 is in another tree.

export const SUBSCRIPTION_FIXTURE: readonly unknown[] = [
  {
    id: "sub-a-1",
    repDid: "A",
    ownerName: "Rep A",
    status: "Active",
    frequency: "Monthly",
    createdAt: "2025-01-15T10:00:00Z",
    lastOrderDate: "2026-11-15",
    nextBillingDate: "2026-12-15",
    successfulOrders: 23,
    currency: "usd",
    amount: "149.95",
    market: "us",
    items: [{ sku: "10100", name: "Product One", qty: 1, unitPrice: "149.95", qv: "150", cv: "120" }],
    orderRefs: [{ system: "Shopify", id: "1001" }],
  },
  {
    subscription_id: "sub-a-cust-1",
    sponsor_rep_did: "A",
    customer_id: "cust-9",
    customer_name: "Customer Nine",
    state: "on_hold",
    interval_unit: "months",
    interval_count: 2,
    next_billing_date: "2027-01-03",
    amount: 79,
    items: [{ product_code: "10360", quantity: "2" }],
  },
  { id: "sub-b1-1", repDid: "B1", status: "payment_failed", frequency: "every 4 weeks", nextBillingDate: "2026-12-05" },
  { id: "sub-b2-1", repDid: "B2", status: "canceled", frequency: "Bimonthly", cancelledAt: "2026-10-01" },
  { id: "sub-b3-1", repDid: "B3", ownerType: "customer", ownerId: "cust-3", status: "ACTIVE", frequency: "monthly" },
  { id: "sub-b3-2", repDid: "B3", status: "pending_review", frequency: "whenever" },
  { id: "sub-c1-1", repDid: "C1", status: "active", frequency: "monthly" },
  // Dropped by the normaliser: no RepDID, so it can't be scoped.
  { id: "sub-orphan", status: "active" },
];
