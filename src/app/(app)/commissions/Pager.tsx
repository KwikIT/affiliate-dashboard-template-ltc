"use client";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { num } from "@/lib/format";
import { pageWindow } from "./shared";
import styles from "./commissions.module.css";

export function Pager({ page, pageSize, total, sizes, onPage, onPageSize, noun = "items" }: {
  page: number; pageSize: number; total: number; sizes: number[];
  onPage: (p: number) => void; onPageSize: (n: number) => void; noun?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const cur = Math.min(page, pages);
  const start = total === 0 ? 0 : (cur - 1) * pageSize + 1;
  const end = Math.min(cur * pageSize, total);
  return (
    <div className="nf-pager">
      <div className="nf-pager-nav" aria-label="Pagination">
        <button type="button" onClick={() => onPage(cur - 1)} disabled={cur <= 1} aria-label="Previous page"><CaretLeft size={14} /></button>
        {pageWindow(cur, pages).map((p, i) => p === "…"
          ? <span key={`gap${i}`} style={{ minWidth: 24, textAlign: "center", lineHeight: "32px" }}>…</span>
          : <button key={p} type="button" className={p === cur ? "is-active" : undefined} onClick={() => onPage(p)} aria-current={p === cur ? "page" : undefined}>{p}</button>)}
        <button type="button" onClick={() => onPage(cur + 1)} disabled={cur >= pages} aria-label="Next page"><CaretRight size={14} /></button>
      </div>
      <div className={styles.pagerRight}>
        <span>Items per page</span>
        <select className="nf-input is-sm" style={{ width: "auto" }} value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} aria-label="Items per page">
          {sizes.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <span style={{ fontVariantNumeric: "tabular-nums" }}>{total === 0 ? `No ${noun}` : `${num(start)} – ${num(end)} of ${num(total)} ${noun}`}</span>
      </div>
    </div>
  );
}
