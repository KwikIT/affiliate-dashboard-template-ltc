import type { Metadata } from "next";
import { Suspense } from "react";
import { BffError, log } from "@kwikit/bff-core";
import { requireAuth } from "@/lib/auth";
import { getData, getMe, RANKS, autoshipById } from "@/lib/data";
import { SHOW_MOCK_FEATURES } from "@/lib/features";
import { loadPersonalOrders } from "@/server/bff/loaders/personalOrders";
import { repName } from "@/server/bff/loaders/rep";
import { rowContext, toRow, type OrderRow } from "../_shared/rows";
import { PersonalOrdersClient, type MeProps } from "./PersonalOrdersClient";

export const metadata: Metadata = { title: "Personal Orders" };

// Live from Shopify (API27). Without Shopify env vars (CI, a fresh checkout) it shows the mock dataset.
export default async function Page() {
  const { repDid, sessionUser } = await requireAuth();
  const name = repName(sessionUser);

  let rows: OrderRow[] = [];
  let me: MeProps;
  let loadError: string | null = null;

  try {
    const live = await loadPersonalOrders({ repId: repDid, email: sessionUser.email, name });
    rows = live.orders;
    me = {
      name,
      id: repDid,
      rank: null,
      orderCount: live.totals.count,
      lastOrderDate: live.totals.lastOrder,
      currency: live.totals.currency ?? undefined,
      nextAutoship: live.totals.nextAutoship,
      autoshipProduct: null,
    };
  } catch (err) {
    // The mock fallback only with the mock features on (src/lib/features.ts); otherwise the error shows.
    if (SHOW_MOCK_FEATURES && err instanceof BffError && err.code === "NOT_CONFIGURED") {
      ({ rows, me } = mockPersonalOrders());
    } else {
      if (!(err instanceof BffError && err.code === "NOT_CONFIGURED")) log("error", "personal_orders_failed", { code: err instanceof BffError ? err.code : "INTERNAL" });
      loadError = err instanceof BffError ? err.message : new BffError("INTERNAL").message;
      me = { name, id: repDid, rank: null, orderCount: 0, lastOrderDate: null, nextAutoship: null, autoshipProduct: null };
    }
  }

  return (
    <Suspense fallback={<main className="nf-main"><div className="nf-skeleton" style={{ height: 32, width: 240 }} /><div className="nf-skeleton" style={{ height: 320 }} /></main>}>
      <PersonalOrdersClient rows={rows} me={me} loadError={loadError} />
    </Suspense>
  );
}

function mockPersonalOrders(): { rows: OrderRow[]; me: MeProps } {
  const ds = getData();
  const me = getMe(ds);
  const ctx = rowContext(ds);
  const as = me.autoshipId ? autoshipById(ds)[me.autoshipId] : null;
  return {
    rows: ds.orders.filter((o) => o.buyerId === me.id && o.status !== "Void").map((o) => toRow(o, ctx)),
    me: {
      name: me.name,
      id: me.id,
      rank: RANKS[me.paidAsRankIdx].name,
      orderCount: me.orderCount,
      lastOrderDate: me.lastOrderDate,
      nextAutoship: as?.status === "Active" ? as.nextDate : null,
      autoshipProduct: as?.productName ?? null,
    },
  };
}
