import type { Metadata } from "next";
import { getData, getMe } from "@/lib/data";
import { SupportClient } from "./SupportClient";

export const metadata: Metadata = { title: "Help & Support" };

export default function Page() {
  const ds = getData();
  const me = getMe(ds);
  const current = ds.weekly[0];
  return (
    <SupportClient
      me={{ name: me.name, id: me.id, email: me.email, phone: me.phone }}
      period={{ start: current.start, end: current.end, qualStart: current.qualStart, qualEnd: current.qualEnd, runDate: current.runDate }}
      today={ds.today}
    />
  );
}
