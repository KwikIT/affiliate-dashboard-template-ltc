"use client";
// Team Orders: the downline's Shopify orders, newest first, 50 at a time ("Load more" follows the API's cursor).
// Each order in its own store's currency, amounts as Shopify sent them. No totals and no conversion: totals
// come from ByDesign, never from adding rows up here. QV/CV only as ByDesign answered them ("—" until then).
import { useCallback, useEffect, useState } from "react";
import { Info, Receipt } from "@phosphor-icons/react";
import { Badge, Card, Empty, PageHead, type Tone } from "@/components/ui";
import { fmtDate, money, vol } from "@/lib/format";

interface TeamOrder {
  key: string; shopDomain: string; name: string; createdAt: string; status: string; financialStatus: string | null;
  fulfillmentStatus: string | null; currency: string; totalPrice: string; currentTotalPrice: string | null; totalRefunded: string;
  repDid: string; repName: string | null; qv: string | null; cv: string | null; volumeSource: string | null;
}
interface Page { orders: TeamOrder[]; nextCursor: string | null }

const STATUS: Record<string, { label: string; tone: Tone }> = {
  open: { label: "Open", tone: "warning" }, paid: { label: "Paid", tone: "success" }, partially_refunded: { label: "Partly refunded", tone: "warning" },
  refunded: { label: "Refunded", tone: "danger" }, cancelled: { label: "Cancelled", tone: "neutral" }, voided: { label: "Voided", tone: "neutral" },
};

// Display only: the stored decimal string as a number for formatting.
const amount = (value: string | null, currency: string) => (value == null ? "—" : money(Number(value), { currency }));
const volume = (value: string | null) => vol(value == null ? null : Number(value), 2);
const storeName = (domain: string) => domain.replace(/\.myshopify\.com$/, "");

async function fetchPage(params: URLSearchParams): Promise<Page> {
  const res = await fetch(`/api/orders/team?${params}`, { cache: "no-store" });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? "Something went wrong. Try again.");
  return body as Page;
}

export function TeamOrdersClient() {
  const [orders, setOrders] = useState<TeamOrder[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "more" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [member, setMember] = useState("");
  const [applied, setApplied] = useState("");

  const load = useCallback(async (after: string | null, repDid: string) => {
    setState(after ? "more" : "loading");
    setError(null);
    const params = new URLSearchParams({ limit: "50" });
    if (after) params.set("cursor", after);
    if (repDid) params.set("repDid", repDid);
    try {
      const page = await fetchPage(params);
      setOrders((prev) => (after ? [...prev, ...page.orders] : page.orders));
      setCursor(page.nextCursor);
      setState("ready");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
      setState("error");
    }
  }, []);

  useEffect(() => { void load(null, applied); }, [load, applied]);

  return (
    <main className="nf-main is-wide">
      <PageHead title="Team Orders" sub="Orders placed by reps in your downline. Each order is shown in its store's currency." />

      <form className="nf-row" style={{ gap: 8, alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); setApplied(member.trim()); }}>
        <label className="nf-field" style={{ maxWidth: 240 }}>
          <span className="nf-label">Distributor ID</span>
          <input className="nf-input" value={member} onChange={(e) => setMember(e.target.value)} placeholder="All of your team" inputMode="numeric" />
        </label>
        <button type="submit" className="nf-btn is-line">Filter</button>
        {applied && <button type="button" className="nf-btn is-text" onClick={() => { setMember(""); setApplied(""); }}>Clear</button>}
      </form>

      {state === "error" && (
        <div className="nf-alert is-warning" role="alert">
          <Info size={20} />
          <div><div className="nf-alert-title">We couldn't load team orders</div><div className="nf-alert-body">{error}</div></div>
        </div>
      )}

      <Card flush>
        {state === "loading" && <div className="nf-skeleton" style={{ height: 240, margin: 16 }} />}
        {state !== "loading" && orders.length === 0 && state !== "error" && (
          <Empty icon={<Receipt size={32} />} title={applied ? "No orders for this distributor" : "No team orders yet"} body="Orders appear here once reps in your downline order in a store." />
        )}
        {orders.length > 0 && (
          <div className="nf-table-wrap" style={{ boxShadow: "none", borderRadius: 0 }}>
            <table className="nf-table">
              <thead>
                <tr><th>Order</th><th>Date</th><th>Distributor</th><th>Store</th><th>Status</th><th className="is-num">Total</th><th className="is-num">Refunded</th><th className="is-num">QV</th><th className="is-num">CV</th></tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const st = STATUS[o.status] ?? { label: o.status, tone: "neutral" as Tone };
                  return (
                    <tr key={o.key}>
                      <td><span className="nf-lead">{o.name}</span></td>
                      <td>{fmtDate(o.createdAt)}</td>
                      <td><span className="nf-lead">{o.repName ?? o.repDid}</span>{o.repName && <span className="nf-support">{o.repDid}</span>}</td>
                      <td>{storeName(o.shopDomain)}</td>
                      <td><Badge tone={st.tone} dot>{st.label}</Badge></td>
                      <td className="is-num">{amount(o.currentTotalPrice ?? o.totalPrice, o.currency)}</td>
                      <td className="is-num">{Number(o.totalRefunded) ? amount(o.totalRefunded, o.currency) : "—"}</td>
                      <td className="is-num">{volume(o.qv)}</td>
                      <td className="is-num">{volume(o.cv)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {cursor && state !== "loading" && (
        <div className="nf-row" style={{ justifyContent: "center" }}>
          <button type="button" className="nf-btn is-line" disabled={state === "more"} onClick={() => void load(cursor, applied)}>{state === "more" ? "Loading…" : "Load more"}</button>
        </div>
      )}
    </main>
  );
}
