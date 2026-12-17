"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, MagnifyingGlass, ShoppingBagOpen, CurrencyDollar, ChartBar, Receipt, ArrowsClockwise } from "@phosphor-icons/react";
import { PageHead, Card, Metric, Money, StatusBadge, Empty } from "@/components/ui";
import { money, num, pct, cx, fmtDate } from "@/lib/format";
import type { Leg, Tree } from "@/lib/data/queries";
import type { OrderStatus, OrderType } from "@/lib/data/types";
import { ORDER_STATUSES, ORDER_TYPES, type OrderRow, type Freq } from "./_shared/rows";
import { OrdersTable, Pager, sortRows, toggleSort, type SortState, type SortKey } from "./_shared/OrdersTable";
import { OrderDrawer } from "./_shared/OrderDetail";
import s from "./_shared/orders.module.css";

export interface MixRow { family: string; qv: number; orders: number; sales: number; share: number }

const PERIODS = [30, 90, 180] as const;
const LEGS: { v: Leg; label: string }[] = [{ v: "both", label: "Both legs" }, { v: "left", label: "Left" }, { v: "right", label: "Right" }];
const TREES: { v: Tree; label: string }[] = [{ v: "binary", label: "Full binary" }, { v: "personal", label: "Personally sponsored" }];

export function OrdersSummaryClient({ rows, markets, mix, today }: { rows: OrderRow[]; markets: string[]; mix: Record<string, MixRow[]>; today: string }) {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(90);
  const [leg, setLeg] = useState<Leg>("both");
  const [tree, setTree] = useState<Tree>("binary");
  const [market, setMarket] = useState("All");
  const [freq, setFreq] = useState<"All" | Freq>("All");
  const [tab, setTab] = useState<"summary" | "orders">("summary");
  const [type, setType] = useState<"All" | OrderType>("All");
  const [status, setStatus] = useState<"All" | OrderStatus>("All");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "date", dir: "desc" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [open, setOpen] = useState<OrderRow | null>(null);

  // Organization-level filters (period · leg · tree · market · frequency)
  const scoped = useMemo(() => rows.filter((r) => {
    if (r.ageDays > days) return false;
    if (leg === "left" && r.leg !== "L") return false;
    if (leg === "right" && r.leg !== "R") return false;
    if (tree === "personal" && !r.personal) return false;
    if (market !== "All" && r.market !== market) return false;
    if (freq !== "All" && !(r.type === "Autoship" && r.frequency === freq)) return false;
    return true;
  }), [rows, days, leg, tree, market, freq]);

  const metrics = useMemo(() => {
    const count = scoped.length;
    const sales = scoped.reduce((a, r) => a + r.total, 0);
    const qv = scoped.reduce((a, r) => a + (r.qv ?? 0), 0);
    const auto = scoped.filter((r) => r.type === "Autoship").length;
    const buyers = new Set(scoped.map((r) => r.buyerId)).size;
    return { count, sales, qv, avg: count ? sales / count : 0, autoShare: count ? auto / count : 0, buyers };
  }, [scoped]);

  const byType = useMemo(() => ORDER_TYPES.map((t) => { const rs = scoped.filter((r) => r.type === t); return { key: t, count: rs.length, amount: rs.reduce((a, r) => a + r.total, 0), qv: rs.reduce((a, r) => a + (r.qv ?? 0), 0) }; }).filter((b) => b.count > 0), [scoped]);
  const byStatus = useMemo(() => ORDER_STATUSES.map((t) => { const rs = scoped.filter((r) => r.status === t); return { key: t, count: rs.length, amount: rs.reduce((a, r) => a + r.total, 0), qv: rs.reduce((a, r) => a + (r.qv ?? 0), 0) }; }).filter((b) => b.count > 0), [scoped]);
  const mixRows = mix[`${days}|${leg}|${tree}|${market}`] ?? [];

  // Table-level filters (type · status · search · sort · page)
  const tableRows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const f = scoped.filter((r) => (type === "All" || r.type === type) && (status === "All" || r.status === status) && (!needle || r.number.includes(needle) || r.buyerName.toLowerCase().includes(needle) || r.ownerRepName.toLowerCase().includes(needle) || r.items.some((i) => i.name.toLowerCase().includes(needle) || i.sku.includes(needle))));
    return sortRows(f, sort);
  }, [scoped, type, status, q, sort]);
  const pages = Math.max(1, Math.ceil(tableRows.length / pageSize));
  const curPage = Math.min(page, pages);
  const pageRows = tableRows.slice((curPage - 1) * pageSize, curPage * pageSize);

  const onSort = (k: SortKey) => { setSort((p) => toggleSort(p, k)); setPage(1); };
  const pickType = (t: OrderType) => { setType(t); setStatus("All"); setTab("orders"); setPage(1); };
  const pickStatus = (t: OrderStatus) => { setStatus(t); setType("All"); setTab("orders"); setPage(1); };
  const periodLabel = `last ${days} days`;

  return (
    <main className="nf-main is-wide">
      <PageHead
        title="Orders Summary"
        sub={`Every order placed across your organization in the ${periodLabel} — distributors, their teams and their customers. Data as of ${fmtDate(today)}.`}
        actions={<Link href="/orders/new" className="nf-btn is-primary"><Plus size={20} /> Place New Order</Link>}
      />

      <div className={s.filters}>
        <div className="nf-seg" role="group" aria-label="Period">{PERIODS.map((p) => <button key={p} type="button" className={cx(days === p && "is-active")} onClick={() => { setDays(p); setPage(1); }}>{p} days</button>)}</div>
        <div className="nf-seg" role="group" aria-label="Leg">{LEGS.map((l) => <button key={l.v} type="button" className={cx(leg === l.v && "is-active")} onClick={() => { setLeg(l.v); setPage(1); }}>{l.label}</button>)}</div>
        <div className="nf-seg" role="group" aria-label="Tree">{TREES.map((t) => <button key={t.v} type="button" className={cx(tree === t.v && "is-active")} onClick={() => { setTree(t.v); setPage(1); }}>{t.label}</button>)}</div>
        <select className="nf-input is-sm" aria-label="Market" value={market} onChange={(e) => { setMarket(e.target.value); setPage(1); }}>
          <option value="All">All markets</option>
          {markets.map((m) => <option key={m} value={m}>{m === "US" ? "United States" : m}</option>)}
        </select>
        <select className="nf-input is-sm" aria-label="Subscription frequency" value={freq} onChange={(e) => { setFreq(e.target.value as "All" | Freq); setPage(1); }}>
          <option value="All">Any frequency</option>
          <option value="Monthly">Monthly autoship</option>
          <option value="Bimonthly">Bimonthly autoship</option>
        </select>
      </div>

      <div className={s.tiles}>
        <Metric label="Orders" value={num(metrics.count)} icon={<ShoppingBagOpen size={20} />} sub={`${num(metrics.buyers)} buyers`} />
        <Metric label="Sales" value={money(metrics.sales)} icon={<CurrencyDollar size={20} />} sub={periodLabel} />
        <Metric label="Qualifying volume" value={num(metrics.qv)} icon={<ChartBar size={20} />} sub="QV" />
        <Metric label="Average order" value={money(metrics.avg)} icon={<Receipt size={20} />} sub="per order" />
        <Metric label="Autoship share" value={pct(metrics.autoShare)} icon={<ArrowsClockwise size={20} />} sub="of orders" />
      </div>

      <div className="nf-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "summary"} className={cx("nf-tab", tab === "summary" && "is-active")} onClick={() => setTab("summary")}>Ordering Summary</button>
        <button type="button" role="tab" aria-selected={tab === "orders"} className={cx("nf-tab", tab === "orders" && "is-active")} onClick={() => setTab("orders")}>Recent Orders</button>
      </div>

      {tab === "summary" ? (
        <>
          <div className="nf-grid-2">
            <Card title="Orders by type" sub="Select a row to see those orders" flush>
              <div className="nf-table-wrap" style={{ borderRadius: 0, boxShadow: "none", marginTop: 16 }}>
                <table className="nf-table">
                  <thead><tr><th>Type</th><th className="is-num">#</th><th className="is-num">QV</th><th className="is-num">Amount</th></tr></thead>
                  <tbody>
                    {byType.length === 0 && <tr><td colSpan={4} className="nf-muted" style={{ textAlign: "center", fontWeight: 400 }}>No orders in this view</td></tr>}
                    {byType.map((b) => (
                      <tr key={b.key} className={s.pickRow} tabIndex={0} onClick={() => pickType(b.key)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickType(b.key); } }}>
                        <td><span style={{ color: "var(--nf-text-brand)" }}>{b.key} Orders</span></td>
                        <td className="is-num">{num(b.count)}</td>
                        <td className="is-num">{num(b.qv)}</td>
                        <td className="is-num nf-lead"><Money value={b.amount} /></td>
                      </tr>
                    ))}
                    {byType.length > 0 && <tr><td className="nf-lead">Total</td><td className="is-num nf-lead">{num(metrics.count)}</td><td className="is-num nf-lead">{num(metrics.qv)}</td><td className="is-num nf-lead"><Money value={metrics.sales} /></td></tr>}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card title="Orders by status" sub="Select a row to see those orders" flush>
              <div className="nf-table-wrap" style={{ borderRadius: 0, boxShadow: "none", marginTop: 16 }}>
                <table className="nf-table">
                  <thead><tr><th>Status</th><th className="is-num">#</th><th className="is-num">QV</th><th className="is-num">Amount</th></tr></thead>
                  <tbody>
                    {byStatus.length === 0 && <tr><td colSpan={4} className="nf-muted" style={{ textAlign: "center", fontWeight: 400 }}>No orders in this view</td></tr>}
                    {byStatus.map((b) => (
                      <tr key={b.key} className={s.pickRow} tabIndex={0} onClick={() => pickStatus(b.key)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickStatus(b.key); } }}>
                        <td><StatusBadge status={b.key} /></td>
                        <td className="is-num">{num(b.count)}</td>
                        <td className="is-num">{num(b.qv)}</td>
                        <td className="is-num nf-lead"><Money value={b.amount} kind={b.key === "Returned" ? "refund" : undefined} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <Card title="Product family mix" sub={`Share of qualifying volume by product family · ${periodLabel}`}>
            {mixRows.length === 0 ? <Empty title="No product volume in this view" body="Widen the period or choose another leg to see the mix." /> : (
              <>
                <div className={s.mixBar} role="img" aria-label="Product family share of QV">
                  {mixRows.map((m, i) => <span key={m.family} className={s.mixSeg} style={{ width: `${m.share * 100}%`, background: `var(--nf-chart-series-${(i % 8) + 1})` }} title={`${m.family} ${pct(m.share, 1)}`} />)}
                </div>
                <div className={s.legend}>
                  {mixRows.map((m, i) => (
                    <div key={m.family} className={s.legendRow}>
                      <span className={s.legendDot} style={{ background: `var(--nf-chart-series-${(i % 8) + 1})` }} />
                      <span className="nf-semibold" style={{ color: "var(--nf-text-primary)" }}>{m.family}</span>
                      <span>{num(m.qv)} QV · {num(m.orders)} lines</span>
                      <span className="nf-semibold">{pct(m.share, 1)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>
        </>
      ) : (
        <Card
          title="Recent Orders"
          sub={`${num(tableRows.length)} orders${type !== "All" ? ` · ${type}` : ""}${status !== "All" ? ` · ${status}` : ""}`}
          flush
          actions={
            <div className="nf-toolbar">
              <label className="nf-search" style={{ width: 260, height: 32 }}><MagnifyingGlass size={16} /><input placeholder="Order #, name, product" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search orders" /></label>
              <select className="nf-input is-sm" value={type} onChange={(e) => { setType(e.target.value as "All" | OrderType); setPage(1); }} aria-label="Order type"><option value="All">All types</option>{ORDER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
              <select className="nf-input is-sm" value={status} onChange={(e) => { setStatus(e.target.value as "All" | OrderStatus); setPage(1); }} aria-label="Order status"><option value="All">All statuses</option>{ORDER_STATUSES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
            </div>
          }
        >
          <div style={{ marginTop: 16 }}>
            <OrdersTable rows={pageRows} sort={sort} onSort={onSort} onOpen={setOpen} selectedId={open?.id} />
            {tableRows.length > 0 && <Pager total={tableRows.length} page={curPage} pageSize={pageSize} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />}
          </div>
        </Card>
      )}

      <OrderDrawer row={open} onClose={() => setOpen(null)} buyerHref={open ? (open.buyerType === "customer" ? `/organization/customers?customer=${open.buyerId}` : `/organization/distributors?member=${open.buyerId}`) : undefined} />
    </main>
  );
}
