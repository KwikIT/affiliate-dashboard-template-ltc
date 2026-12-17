import type { Metadata } from "next";
import { requireAuth } from "@/lib/auth";
import { AutoshipClient } from "./AutoshipClient";

export const metadata: Metadata = { title: "Autoship" };
export const dynamic = "force-dynamic";

// Autoship from ByDesign (F7 phase A): the rep's own autoship orders and the downline's active subscriptions,
// live through GET /api/subscriptions/orders and /api/subscriptions/team (rep-scope). The NetFi page
// (/orders/subscriptions, still on the mock) replaces this once NetFi's API is wired.
export default async function Page() {
  await requireAuth();
  return <AutoshipClient />;
}
