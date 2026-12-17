"use client";
// Autoship (F7 phase A): two lists from ByDesign, shown as ByDesign sent them. Totals are ByDesign's own
// (ActiveSubscriptions); nothing is added up, rounded or converted here. Status, product and next date aren't in
// ByDesign's answers: they come with NetFi.
import { useCallback, useEffect, useState } from "react";
import { ArrowsClockwise, Info, UsersThree } from "@phosphor-icons/react";
import { Card, Empty, Metric, PageHead } from "@/components/ui";
import { fmtDate, vol } from "@/lib/format";

interface Window { startDate: string; endDate: string }
interface OrdersPage { repDid: string; window: Window; orders: { orderId: string; orderDate: string | null; qv: number | null; cv: number | null }[] }
interface TeamRep { repDid: string; repName: string | null; lastOrderDate: string | null; activeSubscriptionCount: number | null; totalQV: number | null; totalCV: number | null; billCountry: string | null; binaryLeg: string | null }
interface TeamPage {
  repDid: string; window: Window; totalActiveSubscriptions: number | null; totalUniqueActiveMembers: number | null;
  totalQV: number | null; totalCV: number | null; representatives: TeamRep[];
}

async function get<T>(path: string, params: URLSearchParams): Promise<T> {
  const res = await fetch(`${path}?${params}`, { cache: "no-store" });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? "Something went wrong. Try again.");
  return body as T;
}

export function AutoshipClient() {
  const [orders, setOrders] = useState<OrdersPage | null>(null);
  const [team, setTeam] = useState<TeamPage | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [member, setMember] = useState("");
  const [applied, setApplied] = useState("");

  const load = useCallback(async (repDid: string) => {
    setState("loading");
    setError(null);
    const params = new URLSearchParams();
    if (repDid) params.set("repDid", repDid);
    try {
      const [o, t] = await Promise.all([get<OrdersPage>("/api/subscriptions/orders", params), get<TeamPage>("/api/subscriptions/team", params)]);
      setOrders(o);
      setTeam(t);
      setState("ready");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
      setState("error");
    }
  }, []);

  useEffect(() => { void load(applied); }, [load, applied]);

  const window = orders?.window ?? team?.window;
  const who = applied ? `Distributor ${applied}` : "You";

  return (
    <main className="nf-main is-wide">
      <PageHead title="Autoship" sub={window ? `From ByDesign · ${fmtDate(window.startDate)} – ${fmtDate(window.endDate)}` : "From ByDesign"} />

      <form className="nf-row" style={{ gap: 8, alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); setApplied(member.trim()); }}>
        <label className="nf-field" style={{ maxWidth: 240 }}>
          <span className="nf-label">Distributor ID</span>
          <input className="nf-input" value={member} onChange={(e) => setMember(e.target.value)} placeholder="You" inputMode="numeric" />
        </label>
        <button type="submit" className="nf-btn is-line">Show</button>
        {applied && <button type="button" className="nf-btn is-text" onClick={() => { setMember(""); setApplied(""); }}>Clear</button>}
      </form>

      {state === "error" && (
        <div className="nf-alert is-warning" role="alert">
          <Info size={20} />
          <div><div className="nf-alert-title">We couldn't load autoship</div><div className="nf-alert-body">{error}</div></div>
        </div>
      )}

      {state === "loading" && <div className="nf-skeleton" style={{ height: 320 }} />}

      {state === "ready" && orders && team && (
        <>
          <h2 className="nf-section-title">{who}: autoship orders</h2>
          <Card flush>
            {orders.orders.length === 0 ? (
              <Empty icon={<ArrowsClockwise size={32} />} title="No autoship orders in this period" body="Orders created by an autoship appear here." />
            ) : (
              <div className="nf-table-wrap" style={{ boxShadow: "none", borderRadius: 0 }}>
                <table className="nf-table">
                  <thead><tr><th>Order</th><th>Date</th><th className="is-num">QV</th><th className="is-num">CV</th></tr></thead>
                  <tbody>
                    {orders.orders.map((o) => (
                      <tr key={o.orderId}>
                        <td><span className="nf-lead">{o.orderId}</span></td>
                        <td>{fmtDate(o.orderDate)}</td>
                        <td className="is-num">{vol(o.qv, 2)}</td>
                        <td className="is-num">{vol(o.cv, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <h2 className="nf-section-title">{applied ? `Distributor ${applied}'s team` : "Your team"}: active subscriptions</h2>
          <div className="nf-grid-4">
            <Metric label="Active subscriptions" value={vol(team.totalActiveSubscriptions)} icon={<ArrowsClockwise size={20} />} sub="ByDesign total" />
            <Metric label="Members with autoship" value={vol(team.totalUniqueActiveMembers)} icon={<UsersThree size={20} />} sub="ByDesign total" />
            <Metric label="QV" value={vol(team.totalQV, 2)} sub="ByDesign total" />
            <Metric label="CV" value={vol(team.totalCV, 2)} sub="ByDesign total" />
          </div>
          <Card flush>
            {team.representatives.length === 0 ? (
              <Empty icon={<UsersThree size={32} />} title="No active subscriptions in the team" body="Reps in the downline with an active autoship appear here." />
            ) : (
              <div className="nf-table-wrap" style={{ boxShadow: "none", borderRadius: 0 }}>
                <table className="nf-table">
                  <thead><tr><th>Distributor</th><th>Leg</th><th>Country</th><th>Last order</th><th className="is-num">Subscriptions</th><th className="is-num">QV</th><th className="is-num">CV</th></tr></thead>
                  <tbody>
                    {team.representatives.map((r) => (
                      <tr key={r.repDid}>
                        <td><span className="nf-lead">{r.repName ?? r.repDid}</span>{r.repName && <span className="nf-support">{r.repDid}</span>}</td>
                        <td>{r.binaryLeg ?? "—"}</td>
                        <td>{r.billCountry ?? "—"}</td>
                        <td>{fmtDate(r.lastOrderDate)}</td>
                        <td className="is-num">{vol(r.activeSubscriptionCount)}</td>
                        <td className="is-num">{vol(r.totalQV, 2)}</td>
                        <td className="is-num">{vol(r.totalCV, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </main>
  );
}
