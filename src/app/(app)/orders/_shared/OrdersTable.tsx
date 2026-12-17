"use client";
import { CaretLeft, CaretRight, CaretUp, CaretDown, Package, Receipt } from "@phosphor-icons/react";
import { StatusBadge, Money, Empty, Avatar } from "@/components/ui";
import { fmtDate, num, vol, cx } from "@/lib/format";
import type { OrderRow } from "./rows";
import s from "./orders.module.css";

export type SortKey = "date" | "number" | "buyer" | "type" | "status" | "qv" | "total";
export interface SortState { key: SortKey; dir: "asc" | "desc" }

export function sortRows(rows: OrderRow[], sort: SortState): OrderRow[] {
  const dir = sort.dir === "asc" ? 1 : -1;
  const cmp = (a: OrderRow, b: OrderRow): number => {
    switch (sort.key) {
      case "date": return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
      case "number": return a.number < b.number ? -1 : a.number > b.number ? 1 : 0;
      case "buyer": return a.buyerName.localeCompare(b.buyerName);
      case "type": return a.type.localeCompare(b.type);
      case "status": return a.status.localeCompare(b.status);
      case "qv": return (a.qv ?? 0) - (b.qv ?? 0);
      case "total": return a.total - b.total;
    }
  };
  return [...rows].sort((a, b) => cmp(a, b) * dir || (a.date < b.date ? 1 : -1));
}

export function toggleSort(prev: SortState, key: SortKey): SortState {
  if (prev.key === key) return { key, dir: prev.dir === "asc" ? "desc" : "asc" };
  return { key, dir: key === "buyer" || key === "type" || key === "status" ? "asc" : "desc" };
}

function SortTh({ label, k, sort, onSort, numeric }: { label: string; k: SortKey; sort: SortState; onSort: (k: SortKey) => void; numeric?: boolean }) {
  const active = sort.key === k;
  return (
    <th className={numeric ? "is-num" : undefined} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className={s.sortBtn} onClick={() => onSort(k)}>
        {label}
        {active ? (sort.dir === "asc" ? <CaretUp size={12} weight="bold" /> : <CaretDown size={12} weight="bold" />) : null}
      </button>
    </th>
  );
}

export function itemSummary(row: OrderRow): { name: string; sub: string } {
  const first = row.items[0];
  if (!first) return { name: "—", sub: "" };
  const more = row.items.length - 1;
  return { name: first.name, sub: `SKU ${first.sku} · Qty ${first.qty}${more > 0 ? ` · +${more} more` : ""}` };
}

