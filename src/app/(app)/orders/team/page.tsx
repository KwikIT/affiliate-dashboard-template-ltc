import type { Metadata } from "next";
import { requireAuth } from "@/lib/auth";
import { TeamOrdersClient } from "./TeamOrdersClient";

export const metadata: Metadata = { title: "Team Orders" };
export const dynamic = "force-dynamic";

// Shopify orders of the rep's downline, from the back-office DB (GET /api/orders/team, scoped by rep-scope).
export default async function Page() {
  await requireAuth();
  return <TeamOrdersClient />;
}
