"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CaretRight, Package, Printer, ArrowsClockwise, DownloadSimple, X, Truck, CheckCircle } from "@phosphor-icons/react";
import { StatusBadge, Money, Card, Avatar, Badge } from "@/components/ui";
import { fmtDate, fmtDateLong, num, vol, cx } from "@/lib/format";
import type { OrderRow } from "./rows";
import s from "./orders.module.css";
import { SHOW_MOCK_FEATURES } from "@/lib/features";

const DAY = 86400000;
const plusDays = (iso: string, d: number) => new Date(new Date(iso).getTime() + d * DAY).toISOString();
// Estimated dates (no real event dates yet): only with the mock features on (src/lib/features.ts).
const guessDate = (iso: string, d: number) => (SHOW_MOCK_FEATURES ? plusDays(iso, d) : null);

export function timelineFor(row: OrderRow): { label: string; date: string | null; done: boolean; current: boolean }[] {
  const order = ["Processing", "Posted", "Shipped"] as const;
  const idx = row.status === "Returned" ? 3 : order.indexOf(row.status as (typeof order)[number]);
  const steps: { label: string; date: string | null; done: boolean; current: boolean }[] = order.map((label, i) => ({
    label,
    date: i > idx ? null : i === 0 ? row.date : guessDate(row.date, i === 1 ? 1 : 3),
    done: i < idx,
    current: i === idx,
  }));
  if (row.status === "Returned") steps.push({ label: "Returned", date: guessDate(row.date, 12), done: false, current: true });
  return steps;
}

function shippingLine(row: OrderRow): string {
  if (row.status === "Returned") return "Returned to warehouse · refund issued to the original card";
  if (row.type === "Autoship") return `Autoship shipment${row.frequency ? ` · ${row.frequency}` : ""} · ${row.shipping === 0 ? "Free shipping" : "Standard shipping"}`;
  return `${row.shipping === 0 ? "Free shipping" : "Standard shipping"} · Estimated 5–8 business days`;
}

export interface DetailProps {
  row: OrderRow;
  /** Rendered as a page view (grid with rail) or inside the 480px drawer (single column) */
  layout?: "page" | "drawer";
  onBack?: () => void;
  backLabel?: string;
  crumbs?: { label: string; onClick?: () => void; href?: string }[];
  /** Replace the default "Ordered by" person line (e.g. link to the customer's profile) */
  buyerHref?: string;
}

