"use client";
import { useState } from "react";
import Link from "next/link";
import { Phone, EnvelopeSimple, Clock, CaretDown, Check, Lifebuoy, ChatCircleText } from "@phosphor-icons/react";
import { PageHead, Card, Badge } from "@/components/ui";
import { ACTIVE_PVQ, TEAM_COMM_PVQ_COACH, CYCLE_STRONG, CYCLE_WEAK, CYCLE_CAP, MIN_CHECK, CHECK_FEE, RANKS, cycleValue, LOYALTY_MIN_QV, LOYALTY_STRIKES, LOYALTY_TIERS, RETAIL_TIERS } from "@/lib/data/compplan";
import { money, num, pct, fmtDate, fmtRange, cx } from "@/lib/format";
import s from "./support.module.css";

const SUPPORT = { phone: "1-888-555-0198", hours: "Mon–Fri 8am–6pm MT", email: "support@newulife.com" };
const TOPICS = ["Commissions and payouts", "Orders and shipping", "Autoship", "My account", "Replicated site", "Compensation plan question", "Something else"];

export function SupportClient({ me, period, today }: {
  me: { name: string; id: string; email: string; phone: string };
  period: { start: string; end: string; qualStart: string; qualEnd: string; runDate: string };
  today: string;
}) {
  const [open, setOpen] = useState<number | null>(0);

  const faqs: { q: string; a: React.ReactNode }[] = [
    { q: "How do commission periods work?", a: <>
      <p>Weekly periods run Saturday through Friday. The current period is {fmtRange(period.start, period.end)}. Commissions run the following week and pay out the Friday after the period closes.</p>
      <p>Each weekly period sits inside a rolling 5-week qualification window, {fmtRange(period.qualStart, period.qualEnd)} right now. Your Active status and rank for the week come from the volume inside that window.</p>
    </> },
    { q: "What does Active mean and how do I keep it?", a: <>
      <p>You are Active when you have at least {ACTIVE_PVQ} PV-Q in the rolling 5-week qualification window. PV-Q counts your own orders plus orders from your personally sponsored customers.</p>
      <p>Coach and above need {TEAM_COMM_PVQ_COACH} PV-Q to earn Team Commissions. An autoship with {ACTIVE_PVQ} QV or more keeps you Active without thinking about it.</p>
    </> },
    { q: "How are cycles and Team Commissions calculated?", a: <>
      <p>A cycle is {num(CYCLE_STRONG)} BCV on your strong leg matched with {num(CYCLE_WEAK)} BCV on your weak leg. Each cycle pays {money(cycleValue(1))} as a {RANKS[1].name}, {money(cycleValue(2))} from {RANKS[2].name} through {RANKS[4].name}, and {money(cycleValue(5))} at {RANKS[5].name} and above, up to {num(CYCLE_CAP)} cycles a period.</p>
      <p>Unused volume carries forward on both legs. You can follow it week by week in <Link href="/commissions/volumes">Volume Totals</Link>.</p>
    </> },
    { q: "How does autoship work with New U Rewards?", a: <>
      <p>Each month your autoship ships with more than {LOYALTY_MIN_QV} QV, your consecutive-month counter goes up. {LOYALTY_TIERS[1].status} starts at {LOYALTY_TIERS[1].months} months, {LOYALTY_TIERS[2].status} at {LOYALTY_TIERS[2].months}, {LOYALTY_TIERS[3].status} at {LOYALTY_TIERS[3].months} and {LOYALTY_TIERS[4].status} at {LOYALTY_TIERS[4].months}.</p>
      <p>{LOYALTY_STRIKES} missed months within 12 reset your streak and status. Maintenance packs do not count toward the streak. See <Link href="/rewards">New U Rewards</Link> for your current status.</p>
    </> },
    { q: "When and how am I paid?", a: <>
      <p>Payouts go to the method in <Link href="/settings#payout">Settings › Payout method</Link>. The minimum payout is {money(MIN_CHECK)}; smaller balances carry forward to the next period. A {money(CHECK_FEE)} processing fee applies to each payout.</p>
      <p>Returns on orders that already paid Retail, First Order, Coaching or Matching bonuses are clawed back from a later period.</p>
    </> },
    { q: "How do Retail Commissions and product credits work?", a: <>
      <p>You earn a percentage of the QV on your personally sponsored customers' orders. The rate follows your rolling 5-week customer volume (CV-Q): {RETAIL_TIERS.map((t, i) => `${pct(t.pct)} ${t.max === Infinity ? `from ${num(t.min)} CV-Q` : `up to ${num(t.max, 2)}`}`).join(", ")}.</p>
      <p>Tiers two through four also add {RETAIL_TIERS[1].credits}, {RETAIL_TIERS[2].credits} and {RETAIL_TIERS[3].credits} product credits for the period.</p>
    </> },
    { q: "Can I change my autoship date or skip a month?", a: <>
      <p>Yes. Open <Link href="/orders/subscriptions">Subscriptions</Link> or the autoship card on <Link href="/rewards">New U Rewards</Link> to move the ship date or skip. Moving the date inside the same month keeps your streak; a skipped month counts as a missed month.</p>
    </> },
    { q: "Why does my commission differ from my payout?", a: <>
      <p>Commission is what the period earned. Payout is what reaches your account after clawbacks from returns and the {money(CHECK_FEE)} processing fee, and only when the balance reaches {money(MIN_CHECK)}. <Link href="/commissions/details">Commission Details</Link> lists every line, including clawbacks and fees.</p>
    </> },
  ];

  // ── Request form
  const [form, setForm] = useState({ topic: TOPICS[0], subject: "", order: "", message: "", reply: "email" as "email" | "phone" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [ticket, setTicket] = useState<string | null>(null);
  const submit = () => {
    const e: Record<string, string> = {};
    if (form.subject.trim().length < 4) e.subject = "Give your request a short subject.";
    if (form.message.trim().length < 20) e.message = "Add a few more details so we can help on the first reply.";
    setErr(e);
    if (Object.keys(e).length) return;
    // Deterministic ticket number from the subject and today's date, so the prototype never calls Math.random().
    let h = 0; for (const ch of form.subject + today) h = (h * 31 + ch.charCodeAt(0)) % 99991;
    setTicket(`NUL-${String(10000 + h).slice(0, 5)}`);
  };
  const reset = () => { setForm({ topic: TOPICS[0], subject: "", order: "", message: "", reply: "email" }); setErr({}); setTicket(null); };

  return (
    <main className="nf-main">
      <PageHead title="Help & Support" sub="Member Support is here for account, order and commission questions. Most answers below come straight from the compensation plan." />

      <Card title="Contact Member Support" sub="Real people, Mountain Time.">
        <div className={s.contact}>
          <div className={s.contactTile}>
            <span className="nf-icon-tile"><Phone size={20} /></span>
            <div className={s.contactBody}><span className={s.contactLabel}>Call</span><span className={s.contactValue}><a href={`tel:${SUPPORT.phone.replace(/\D/g, "")}`}>{SUPPORT.phone}</a></span><span className="nf-row-meta">Have your ID ready: {me.id}</span></div>
          </div>
          <div className={s.contactTile}>
            <span className="nf-icon-tile"><EnvelopeSimple size={20} /></span>
            <div className={s.contactBody}><span className={s.contactLabel}>Email</span><span className={s.contactValue}><a href={`mailto:${SUPPORT.email}`}>{SUPPORT.email}</a></span><span className="nf-row-meta">Replies within one business day</span></div>
          </div>
          <div className={s.contactTile}>
            <span className="nf-icon-tile is-neutral"><Clock size={20} /></span>
            <div className={s.contactBody}><span className={s.contactLabel}>Hours</span><span className={s.contactValue}>{SUPPORT.hours}</span><span className="nf-row-meta">Closed on US holidays</span></div>
          </div>
        </div>
      </Card>

      <div className="nf-split">
        <Card title="Common questions" sub="Tap a question to open the answer.">
          <div className={s.faq}>
            {faqs.map((f, i) => (
              <div key={f.q} className={cx(s.q, open === i && s.isOpen)}>
                <button type="button" className={s.qBtn} aria-expanded={open === i} aria-controls={`faq-${i}`} onClick={() => setOpen(open === i ? null : i)}>
                  <span style={{ flex: 1 }}>{f.q}</span><CaretDown size={18} />
                </button>
                {open === i && <div id={`faq-${i}`} className={s.a}>{f.a}</div>}
              </div>
            ))}
          </div>
          <span className="nf-row-meta">Need the full detail? The plan summary and control document are in <Link href="/resources#plan-summary">Resources</Link>.</span>
        </Card>

        <Card title="Submit a request" sub="We reply by email unless you ask for a call.">
          {ticket ? (
            <div className={s.ticket} role="status">
              <div className="nf-row" style={{ gap: 10 }}><span className="nf-icon-tile is-success" style={{ width: 32, height: 32 }}><Check size={16} /></span><span className="nf-row-title">Your request is in</span></div>
              <dl className="nf-kv">
                <dt>Ticket</dt><dd>{ticket}</dd>
                <dt>Topic</dt><dd>{form.topic}</dd>
                <dt>Reply by</dt><dd>{form.reply === "email" ? me.email : me.phone}</dd>
              </dl>
              <span className="nf-row-meta">A copy is on its way to {me.email}. Member Support replies within one business day, {SUPPORT.hours}.</span>
              <button type="button" className="nf-btn is-line" onClick={reset} style={{ alignSelf: "flex-start" }}>Send another request</button>
            </div>
          ) : (
            <div className="nf-col" style={{ gap: 16 }}>
              <div className={s.form}>
                <label className={cx("nf-field", s.full)}><span className="nf-label">Topic</span>
                  <select className="nf-input" value={form.topic} onChange={(e) => setForm((f) => ({ ...f, topic: e.target.value }))}>{TOPICS.map((t) => <option key={t}>{t}</option>)}</select>
                </label>
                <label className={cx("nf-field", s.full)}><span className="nf-label">Subject</span>
                  <input className={cx("nf-input", err.subject && "is-error")} value={form.subject} placeholder="One line about what you need" onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} />
                  {err.subject && <span className="nf-helper is-error">{err.subject}</span>}
                </label>
                <label className={cx("nf-field", s.full)}><span className="nf-label">Order number <span className="nf-muted">(optional)</span></span>
                  <input className="nf-input" value={form.order} placeholder="e.g. 4805959" inputMode="numeric" onChange={(e) => setForm((f) => ({ ...f, order: e.target.value }))} />
                </label>
                <label className={cx("nf-field", s.full)}><span className="nf-label">Details</span>
                  <textarea className={cx("nf-input", s.textarea, err.message && "is-error")} value={form.message} placeholder="What happened, and what would help" onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} />
                  <span className={cx("nf-helper", err.message && "is-error")}>{err.message ?? `Signed in as ${me.name} · ${me.id}`}</span>
                </label>
              </div>
              <div className="nf-col" style={{ gap: 6 }}>
                <span className="nf-label">How should we reply?</span>
                <div className="nf-seg" role="radiogroup" aria-label="Reply method" style={{ alignSelf: "flex-start" }}>
                  <button type="button" className={cx(form.reply === "email" && "is-active")} role="radio" aria-checked={form.reply === "email"} onClick={() => setForm((f) => ({ ...f, reply: "email" }))}>Email · {me.email}</button>
                  <button type="button" className={cx(form.reply === "phone" && "is-active")} role="radio" aria-checked={form.reply === "phone"} onClick={() => setForm((f) => ({ ...f, reply: "phone" }))}>Call · {me.phone}</button>
                </div>
              </div>
              <div className="nf-row is-wrap">
                <button type="button" className="nf-btn is-primary" onClick={submit}><ChatCircleText size={20} /> Send request</button>
                <Badge tone="neutral"><Lifebuoy size={12} /> Replies within one business day</Badge>
              </div>
            </div>
          )}
        </Card>
      </div>
      <span className="nf-row-meta">Period dates as of {fmtDate(today)}. Commission run for the current period: {fmtDate(period.runDate)}.</span>
    </main>
  );
}
