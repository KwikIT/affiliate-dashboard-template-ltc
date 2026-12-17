"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { MagnifyingGlass, UsersThree, ShoppingBagOpen, CurrencyDollar, ChartBar, X } from "@phosphor-icons/react";
import { PageHead, Card, Metric, Money, Avatar, Badge, StatusBadge, Empty } from "@/components/ui";
import { money, num, fmtDate, cx } from "@/lib/format";
import type { OrderStatus } from "@/lib/data/types";
import { ORDER_STATUSES, type OrderRow } from "../_shared/rows";
import { OrdersTable, Pager, sortRows, toggleSort, type SortState, type SortKey } from "../_shared/OrdersTable";
import { OrderDetail } from "../_shared/OrderDetail";
import s from "../_shared/orders.module.css";

export interface CustomerRollup {
  id: string; name: string; type: "Retail" | "Preferred"; joinDate: string; email: string; phone: string; market: string;
  orders: number; lastOrderDate: string | null; spend: number; qv: number; autoshipStatus: string | null; favorite: string; tone: number;
}

const PERIODS: { v: number; label: string }[] = [{ v: 30, label: "30 days" }, { v: 90, label: "90 days" }, { v: 180, label: "180 days" }, { v: 100000, label: "All time" }];
type RollKey = "name" | "orders" | "last" | "qv" | "spend";

