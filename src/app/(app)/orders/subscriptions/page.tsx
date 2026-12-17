import type { Metadata } from "next";
import { getData, getMe } from "@/lib/data";
import { loadSubscriptions } from "@/server/bff/loaders/subscriptions";
import { SubscriptionsClient } from "./SubscriptionsClient";

export const metadata: Metadata = { title: "Subscriptions (Autoship)" };

// Through @kwikit/netfi-subscriptions (rep-scoped). Source: the dataset mock until NetFi's API exists.
export default async function Page() {
  const ds = getData();
  const me = getMe(ds);
  const { mine, team } = await loadSubscriptions();
  return <SubscriptionsClient mine={mine} loyalty={me.loyalty} team={team} today={ds.today} meName={me.first} />;
}