export function OrdersTable({ rows, sort, onSort, onOpen, selectedId, showBuyer = true, showType = true, emptyTitle = "No orders match", emptyBody = "Try another filter or clear the search." }: {
  rows: OrderRow[];
  sort: SortState;
  onSort: (k: SortKey) => void;
  onOpen: (row: OrderRow) => void;
  selectedId?: string | null;
  showBuyer?: boolean;
  showType?: boolean;
  emptyTitle?: string;
  emptyBody?: string;
}) {
  if (rows.length === 0) return <Empty icon={<Receipt size={24} />} title={emptyTitle} body={emptyBody} />;
  return (
    <>
      <div className={cx("nf-table-wrap", s.tableOnly)} style={{ borderRadius: 0, boxShadow: "none", padding: 0 }}>
        <table className="nf-table">
          <thead>
            <tr>
              <SortTh label="Order #" k="number" sort={sort} onSort={onSort} />
              <SortTh label="Order Date" k="date" sort={sort} onSort={onSort} />
              {showBuyer && <SortTh label="Ordered by" k="buyer" sort={sort} onSort={onSort} />}
              <th>Product</th>
              {showType && <SortTh label="Type" k="type" sort={sort} onSort={onSort} />}
              <SortTh label="Status" k="status" sort={sort} onSort={onSort} />
              <SortTh label="QV" k="qv" sort={sort} onSort={onSort} numeric />
              <SortTh label="Amount" k="total" sort={sort} onSort={onSort} numeric />
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const it = itemSummary(r);
              return (
                <tr key={r.id} className={cx(s.rowBtn, selectedId === r.id && "is-selected")} onClick={() => onOpen(r)}>
                  <td className="nf-lead">#{r.number}</td>
                  <td>{fmtDate(r.date)}</td>
                  {showBuyer && (
                    <td>
                      <span className={s.cellProd}>
                        <Avatar name={r.buyerName} size={24} />
                        <span className="nm"><span className="nf-lead">{r.buyerName}</span><span className="nf-support">{r.buyerMeta}</span></span>
                      </span>
                    </td>
                  )}
                  <td>
                    <span className={s.cellProd}>
                      <span className={s.thumb} aria-hidden="true"><Package size={16} /></span>
                      <span className="nm"><span className="nf-lead">{it.name}</span><span className="nf-support">{it.sub}</span></span>
                    </span>
                  </td>
                  {showType && <td>{r.type}</td>}
                  <td><StatusBadge status={r.status} /></td>
                  <td className="is-num">{vol(r.qv)}</td>
                  <td className="is-num nf-lead"><Money currency={r.currency} value={r.total} kind={r.status === "Returned" ? "refund" : undefined} /></td>
                  <td className="is-num"><button type="button" className="nf-btn is-line is-sm" onClick={(e) => { e.stopPropagation(); onOpen(r); }}>View</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className={s.cards} style={{ padding: 16 }}>
        {rows.map((r) => {
          const it = itemSummary(r);
          return (
            <article key={r.id} className={s.card}>
              <div className={s.cardTop}><span className={s.cardId}>#{r.number}</span><span className="nf-row-meta">{fmtDate(r.date)}</span></div>
              <div className={s.cardBody}>
                <span className={cx(s.thumb, s.thumb44)} aria-hidden="true"><Package size={20} /></span>
                <div style={{ minWidth: 0 }}>
                  <p className={s.cardProd} style={{ margin: 0 }}>{it.name}</p>
                  <p className="nf-row-meta" style={{ margin: "2px 0 0" }}>{it.sub}</p>
                  {showBuyer && <p className="nf-row-meta" style={{ margin: "2px 0 0" }}>{r.buyerName} · {r.type}</p>}
                </div>
              </div>
              <div className={s.cardMeta}><StatusBadge status={r.status} /><span className={s.cardTotal}><Money currency={r.currency} value={r.total} kind={r.status === "Returned" ? "refund" : undefined} /></span></div>
              <button type="button" className="nf-btn is-line" style={{ width: "100%" }} onClick={() => onOpen(r)}>View Details</button>
            </article>
          );
        })}
      </div>
    </>
  );
}

export function Pager({ total, page, pageSize, onPage, onPageSize, sizes = [25, 50] }: { total: number; page: number; pageSize: number; onPage: (p: number) => void; onPageSize?: (n: number) => void; sizes?: number[] }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const windowStart = Math.max(1, Math.min(page - 2, pages - 4));
  const nums = Array.from({ length: Math.min(5, pages) }, (_, i) => windowStart + i);
  return (
    <div className="nf-pager">
      <span className="nf-tabular">{from} – {to} of {num(total)} orders</span>
      <div className="nf-row" style={{ gap: 12 }}>
        {onPageSize && (
          <label className="nf-row" style={{ gap: 6 }}>
            <span>Rows</span>
            <select className="nf-input is-sm" style={{ width: "auto" }} value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))}>
              {sizes.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
        <div className="nf-pager-nav">
          <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}><CaretLeft size={14} /></button>
          {nums.map((n) => <button type="button" key={n} className={cx(n === page && "is-active")} aria-current={n === page ? "page" : undefined} onClick={() => onPage(n)}>{n}</button>)}
          <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)}><CaretRight size={14} /></button>
        </div>
      </div>
    </div>
  );
}
