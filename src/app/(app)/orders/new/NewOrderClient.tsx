"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Minus, ShoppingCartSimple, CheckCircle, MapPin, CreditCard, ArrowLeft, Trash, Package } from "@phosphor-icons/react";
import { PageHead, Card, Money, Badge, Empty } from "@/components/ui";
import { PRODUCTS, FAMILIES, PRODUCT_BY_SKU, type ProductFamily } from "@/lib/data/products";
import type { Address } from "@/lib/data/types";
import { money, num, fmtDate, cx } from "@/lib/format";
import s from "../_shared/orders.module.css";

const TAX_RATE = 0.0685;
const FREE_SHIPPING_OVER = 150;
const SHIPPING = { wholesale: 9.95, autoship: 8.75 } as const;
const round2 = (n: number) => Math.round(n * 100) / 100;

type PriceMode = "wholesale" | "autoship";
type Step = "shop" | "review" | "done";

export function NewOrderClient({ me, payment, autoshipFrequency, autoshipNext, nextOrderNumber, today }: {
  me: { name: string; id: string; email: string; phone: string; address: Address; market: string };
  payment: { brand: string; last4: string };
  autoshipFrequency: "Monthly" | "Bimonthly" | null;
  autoshipNext: string | null;
  nextOrderNumber: string;
  today: string;
}) {
  const [family, setFamily] = useState<"All" | ProductFamily>("All");
  const [mode, setMode] = useState<PriceMode>("wholesale");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [step, setStep] = useState<Step>("shop");

  const priceOf = (sku: string) => (mode === "autoship" ? PRODUCT_BY_SKU[sku].autoship : PRODUCT_BY_SKU[sku].price);
  const setQty = (sku: string, qty: number) => setCart((c) => { const n = { ...c }; if (qty <= 0) delete n[sku]; else n[sku] = Math.min(12, qty); return n; });

  const lines = useMemo(() => Object.entries(cart).map(([sku, qty]) => { const p = PRODUCT_BY_SKU[sku]; const price = priceOf(sku); return { sku, name: p.name, family: p.family, qty, price, qv: p.qv * qty, cv: p.cv * qty, total: round2(price * qty) }; }), [cart, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const subtotal = round2(lines.reduce((a, l) => a + l.total, 0));
  const shipping = lines.length === 0 ? 0 : subtotal >= FREE_SHIPPING_OVER ? 0 : SHIPPING[mode];
  const tax = round2(subtotal * TAX_RATE);
  const total = round2(subtotal + shipping + tax);
  const qv = lines.reduce((a, l) => a + l.qv, 0);
  const cv = lines.reduce((a, l) => a + l.cv, 0);
  const itemCount = lines.reduce((a, l) => a + l.qty, 0);
  const visible = PRODUCTS.filter((p) => p.family !== "Packs" && (family === "All" || p.family === family));

  const totals = (
    <dl className="nf-kv">
      <dt>Subtotal ({num(itemCount)} item{itemCount === 1 ? "" : "s"})</dt><dd><Money value={subtotal} /></dd>
      <dt>Qualifying volume</dt><dd>{num(qv)} QV</dd>
      <dt>Commissionable volume</dt><dd>{num(cv)} CV</dd>
      <dt>Shipping</dt><dd>{lines.length === 0 ? "—" : shipping === 0 ? "Free" : <Money value={shipping} />}</dd>
      <dt>Tax ({(TAX_RATE * 100).toFixed(2)}%)</dt><dd><Money value={tax} /></dd>
    </dl>
  );
  const grand = <dl className={cx("nf-kv", s.kvTotal)}><dt>Total</dt><dd><Money value={total} /></dd></dl>;

  const shipCard = (
    <Card title="Ship to">
      <div className="nf-row" style={{ alignItems: "flex-start" }}>
        <span className="nf-icon-tile"><MapPin size={20} /></span>
        <div className={s.addr}><p style={{ fontSize: 14, color: "var(--nf-text-primary)" }}>{me.name}<br />{me.address.line1}<br />{me.address.city}, {me.address.state} {me.address.zip}<br />{me.address.country}</p><p>{me.email} · {me.phone}</p></div>
      </div>
    </Card>
  );
  const payCard = (
    <Card title="Payment">
      <div className="nf-row" style={{ alignItems: "flex-start" }}>
        <span className="nf-icon-tile"><CreditCard size={20} /></span>
        <div><div className="nf-row-title">{payment.brand} •••• {payment.last4}</div><div className="nf-row-meta">Card on file · charged when the order posts</div></div>
      </div>
    </Card>
  );

  const stepsBar = (
    <div className={s.steps} aria-label="Checkout progress">
      <span className={cx(step === "shop" && "on")}><span className={s.stepNum}>1</span>Choose products</span><span>›</span>
      <span className={cx(step === "review" && "on")}><span className={s.stepNum}>2</span>Review order</span><span>›</span>
      <span className={cx(step === "done" && "on")}><span className={s.stepNum}>3</span>Confirmation</span>
    </div>
  );

  if (step === "done") {
    return (
      <main className="nf-main">
        <PageHead title="Place New Order" sub="Your order has been received." />
        {stepsBar}
        <div className="nf-alert is-success" role="status">
          <CheckCircle size={20} />
          <div><div className="nf-alert-title">Order placed (prototype) — #{nextOrderNumber}</div><div className="nf-alert-body">Nothing was charged. In the live back office this order would post with {num(qv)} QV and {num(cv)} CV to your {fmtDate(today)} volume and appear under Personal Orders.</div></div>
        </div>
        <div className="nf-grid-2">
          <Card title={`Order #${nextOrderNumber}`} sub={`${fmtDate(today)} · ${mode === "autoship" ? "Autoship pricing" : "Wholesale pricing"} · Processing`}>
            <div className={s.items}>
              {lines.map((l) => (
                <div key={l.sku} className={s.item} style={{ padding: "12px 0" }}>
                  <span className={cx(s.thumb, s.thumb44)} aria-hidden="true"><Package size={20} /></span>
                  <div className="grow" style={{ flex: 1, minWidth: 0 }}><p className={s.prodName} style={{ fontSize: 14 }}>{l.name}</p><p className={s.prodSub}>SKU {l.sku} · Qty {l.qty} · {num(l.qv)} QV</p></div>
                  <span className={s.prodPrice} style={{ fontSize: 14 }}><Money value={l.total} /></span>
                </div>
              ))}
            </div>
            <div className="nf-divider" />
            {totals}
            <div className="nf-divider" />
            {grand}
          </Card>
          <div className="nf-col" style={{ gap: 20 }}>
            {shipCard}
            {payCard}
            <div className="nf-row is-wrap">
              <Link href={`/orders/personal?order=${nextOrderNumber}`} className="nf-btn is-primary">View in Personal Orders</Link>
              <button type="button" className="nf-btn is-line" onClick={() => { setCart({}); setStep("shop"); }}>Start another order</button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (step === "review") {
    return (
      <main className="nf-main">
        <PageHead title="Review order" sub="Check the items, shipping address and payment before you place the order." actions={<button type="button" className="nf-btn is-line" onClick={() => setStep("shop")}><ArrowLeft size={20} /> Back to cart</button>} />
        {stepsBar}
        <div className={s.shopGrid}>
          <Card title="Items" sub={`${num(itemCount)} item${itemCount === 1 ? "" : "s"} · ${mode === "autoship" ? "Autoship (Subscribe & Save) pricing" : "Wholesale pricing"}`} flush>
            <div className="nf-table-wrap" style={{ borderRadius: 0, boxShadow: "none", marginTop: 16 }}>
              <table className="nf-table">
                <thead><tr><th>Product</th><th className="is-num">Qty</th><th className="is-num">Price</th><th className="is-num">QV</th><th className="is-num">CV</th><th className="is-num">Total</th></tr></thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.sku}>
                      <td><span className="nf-lead">{l.name}</span><span className="nf-support">SKU {l.sku} · {l.family}</span></td>
                      <td className="is-num">{l.qty}</td>
                      <td className="is-num"><Money value={l.price} /></td>
                      <td className="is-num">{num(l.qv)}</td>
                      <td className="is-num">{num(l.cv)}</td>
                      <td className="is-num nf-lead"><Money value={l.total} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <div className={cx("nf-col", s.sticky)} style={{ gap: 20 }}>
            <Card title="Order total">
              {totals}
              <div className="nf-divider" />
              {grand}
              {mode === "autoship" && <div className="nf-row-meta">{autoshipFrequency ? `Added to your ${autoshipFrequency.toLowerCase()} autoship${autoshipNext ? ` · next run ${fmtDate(autoshipNext)}` : ""}.` : "This creates a monthly autoship you can pause any time."}</div>}
              <button type="button" className="nf-btn is-primary" style={{ width: "100%" }} onClick={() => setStep("done")}><CheckCircle size={20} /> Place order · {money(total)}</button>
              <div className="nf-helper">Prototype — no payment is taken and no order is created.</div>
            </Card>
            {shipCard}
            {payCard}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="nf-main is-wide">
      <PageHead title="Place New Order" sub="Choose products at wholesale, or switch to autoship pricing to add them to your subscription." />
      {stepsBar}
      <div className={s.shopGrid}>
        <div className="nf-col" style={{ gap: 20 }}>
          <div className={s.filters}>
            <div className="nf-seg" role="group" aria-label="Pricing">
              <button type="button" className={cx(mode === "wholesale" && "is-active")} onClick={() => setMode("wholesale")}>Wholesale</button>
              <button type="button" className={cx(mode === "autoship" && "is-active")} onClick={() => setMode("autoship")}>Autoship price</button>
            </div>
            <div className="nf-pills" role="tablist" aria-label="Product family">
              <button type="button" role="tab" aria-selected={family === "All"} className={cx("nf-pill", family === "All" && "is-active")} onClick={() => setFamily("All")}>All</button>
              {FAMILIES.filter((f) => f !== "Packs").map((f) => <button key={f} type="button" role="tab" aria-selected={family === f} className={cx("nf-pill", family === f && "is-active")} onClick={() => setFamily(f)}>{f}</button>)}
            </div>
          </div>

          <div className={s.productGrid}>
            {visible.map((p) => {
              const qty = cart[p.sku] ?? 0;
              const price = mode === "autoship" ? p.autoship : p.price;
              return (
                <article key={p.sku} className={cx(s.product, qty > 0 && s.inCart)}>
                  <div className="nf-row" style={{ alignItems: "flex-start" }}>
                    <span className={s.swatch} style={{ background: p.tone }} aria-hidden="true" />
                    <div style={{ minWidth: 0, flex: 1 }}><p className={s.prodTitle}>{p.name}</p><p className={s.prodShort}>{p.short}</p></div>
                  </div>
                  <div className="nf-row is-between is-wrap" style={{ gap: 6 }}>
                    <span className={s.price}>{money(price)}{mode === "autoship" && p.autoship < p.price && <span className={s.priceWas}>{money(p.price)}</span>}</span>
                    <span className="nf-row-meta">{p.size}</span>
                  </div>
                  <div className="nf-row is-wrap" style={{ gap: 6 }}><Badge tone="info">{num(p.qv)} QV</Badge><Badge>{num(p.cv)} CV</Badge></div>
                  {qty === 0 ? (
                    <button type="button" className="nf-btn is-line is-sm" onClick={() => setQty(p.sku, 1)}><Plus size={16} /> Add</button>
                  ) : (
                    <div className="nf-row is-between">
                      <div className={s.stepper}>
                        <button type="button" aria-label={`Remove one ${p.name}`} onClick={() => setQty(p.sku, qty - 1)}><Minus size={14} /></button>
                        <span>{qty}</span>
                        <button type="button" aria-label={`Add one ${p.name}`} disabled={qty >= 12} onClick={() => setQty(p.sku, qty + 1)}><Plus size={14} /></button>
                      </div>
                      <span className="nf-semibold nf-sm nf-tabular">{money(price * qty)}</span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>

        <div className={cx("nf-col", s.sticky)} style={{ gap: 20 }}>
          <Card title="Your cart" sub={lines.length === 0 ? "Nothing added yet" : `${num(itemCount)} item${itemCount === 1 ? "" : "s"} · ${mode === "autoship" ? "autoship pricing" : "wholesale pricing"}`} actions={lines.length > 0 ? <button type="button" className="nf-btn is-text is-sm" onClick={() => setCart({})}><Trash size={14} /> Clear</button> : undefined}>
            {lines.length === 0 ? <Empty icon={<ShoppingCartSimple size={24} />} title="Your cart is empty" body={`Add products to see QV, CV and totals. Shipping is free on orders over ${money(FREE_SHIPPING_OVER)}.`} /> : (
              <>
                <div>
                  {lines.map((l) => (
                    <div key={l.sku} className={s.cartLine}>
                      <div style={{ minWidth: 0 }}><div className="nf-row-title" style={{ fontSize: 12 }}>{l.name}</div><div className="nf-row-meta">{num(l.qv)} QV · {num(l.cv)} CV · {money(l.price)} each</div></div>
                      <div className="nf-col" style={{ alignItems: "flex-end", gap: 4 }}>
                        <span className="nf-semibold nf-sm nf-tabular"><Money value={l.total} /></span>
                        <div className={s.stepper}><button type="button" aria-label="Remove one" onClick={() => setQty(l.sku, l.qty - 1)}><Minus size={12} /></button><span>{l.qty}</span><button type="button" aria-label="Add one" disabled={l.qty >= 12} onClick={() => setQty(l.sku, l.qty + 1)}><Plus size={12} /></button></div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="nf-divider" />
                {totals}
                {subtotal > 0 && subtotal < FREE_SHIPPING_OVER && <div className="nf-helper">Add {money(FREE_SHIPPING_OVER - subtotal)} more for free shipping.</div>}
                <div className="nf-divider" />
                {grand}
              </>
            )}
            <button type="button" className="nf-btn is-primary" style={{ width: "100%" }} disabled={lines.length === 0} onClick={() => { setStep("review"); if (typeof window !== "undefined") window.scrollTo({ top: 0 }); }}>Review order</button>
          </Card>
          {shipCard}
          {payCard}
        </div>
      </div>
    </main>
  );
}
