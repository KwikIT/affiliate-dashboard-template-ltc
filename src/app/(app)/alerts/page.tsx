import type { Metadata } from "next";
import { getData, getMe } from "@/lib/data";
import { AlertsClient, type AlertRow } from "./AlertsClient";

export const metadata: Metadata = { title: "Alerts" };

export default function Page() {
  const ds = getData();
  const me = getMe(ds);
  const rows: AlertRow[] = ds.alerts.map((a) => ({
    id: a.id,
    category: a.category,
    date: a.date,
    title: a.title,
    body: a.body,
    read: a.read,
    orderNumber: a.orderNumber,
    personId: a.personId,
    personName: a.personName,
    amount: a.amount,
    contact: a.contact,
  }));
  return <AlertsClient rows={rows} today={ds.today} meId={me.id} />;
}
