/** Small shared primitives built on the globals.css classes. Server-safe (no hooks). */
import Link from "next/link";
import { initials, AVATAR_TINTS, toneFor, money as fmtMoney, cx } from "@/lib/format";
import { RANKS } from "@/lib/data/compplan";

export function Avatar({ name, size = 32, tone }: { name: string; size?: 24 | 32 | 40 | 48; tone?: number }) {
  const [bg, fg] = AVATAR_TINTS[(tone ?? toneFor(name)) % AVATAR_TINTS.length];
  return <span className={`nf-avatar is-${size}`} style={{ background: bg, color: fg }} aria-hidden="true">{initials(name)}</span>;
}

export type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "brand" | "purple";
export function Badge({ children, tone = "neutral", dot }: { children: React.ReactNode; tone?: Tone; dot?: boolean }) {
  return <span className={cx("nf-badge", tone !== "neutral" && `is-${tone}`)}>{dot && <span className="nf-dot" />}{children}</span>;
}

export function RankBadge({ idx }: { idx: number }) {
  const tone: Tone = idx >= 8 ? "purple" : idx >= 5 ? "brand" : idx >= 2 ? "info" : idx >= 1 ? "success" : "neutral";
  return <Badge tone={tone}>{RANKS[idx]?.name ?? "Associate"}</Badge>;
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, Tone> = { Shipped: "success", Posted: "info", Processing: "warning", Returned: "danger", Void: "neutral", Paid: "success", Committed: "info", Open: "warning", Projected: "neutral", Active: "success", Paused: "warning", "Payment failed": "danger", Cancelled: "neutral", Yes: "success", No: "danger" };
  return <Badge tone={map[status] ?? "neutral"} dot>{status}</Badge>;
}

export function Money({ value, kind, sign, currency }: { value: number; kind?: "credit" | "debit" | "refund" | "pending" | "auto"; sign?: boolean; currency?: string }) {
  const k = kind === "auto" ? (value < 0 ? "refund" : "credit") : kind;
  return <span className={cx("nf-money", k && `is-${k}`)}>{fmtMoney(value, { sign, currency })}</span>;
}

export function PageHead({ title, sub, actions, crumbs }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode; crumbs?: { label: string; href?: string }[] }) {
  return (
    <div className="nf-page-head">
      <div>
        {crumbs && <div className="nf-row nf-sm nf-muted" style={{ gap: 6, marginBottom: 6, fontWeight: 500 }}>{crumbs.map((c, i) => <span key={i} className="nf-row" style={{ gap: 6 }}>{i > 0 && <span>/</span>}{c.href ? <Link href={c.href}>{c.label}</Link> : <span>{c.label}</span>}</span>)}</div>}
        <h1 className="nf-page-title">{title}</h1>
        {sub && <p className="nf-page-sub">{sub}</p>}
      </div>
      {actions && <div className="nf-row is-wrap">{actions}</div>}
    </div>
  );
}

export function Card({ title, sub, actions, children, className, style, flush, feature }: { title?: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; style?: React.CSSProperties; flush?: boolean; feature?: boolean }) {
  return (
    <section className={cx("nf-card", flush && "is-flush", feature && "is-feature", className)} style={style}>
      {(title || actions) && (
        <div className="nf-row is-between" style={flush ? { padding: "20px 20px 0" } : undefined}>
          <div><h2 className="nf-card-title">{title}</h2>{sub && <div className="nf-row-meta" style={{ marginTop: 2 }}>{sub}</div>}</div>
          {actions && <div className="nf-row is-wrap">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Metric({ label, value, delta, deltaTone, icon, sub }: { label: string; value: React.ReactNode; delta?: React.ReactNode; deltaTone?: "up" | "down" | "flat"; icon?: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="nf-metric">
      <div className="nf-row is-between" style={{ alignItems: "flex-start" }}>
        <span className="nf-metric-label">{label}</span>
        {icon && <span className="nf-icon-tile">{icon}</span>}
      </div>
      <div className="nf-metric-value">{value}</div>
      {(delta || sub) && <div className="nf-row is-between"><span className={cx("nf-metric-delta", deltaTone === "up" && "is-up", deltaTone === "down" && "is-down")}>{delta}</span>{sub && <span className="nf-row-meta">{sub}</span>}</div>}
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon?: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return <div className="nf-empty">{icon && <div className="nf-empty-icon">{icon}</div>}<div className="nf-empty-title">{title}</div>{body && <div className="nf-empty-body">{body}</div>}{action}</div>;
}

export function Progress({ value, tone }: { value: number; tone?: "success" | "warning" }) {
  return <div className={cx("nf-progress", tone && `is-${tone}`)} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} /></div>;
}