export function CustomerOrdersClient({ rows, customers, today }: { rows: OrderRow[]; customers: CustomerRollup[]; today: string }) {
  const [days, setDays] = useState(90);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [status, setStatus] = useState<"All" | OrderStatus>("All");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "date", dir: "desc" });
  const [rollSort, setRollSort] = useState<{ key: RollKey; dir: "asc" | "desc" }>({ key: "spend", dir: "desc" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [openId, setOpenId] = useState<string | null>(null);

  const scoped = useMemo(() => rows.filter((r) => r.ageDays <= days), [rows, days]);
  const metrics = useMemo(() => ({
    customers: new Set(scoped.map((r) => r.buyerId)).size,
    orders: scoped.length,
    sales: scoped.reduce((a, r) => a + r.total, 0),
    qv: scoped.reduce((a, r) => a + (r.qv ?? 0), 0),
  }), [scoped]);

  // Per-customer rollup inside the selected period
  const rollup = useMemo(() => {
    const list = customers.map((c) => {
      const mine = scoped.filter((r) => r.buyerId === c.id);
      return { ...c, pOrders: mine.length, pSpend: mine.reduce((a, r) => a + r.total, 0), pQv: mine.reduce((a, r) => a + (r.qv ?? 0), 0), pLast: mine[0]?.date ?? null };
    });
    const dir = rollSort.dir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      switch (rollSort.key) {
        case "name": return a.name.localeCompare(b.name) * dir;
        case "orders": return (a.pOrders - b.pOrders) * dir;
        case "qv": return (a.pQv - b.pQv) * dir;
        case "spend": return (a.pSpend - b.pSpend) * dir;
        case "last": return ((a.pLast ?? "") < (b.pLast ?? "") ? -1 : 1) * dir;
      }
    });
  }, [customers, scoped, rollSort]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return sortRows(scoped.filter((r) => (!customerId || r.buyerId === customerId) && (status === "All" || r.status === status) && (!needle || r.number.includes(needle) || r.buyerName.toLowerCase().includes(needle) || r.items.some((i) => i.name.toLowerCase().includes(needle) || i.sku.includes(needle)))), sort);
  }, [scoped, customerId, status, q, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const curPage = Math.min(page, pages);
  const pageRows = filtered.slice((curPage - 1) * pageSize, curPage * pageSize);
  const onSort = (k: SortKey) => { setSort((p) => toggleSort(p, k)); setPage(1); };
  const onRollSort = (k: RollKey) => setRollSort((p) => (p.key === k ? { key: k, dir: p.dir === "asc" ? "desc" : "asc" } : { key: k, dir: k === "name" ? "asc" : "desc" }));
  const selected = customerId ? customers.find((c) => c.id === customerId) ?? null : null;
  const open = openId ? rows.find((r) => r.id === openId) ?? null : null;

  if (open) {
    return (
      <main className="nf-main is-wide">
        <OrderDetail row={open} onBack={() => setOpenId(null)} backLabel="Back to Customer Orders" crumbs={[{ label: "Customer Orders", onClick: () => setOpenId(null) }]} buyerHref={`/organization/customers?customer=${open.buyerId}`} />
      </main>
    );
  }

  const RollTh = ({ k, label, numeric }: { k: RollKey; label: string; numeric?: boolean }) => (
    <th className={numeric ? "is-num" : undefined}><button type="button" className={s.sortBtn} onClick={() => onRollSort(k)}>{label}{rollSort.key === k ? (rollSort.dir === "asc" ? " ↑" : " ↓") : ""}</button></th>
  );

  return (
    <main className="nf-main is-wide">
      <PageHead title="Customer Orders" sub={`Orders placed by the customers you personally sponsor. Data as of ${fmtDate(today)}.`} actions={<Link href="/organization/customers" className="nf-btn is-line">Customer groups</Link>} />

      <div className={s.filters}>
        <span className={s.filterLabel}>Period</span>
        <div className="nf-seg" role="group" aria-label="Period">{PERIODS.map((p) => <button key={p.v} type="button" className={cx(days === p.v && "is-active")} onClick={() => { setDays(p.v); setPage(1); }}>{p.label}</button>)}</div>
      </div>

      <div className="nf-grid-4">
        <Metric label="Customers ordering" value={num(metrics.customers)} icon={<UsersThree size={20} />} sub={`of ${num(customers.length)} customers`} />
        <Metric label="Orders" value={num(metrics.orders)} icon={<ShoppingBagOpen size={20} />} />
        <Metric label="Sales" value={money(metrics.sales)} icon={<CurrencyDollar size={20} />} />
        <Metric label="Qualifying volume" value={num(metrics.qv)} icon={<ChartBar size={20} />} sub="counts toward your PV-Q" />
      </div>

      <Card title="By customer" sub="Select a customer to see only their orders" flush>
        <div className="nf-table-wrap" style={{ borderRadius: 0, boxShadow: "none", marginTop: 16, maxHeight: 420 }}>
          <table className="nf-table">
            <thead><tr><RollTh k="name" label="Customer" /><th>Type</th><th>Autoship</th><RollTh k="orders" label="Orders" numeric /><RollTh k="last" label="Last order" /><RollTh k="qv" label="QV" numeric /><RollTh k="spend" label="Total spent" numeric /></tr></thead>
            <tbody>
              {rollup.length === 0 && <tr><td colSpan={7}><Empty title="No customers yet" body="Customers you personally sponsor appear here with their orders." /></td></tr>}
              {rollup.map((c) => (
                <tr key={c.id} className={cx(s.pickRow, customerId === c.id && "is-selected")} tabIndex={0} onClick={() => { setCustomerId(customerId === c.id ? null : c.id); setPage(1); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setCustomerId(customerId === c.id ? null : c.id); setPage(1); } }}>
                  <td><span className={s.cellProd}><Avatar name={c.name} size={24} tone={c.tone} /><span className="nm"><span className="nf-lead">{c.name}</span><span className="nf-support">{c.id} · joined {fmtDate(c.joinDate)}</span></span></span></td>
                  <td><Badge tone={c.type === "Preferred" ? "info" : "neutral"}>{c.type}</Badge></td>
                  <td>{c.autoshipStatus ? <StatusBadge status={c.autoshipStatus} /> : <span className="nf-muted nf-regular">None</span>}</td>
                  <td className="is-num">{num(c.pOrders)}</td>
                  <td>{c.pLast ? fmtDate(c.pLast) : "—"}</td>
                  <td className="is-num">{num(c.pQv)}</td>
                  <td className="is-num nf-lead"><Money value={c.pSpend} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="nf-pills" role="tablist" aria-label="Filter orders by status">
        {(["All", ...ORDER_STATUSES] as const).map((st) => {
          const n = st === "All" ? scoped.length : scoped.filter((r) => r.status === st).length;
          return <button key={st} type="button" role="tab" aria-selected={status === st} className={cx("nf-pill", status === st && "is-active")} onClick={() => { setStatus(st); setPage(1); }}>{st === "All" ? "All Orders" : st} <span style={{ opacity: .7 }}>{num(n)}</span></button>;
        })}
      </div>

      <Card
        flush
        title={selected ? `Orders from ${selected.name}` : "Customer orders"}
        sub={selected ? <span className="nf-row" style={{ gap: 8 }}>{selected.email} · {selected.phone} <button type="button" className="nf-btn is-text is-sm" onClick={() => { setCustomerId(null); setPage(1); }}><X size={12} /> Clear</button></span> : `${num(filtered.length)} orders`}
        actions={<label className="nf-search" style={{ width: 280, height: 32 }}><MagnifyingGlass size={16} /><input placeholder="Order #, customer or product" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search customer orders" /></label>}
      >
        <div style={{ marginTop: 16 }}>
          <OrdersTable rows={pageRows} sort={sort} onSort={onSort} onOpen={(r) => { setOpenId(r.id); if (typeof window !== "undefined") window.scrollTo({ top: 0 }); }} showType={false} emptyTitle="No customer orders match" emptyBody="Widen the period, pick another status or clear the customer filter." />
          {filtered.length > 0 && <Pager total={filtered.length} page={curPage} pageSize={pageSize} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />}
        </div>
      </Card>
    </main>
  );
}
