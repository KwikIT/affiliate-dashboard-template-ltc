import type { Metadata } from "next";
import { getData, getMe, autoshipById } from "@/lib/data";
import { NewOrderClient } from "./NewOrderClient";

export const metadata: Metadata = { title: "Place New Order" };

export default function Page() {
  const ds = getData();
  const me = getMe(ds);
  const latest = ds.orders.find((o) => o.buyerId === me.id);
  const as = me.autoshipId ? autoshipById(ds)[me.autoshipId] : null;
  const maxNumber = ds.orders.reduce((a, o) => Math.max(a, Number(o.number) || 0), 0);
  return (
    <NewOrderClient
      me={{ name: me.name, id: me.id, email: me.email, phone: me.phone, address: me.address, market: me.market }}
      payment={latest?.payment ?? { brand: "Visa", last4: "4242" }}
      autoshipFrequency={as?.status === "Active" ? as.frequency : null}
      autoshipNext={as?.status === "Active" ? as.nextDate : null}
      nextOrderNumber={String(maxNumber + 7)}
      today={ds.today}
    />
  );
}
