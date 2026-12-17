import type { Metadata } from "next";
import { getData, getMe, RANKS, MIN_CHECK, CHECK_FEE } from "@/lib/data";
import { SettingsClient } from "./SettingsClient";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  const ds = getData();
  const me = getMe(ds);
  const lastPaid = ds.weekly.find((w) => w.status === "Paid");
  return (
    <SettingsClient
      me={{
        id: me.id, name: me.name, first: me.first, last: me.last, email: me.email, phone: me.phone,
        address: me.address, language: me.language, market: me.market, joinDate: me.joinDate,
        rank: RANKS[me.paidAsRankIdx].name, sponsorName: me.sponsorId ? ds.reps.find((r) => r.id === me.sponsorId)?.name ?? null : null,
      }}
      payout={{ minCheck: MIN_CHECK, fee: CHECK_FEE, lastPayout: lastPaid ? { amount: lastPaid.payout, date: lastPaid.paidDate } : null }}
      today={ds.today}
    />
  );
}
