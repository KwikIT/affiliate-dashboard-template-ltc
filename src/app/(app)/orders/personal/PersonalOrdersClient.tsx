"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, MagnifyingGlass, Receipt, CalendarBlank, ArrowsClockwise, Info } from "@phosphor-icons/react";
import { PageHead, Card, Metric } from "@/components/ui";
import { num, fmtDate, cx } from "@/lib/format";
import type { OrderStatus, OrderType } from "@/lib/data/types";
import { ORDER_STATUSES, type OrderRow } from "../_shared/rows";
import { OrdersTable, Pager, sortRows, toggleSort, type SortState, type SortKey } from "../_shared/OrdersTable";
import { OrderDetail } from "../_shared/OrderDetail";
import { SHOW_MOCK_FEATURES } from "@/lib/features";

export interface MeProps { name: string; id: string; rank: string | null; orderCount: number; lastOrderDate: string | null; currency?: string; nextAutoship: string | null; autoshipProduct: string | null }

const MY_TYPES: OrderType[] = ["Personal", "Autoship", "Enrollment"];

export function PersonalOrdersClient({ rows, me, loadError = null }: { rows: OrderRow[]; me: MeProps; loadError?: string | null }) {
  const params = useSearchParams();
  const param = params.get("order");
  const [openNumber, setOpenNumber] = useState<string | null>(param);
  useEffect(() => { setOpenNumber(param); }, [param]);

  const [status, setStatus] = useState<"All" | OrderStatus>("All");
  const [type, setType] = useState<"All" | OrderType>("All");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "date", dir: "desc" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const open = openNumber ? rows.find((r) => r.number === openNumber) ?? null : null;
  const show = (row: OrderRow | null) => {
    const n = row?.number ?? null;
    setOpenNumber(n);
    if (typeof window !== "undefined") window.history.replaceState(null, "", n ? `/orders/personal?order=${n}` : "/orders/personal");
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };

  const counts = useMemo(() => Object.fromEntries(["All", ...ORDER_STATUSES].map((st) => [st, st === "All" ? rows.length : rows.filter((r) => r.status === st).length])) as Record<string, number>, [rows]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return sortRows(rows.filter((r) => (status === "All" || r.status === status) && (type === "All" || r.type === type) && (!needle || r.number.includes(needle) || r.items.some((i) => i.name.toLowerCase().includes(needle) || i.sku.includes(needle)))), sort);
  }, [rows, status, type, q, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const curPage = Math.min(page, pages);
  const pageRows = filtered.slice((curPage - 1) * pageSize, curPage * pageSize);
  const onSort = (k: SortKey) => { setSort((p) => toggleSort(p, k)); setPage(1); };

  if (open) {
    return (
      <main className="nf-main is-wide">
        <OrderDetail row={open} onBack={() => show(null)} backLabel="Back to Personal Orders" crumbs={[{ label: "Personal Orders", onClick: () => show(null) }]} />
      </main>
    );
  }

  return (
    <main className="nf-main is-wide">
      <PageHead title="Personal Orders" sub="Manage and track your orders" actions={SHOW_MOCK_FEATURES ? <Link href="/orders/new" className="nf-btn is-primary"><Plus size={20} /> Place New Order</Link> : undefined} />

      {loadError && (
        <div className="nf-alert is-warning" role="alert">
          <Info size={20} />
          <div><div className="nf-alert-title">We couldn't load your orders</div><div className="nf-alert-body">{loadError}</div></div>
        </div>
      )}

      {openNumber && !open && (
        <div className="nf-alert is-info" role="status">
          <Info size={20} />
          <div><div className="nf-alert-title">Order #{openNumber} is not in your history</div><div className="nf-alert-body">{SHOW_MOCK_FEATURES ? "Orders placed in this prototype are not saved. " : ""}Your posted orders are listed below.</div></div>
        </div>
      )}

      <div className={SHOW_MOCK_FEATURES ? "nf-grid-3" : "nf-grid-2"}>
        <Metric label="Total orders" value={num(me.orderCount)} icon={<Receipt size={20} />} sub="lifetime" />
        <Metric label="Last order" value={<span className="nf-metric-value is-md">{fmtDate(me.lastOrderDate)}</span>} icon={<CalendarBlank size={20} />} sub={me.lastOrderDate ? "most recent order" : "No orders yet"} />
        {/* Next autoship needs NetFi (F7): hidden until it has real data. */}
        {SHOW_MOCK_FEATURES && <Metric label="Next autoship" value={<span className="nf-metric-value is-md">{me.nextAutoship ? fmtDate(me.nextAutoship) : "None scheduled"}</span>} icon={<ArrowsClockwise size={20} />} sub={me.autoshipProduct ? <Link href="/orders/subscriptions">{me.autoshipProduct}</Link> : <Link href="/orders/subscriptions">Set up autoship</Link>} />}
      </div>

      <div className="nf-pills" role="tablist" aria-label="Filter orders by status">
        {(["All", ...ORDER_STATUSES] as const).map((st) => (
          <button key={st} type="button" role="tab" aria-selected={status === st} className={cx("nf-pill", status === st && "is-active")} onClick={() => { setStatus(st); setPage(1); }}>
            {st === "All" ? "All Orders" : st} <span style={{ opacity: .7 }}>{num(counts[st] ?? 0)}</span>
          </button>
        ))}
      </div>

      <Card
        flush
        title="Your orders"
        sub={`${num(filtered.length)} orders`}
        actions={
          <div className="nf-toolbar">
            <label className="nf-search" style={{ width: 280, height: 32 }}><MagnifyingGlass size={16} /><input placeholder="Search by order number or product" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search your orders" /></label>
            <select className="nf-input is-sm" value={type} onChange={(e) => { setType(e.target.value as "All" | OrderType); setPage(1); }} aria-label="Order type"><option value="All">All types</option>{MY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
          </div>
        }
      >
        <div style={{ marginTop: 16 }}>
          <OrdersTable rows={pageRows} sort={sort} onSort={onSort} onOpen={show} showBuyer={false} emptyTitle="No orders in this status" emptyBody="Orders move through this stage as they are processed. Try another filter to see your full history." />
          {filtered.length > 0 && <Pager total={filtered.length} page={curPage} pageSize={pageSize} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />}
        </div>
      </Card>
    </main>
  );
}