export function OrderDetail({ row, layout = "page", onBack, backLabel = "Back to orders", crumbs, buyerHref }: DetailProps) {
  const [note, setNote] = useState<{ tone: "success" | "info"; text: React.ReactNode } | null>(null);
  const first = row.items[0];
  const isDrawer = layout === "drawer";
  const steps = timelineFor(row);
  const method = row.payment.last4 ? `${row.payment.brand} •••• ${row.payment.last4}` : row.payment.brand;
  const payments = [
    { date: row.date, method, amount: row.total, status: row.status === "Processing" ? "Pending" : "Posted" },
    ...(row.status === "Returned" ? [{ date: guessDate(row.date, 12), method, amount: -row.total, status: "Refunded" }] : []),
  ];

  const actions = (
    <div className="nf-row is-wrap" style={{ gap: 8 }}>
      <button type="button" className={cx("nf-btn is-line is-sm", s.hideMobile)} onClick={() => window.print()}><Printer size={16} /> Print</button>
      {SHOW_MOCK_FEATURES && <>
      <button type="button" className="nf-btn is-line is-sm" onClick={() => setNote({ tone: "success", text: <>The {row.items.length === 1 ? "item" : `${row.items.length} items`} from order #{row.number} were added to a new cart. <Link href="/orders/new">Review your cart</Link> to place it (prototype — nothing was charged).</> })}><ArrowsClockwise size={16} /> Reorder</button>
      <button type="button" className="nf-btn is-line is-sm" onClick={() => setNote({ tone: "info", text: <>Invoice INV-{row.number}.pdf is being prepared. In the live back office it downloads here (prototype).</> })}><DownloadSimple size={16} /> Download invoice</button>
      </>}
    </div>
  );

  const summaryCard = (
    <Card title="Order Summary">
      {first && (
        <div className={s.summaryRow}>
          <span className={cx(s.thumb, s.thumb64)} aria-hidden="true"><Package size={24} /></span>
          <div className="grow" style={{ flex: 1, minWidth: 0 }}>
            <p className={s.prodName}>{first.name}</p>
            <p className={s.prodSub}>SKU {first.sku} · Qty {first.qty} · {vol(first.cv, 2)} CV{row.items.length > 1 ? ` · +${row.items.length - 1} more item${row.items.length > 2 ? "s" : ""}` : ""}</p>
          </div>
          <span className={s.prodPrice}><Money currency={row.currency} value={first.price * first.qty} /></span>
        </div>
      )}
      <div className="nf-divider" />
      <dl className="nf-kv"><dt>Subtotal</dt><dd><Money currency={row.currency} value={row.subtotal} /></dd></dl>
    </Card>
  );

  const paymentsCard = (
    <Card title="Payment History" flush>
      <div className="nf-table-wrap" style={{ borderRadius: 0, boxShadow: "none", marginTop: 16 }}>
        <table className="nf-table" style={{ minWidth: 420 }}>
          <thead><tr><th>Payment Date</th><th>Method</th><th className="is-num">Amount</th><th>Status</th></tr></thead>
          <tbody>
            {payments.map((p, i) => (
              <tr key={i}>
                <td>{fmtDate(p.date)}</td>
                <td>{p.method}</td>
                <td className="is-num nf-lead"><Money currency={row.currency} value={p.amount} kind={p.amount < 0 ? "refund" : p.status === "Pending" ? "pending" : undefined} /></td>
                <td>{p.status === "Posted" ? <Badge tone="success" dot>Posted</Badge> : p.status === "Refunded" ? <Badge tone="danger" dot>Refunded</Badge> : <Badge dot>Pending</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );

  const itemsCard = (
    <Card title="Order Items" sub={`${row.items.length} line${row.items.length === 1 ? "" : "s"} · ${vol(row.qv)} QV · ${vol(row.cv)} CV`} flush>
      <div className={s.items} style={{ marginTop: 8 }}>
        {row.items.map((i, k) => (
          <div key={k} className={s.item}>
            <span className={cx(s.thumb, s.thumb64)} aria-hidden="true"><Package size={24} /></span>
            <div className="grow" style={{ flex: 1, minWidth: 0 }}>
              <p className={s.prodName}>{i.name}</p>
              <p className={s.prodSub}>SKU {i.sku} · Qty {i.qty} · <Money currency={row.currency} value={i.price} /> each</p>
              <p className={s.itemVol}><span>QV {vol(i.qv)}</span><span>CV {vol(i.cv)}</span></p>
            </div>
            <span className={s.prodPrice}><Money currency={row.currency} value={i.price * i.qty} /></span>
          </div>
        ))}
      </div>
    </Card>
  );

  const totalsCard = (
    <Card title="Order Total">
      <dl className="nf-kv">
        <dt>Sub Total</dt><dd><Money currency={row.currency} value={row.subtotal} /></dd>
        <dt>Qualifying Volume</dt><dd>{vol(row.qv)}</dd>
        <dt>Commissionable Volume</dt><dd>{vol(row.cv)}</dd>
        <dt>Shipping Total</dt><dd>{row.shipping === 0 ? "Free" : <Money currency={row.currency} value={row.shipping} />}</dd>
        <dt>Tax Total</dt><dd><Money currency={row.currency} value={row.tax} /></dd>
      </dl>
      <div className="nf-divider" />
      <dl className={cx("nf-kv", s.kvTotal)}><dt>Grand Total</dt><dd><Money currency={row.currency} value={row.total} kind={row.status === "Returned" ? "refund" : undefined} /></dd></dl>
    </Card>
  );

  const trackingCard = (
    <Card title="Shipment">
      {row.tracking ? (
        <div className="nf-row" style={{ alignItems: "flex-start" }}>
          <span className="nf-icon-tile is-success"><Truck size={20} /></span>
          <div style={{ minWidth: 0 }}>
            <div className="nf-row-title">{row.carrier} · {row.tracking}</div>
            <div className="nf-row-meta">{SHOW_MOCK_FEATURES && <>Shipped {fmtDate(plusDays(row.date, 3))} · </>}tracking updates arrive from the carrier</div>
          </div>
        </div>
      ) : (
        <div className="nf-row" style={{ alignItems: "flex-start" }}>
          <span className="nf-icon-tile is-neutral"><Truck size={20} /></span>
          <div><div className="nf-row-title">{row.status === "Returned" ? "Returned" : "Not shipped yet"}</div><div className="nf-row-meta">{row.status === "Returned" ? "The return was received and the refund posted." : "A tracking number appears here once the order ships."}</div></div>
        </div>
      )}
      <div className="nf-divider" />
      <div className={s.timeline}>
        {steps.map((st, i) => (
          <div key={st.label} className={s.step}>
            <div className={s.stepRail}>
              <span className={cx(s.stepDot, st.done && s.done, st.current && s.current)} />
              {i < steps.length - 1 && <span className={cx(s.stepLine, st.done && s.done)} />}
            </div>
            <div>
              <div className={cx(s.stepLabel, !st.done && !st.current && s.muted)}>{st.label}</div>
              <div className={s.stepDate}>{st.date ? fmtDate(st.date) : st.done || st.current ? "" : "Pending"}</div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );

  const buyerCard = (
    <Card title="Ordered By">
      <div className={s.person}>
        <Avatar name={row.buyerName} size={40} />
        <span style={{ flex: 1, minWidth: 0 }}>
          {buyerHref ? <Link href={buyerHref} className={s.personName}>{row.buyerName}</Link> : <span className={s.personName}>{row.buyerName}</span>}
          <span className={s.personSub}>{row.buyerMeta}</span>
        </span>
        {buyerHref && <CaretRight size={18} className="nf-muted" />}
      </div>
      <dl className="nf-kv">
        <dt>Email</dt><dd style={{ overflowWrap: "anywhere", textAlign: "right" }}>{row.buyerEmail || "—"}</dd>
        <dt>Phone</dt><dd>{row.buyerPhone || "—"}</dd>
        <dt>Order Type</dt><dd>{row.type}</dd>
        {row.buyerType === "customer" && <><dt>Distributor</dt><dd>{row.ownerRepName}</dd></>}
        <dt>Market</dt><dd>{row.market === "US" ? "United States" : row.market}</dd>
      </dl>
    </Card>
  );

  const addressCard = (
    <Card title="Addresses">
      <div className={s.addrGrid}>
        <div className={s.addr}><h4>Bill To</h4><p>{row.buyerName}<br />{row.shipTo.line1}<br />{row.shipTo.city}, {row.shipTo.state} {row.shipTo.zip}<br />{row.shipTo.country}</p></div>
        <div className={s.addr}><h4>Ship To</h4><p>{row.buyerName}<br />{row.shipTo.line1}<br />{row.shipTo.city}, {row.shipTo.state} {row.shipTo.zip}<br />{row.shipTo.country}</p></div>
      </div>
      <div className="nf-divider" />
      <dl className="nf-kv"><dt>Payment method</dt><dd>{method}</dd></dl>
    </Card>
  );

  return (
    <div className="nf-col" style={{ gap: isDrawer ? 20 : 24 }}>
      {crumbs && !isDrawer && (
        <nav className={cx(s.crumbs, s.hideMobile)} aria-label="Breadcrumb">
          {crumbs.map((c, i) => (
            <span key={i} className="nf-row" style={{ gap: 8 }}>
              {i > 0 && <CaretRight size={12} />}
              {c.href ? <Link href={c.href}>{c.label}</Link> : c.onClick ? <button type="button" onClick={c.onClick}>{c.label}</button> : <span>{c.label}</span>}
            </span>
          ))}
          <CaretRight size={12} /><span className="cur">Order #{row.number}</span>
        </nav>
      )}
      <div className={s.detailHead}>
        {onBack && !isDrawer && <button type="button" className={s.backBtn} onClick={onBack} aria-label={backLabel}><ArrowLeft size={18} /></button>}
        <div className="grow">
          <h2 className={s.detailTitle}>Order #{row.number}</h2>
          <div className={s.detailMeta}>
            <span>{fmtDateLong(row.date)}</span>
            <span className="dv" aria-hidden="true" />
            <span>{shippingLine(row)}</span>
          </div>
        </div>
        <StatusBadge status={row.status} />
      </div>
      {actions}
      {note && (
        <div className={cx("nf-alert", note.tone === "success" ? "is-success" : "is-info")} role="status">
          <CheckCircle size={20} />
          <div className="nf-alert-body" style={{ flex: 1 }}>{note.text}</div>
          <button type="button" className="nf-btn is-text is-sm" onClick={() => setNote(null)} aria-label="Dismiss"><X size={14} /></button>
        </div>
      )}
      {isDrawer ? (
        <div className={cx(s.detailGrid, s.single)}>
          <div className={s.col}>{summaryCard}{totalsCard}{trackingCard}{itemsCard}{paymentsCard}{buyerCard}{addressCard}</div>
        </div>
      ) : (
        <div className={s.detailGrid}>
          <div className={s.col}>{summaryCard}{paymentsCard}{itemsCard}</div>
          <div className={s.col}>{totalsCard}{trackingCard}{buyerCard}{addressCard}</div>
        </div>
      )}
    </div>
  );
}

export function OrderDrawer({ row, onClose, buyerHref }: { row: OrderRow | null; onClose: () => void; buyerHref?: string }) {
  if (!row) return null;
  return (
    <>
      <div className="nf-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="nf-drawer" role="dialog" aria-modal="true" aria-label={`Order ${row.number}`}>
        <div className="nf-drawer-head">
          <div><div className="nf-card-title">Order #{row.number}</div><div className="nf-row-meta">{row.buyerName} · {fmtDate(row.date)}</div></div>
          <button type="button" className="nf-btn is-line is-sm is-icon" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="nf-drawer-body"><OrderDetail row={row} layout="drawer" buyerHref={buyerHref} /></div>
      </aside>
    </>
  );
}
