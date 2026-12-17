import type { Metadata } from "next";
import Link from "next/link";
import {
  RocketLaunch, GraduationCap, SquaresFour, Megaphone, FileText, Scales, Package, Trophy, ShieldCheck, Video,
  FilePdf, Link as LinkIcon, PlayCircle, Article, FileArrowDown, Presentation,
} from "@phosphor-icons/react/dist/ssr";
import { PageHead, Card, Badge } from "@/components/ui";
import {
  PRODUCTS, FAMILIES, RANKS, RETAIL_TIERS, BONUS_TYPES, cycleValue, coachingPct, matchingPcts,
  ACTIVE_PVQ, TEAM_COMM_PVQ_COACH, CYCLE_STRONG, CYCLE_WEAK, CYCLE_CAP, MIN_CHECK, CHECK_FEE, CORE_BONUS, POOL_PCT, PACKS,
} from "@/lib/data";
import { money, num, pct } from "@/lib/format";
import { ResourceOpen } from "./ResourceOpen";
import s from "./resources.module.css";

export const metadata: Metadata = { title: "Resources" };

type Kind = "PDF" | "Video" | "Link" | "Article" | "Form" | "Deck";
interface Item { title: string; meta: string; kind: Kind }
interface Section { id: string; label: string; count: string; blurb: string; Icon: typeof RocketLaunch; items: Item[] }

const KIND_ICON: Record<Kind, typeof FilePdf> = { PDF: FilePdf, Video: PlayCircle, Link: LinkIcon, Article: Article, Form: FileArrowDown, Deck: Presentation };

/** From the designer's dashboard RESOURCES list. Items are plausible placeholders for the prototype. */
const SECTIONS: Section[] = [
  { id: "getting-started", label: "Getting started", count: "12 items", Icon: RocketLaunch, blurb: "Your first two weeks as a distributor, one step at a time.",
    items: [
      { title: "Welcome to New U Life", meta: "Read first · 6 min", kind: "Article" },
      { title: "Set up your replicated site and share link", meta: "Guide · 4 min", kind: "Article" },
      { title: "Your first 72 hours checklist", meta: "PDF · 2 pages", kind: "PDF" },
      { title: "How weekly periods and the 5-week qualification window work", meta: "Video · 7:40", kind: "Video" },
      { title: "Place your first autoship", meta: "Guide · 3 min", kind: "Article" },
    ] },
  { id: "training", label: "Training materials", count: "48 items", Icon: GraduationCap, blurb: "Product knowledge, sharing conversations and team coaching.",
    items: [
      { title: "SomaDerm product knowledge course", meta: "6 lessons · 52 min", kind: "Video" },
      { title: "Hormone health basics for conversations", meta: "Deck · 24 slides", kind: "Deck" },
      { title: "Coaching your first three distributors", meta: "Video · 18:12", kind: "Video" },
      { title: "Reading your Commission Summary", meta: "Guide · 5 min", kind: "Article" },
      { title: "Compliance in social posts: what to say and what to skip", meta: "PDF · 4 pages", kind: "PDF" },
    ] },
  { id: "programs", label: "Programs", count: "9 items", Icon: SquaresFour, blurb: "Rewards, recognition trips and leadership tracks.",
    items: [
      { title: "New U Rewards (Autoship Loyalty) overview", meta: "PDF · 3 pages", kind: "PDF" },
      { title: "Diamond Retreat 2026 qualification", meta: "Program page", kind: "Link" },
      { title: "Leadership Pool and Presidential Pool explained", meta: "Guide · 6 min", kind: "Article" },
      { title: "Core Bonus: five personally sponsored, 125 QV each", meta: "Guide · 3 min", kind: "Article" },
    ] },
  { id: "promotions", label: "Promotions", count: "6 active", Icon: Megaphone, blurb: "Current offers with their qualifying weeks and terms.",
    items: [
      { title: "Double First Order Bonus on enrollment packs", meta: "Ends with the Feb 14 qualifying week", kind: "Article" },
      { title: "Subscription bundle carries extra volume", meta: "While stock lasts", kind: "Article" },
      { title: "Promotion terms and conditions", meta: "PDF · 2 pages", kind: "PDF" },
    ] },
  { id: "forms", label: "Forms", count: "21 items", Icon: FileText, blurb: "Account, tax and payout paperwork.",
    items: [
      { title: "W-9 request for taxpayer identification", meta: "Form · fillable PDF", kind: "Form" },
      { title: "Direct deposit authorization", meta: "Form · fillable PDF", kind: "Form" },
      { title: "Sponsor change request", meta: "Form · requires both signatures", kind: "Form" },
      { title: "Business entity enrollment", meta: "Form · 3 pages", kind: "Form" },
      { title: "Return and exchange request", meta: "Form · 30-day window", kind: "Form" },
    ] },
  { id: "comp-plan", label: "Compensation plan", count: "v11.2 PDF", Icon: Scales, blurb: "The control document and a plain-language summary (below).",
    items: [
      { title: "Compensation Plan Control Document v11.2 (July 2026)", meta: "PDF · 38 pages", kind: "PDF" },
      { title: "What changed in v11.2: Emerging Market qualifications", meta: "Article · 4 min", kind: "Article" },
      { title: "Glossary: PV-Q, CV-Q, BCV, WKLQ", meta: "Article · 3 min", kind: "Article" },
    ] },
  { id: "products", label: "Products", count: `${PRODUCTS.length} items`, Icon: Package, blurb: "Catalog, pricing and volume for every SKU (below).",
    items: [
      { title: "Product catalog 2026", meta: "PDF · 16 pages", kind: "PDF" },
      { title: "SomaDerm usage guide", meta: "PDF · 2 pages", kind: "PDF" },
      { title: "Rose & Cole DermaType quiz", meta: "Link · customer-facing", kind: "Link" },
    ] },
  { id: "marketing", label: "Marketing & recognition", count: "18 items", Icon: Trophy, blurb: "Approved assets, brand rules and recognition templates.",
    items: [
      { title: "Brand guide and logo files", meta: "ZIP · 24 MB", kind: "Link" },
      { title: "Social media templates (approved copy)", meta: "Deck · 30 slides", kind: "Deck" },
      { title: "Rank advancement certificate template", meta: "PDF · editable", kind: "PDF" },
      { title: "Monthly recognition call recording", meta: "Video · 48:05", kind: "Video" },
    ] },
  { id: "policies", label: "Terms & policies", count: "PDF", Icon: ShieldCheck, blurb: "Policies and procedures, privacy and returns.",
    items: [
      { title: "Policies and Procedures", meta: "PDF · 42 pages", kind: "PDF" },
      { title: "Distributor Agreement", meta: "PDF · 6 pages", kind: "PDF" },
      { title: "Return policy", meta: "Article · 2 min", kind: "Article" },
      { title: "Privacy notice", meta: "Link", kind: "Link" },
    ] },
  { id: "video", label: "Video library", count: "27 items", Icon: Video, blurb: "Product, opportunity and training videos you can share.",
    items: [
      { title: "Life. Balanced. — brand story", meta: "Video · 2:10", kind: "Video" },
      { title: "SomaDerm in 90 seconds", meta: "Video · 1:32", kind: "Video" },
      { title: "The opportunity overview", meta: "Video · 9:48", kind: "Video" },
      { title: "Back office walkthrough", meta: "Video · 14:20", kind: "Video" },
    ] },
];

export default function Page() {
  return (
    <main className="nf-main">
      <PageHead title="Resources" sub="Guides, forms, the compensation plan and the product catalog, all in one place." />

      <div className={s.grid}>
        {SECTIONS.map((sec) => (
          <a key={sec.id} href={`#${sec.id}`} className={s.tile}>
            <span className="nf-icon-tile"><sec.Icon size={20} /></span>
            <span className="nf-col" style={{ gap: 2 }}><span className={s.tileName}>{sec.label}</span><span className={s.tileMeta}>{sec.count}</span></span>
          </a>
        ))}
      </div>

      <div className="nf-grid-2">
        {SECTIONS.map((sec) => (
          <div key={sec.id} id={sec.id} className={s.section}><Card title={<span className="nf-row" style={{ gap: 10 }}><sec.Icon size={20} style={{ color: "var(--nf-icon-brand)" }} /> {sec.label}</span>} sub={sec.blurb}>
            <div>
              {sec.items.map((it) => {
                const KIcon = KIND_ICON[it.kind];
                return (
                  <div key={it.title} className={s.item}>
                    <span className={s.kind}><KIcon size={18} /></span>
                    <div className={s.itemBody}><span className={s.itemTitle}>{it.title}</span><span className={s.itemMeta}>{it.kind} · {it.meta}</span></div>
                    <ResourceOpen />
                  </div>
                );
              })}
            </div>
            {sec.id === "comp-plan" && <a href="#plan-summary" className="nf-btn is-line is-sm" style={{ alignSelf: "flex-start" }}>Read the summary below</a>}
            {sec.id === "products" && <a href="#catalog" className="nf-btn is-line is-sm" style={{ alignSelf: "flex-start" }}>Open the catalog below</a>}
          </Card></div>
        ))}
      </div>

      {/* ── Product catalog ─────────────────────────────────── */}
      <div id="catalog" className={s.section}><Card title="Product catalog" sub="Wholesale is your price. Retail is the customer price. Subscribe & Save is the autoship price. QV counts toward qualification; CV is commissionable." flush actions={<Link href="/orders/new" className="nf-btn is-primary is-sm">Place an order</Link>}>
        <div className={s.toc} style={{ padding: "0 20px 16px" }}>
          {FAMILIES.map((f) => <span key={f} className="nf-badge"><i className={s.swatch} style={{ background: PRODUCTS.find((p) => p.family === f)?.tone }} /> {f}</span>)}
        </div>
        <div className="nf-table-wrap" style={{ borderRadius: 0, boxShadow: "none" }}>
          <table className="nf-table">
            <thead>
              <tr><th>Product</th><th>Family</th><th>Size</th><th className="is-num">Wholesale</th><th className="is-num">Retail</th><th className="is-num">Subscribe & Save</th><th className="is-num">QV</th><th className="is-num">CV</th><th>SKU</th></tr>
            </thead>
            <tbody>
              {FAMILIES.flatMap((f) => PRODUCTS.filter((p) => p.family === f)).map((p) => (
                <tr key={p.sku}>
                  <td><span className="nf-lead">{p.name}</span><span className="nf-support">{p.short}</span></td>
                  <td><span className="nf-row" style={{ gap: 8 }}><i className={s.swatch} style={{ background: p.tone }} /> {p.family}</span></td>
                  <td>{p.size}</td>
                  <td className="is-num">{money(p.price)}</td>
                  <td className="is-num">{money(p.retail)}</td>
                  <td className="is-num">{money(p.autoship)}</td>
                  <td className="is-num">{num(p.qv)}</td>
                  <td className="is-num">{num(p.cv)}</td>
                  <td className="nf-muted">{p.sku}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card></div>

      {/* ── Compensation plan summary ──────────────────────── */}
      <div id="plan-summary" className={s.section}><Card title="Compensation plan summary" sub="Compensation Plan Control Document v11.2 (July 2026). Every figure below comes from the plan.">
        <div className={s.consts}>
          <div className={s.const}><span className={s.v}>{ACTIVE_PVQ} PV-Q</span><span className={s.l}>Active (rolling 5 weeks)</span></div>
          <div className={s.const}><span className={s.v}>{TEAM_COMM_PVQ_COACH} PV-Q</span><span className={s.l}>Team Commissions at Coach and above</span></div>
          <div className={s.const}><span className={s.v}>{CYCLE_STRONG} / {CYCLE_WEAK}</span><span className={s.l}>BCV per cycle, strong / weak leg</span></div>
          <div className={s.const}><span className={s.v}>{num(CYCLE_CAP)}</span><span className={s.l}>Cycles per period, maximum</span></div>
          <div className={s.const}><span className={s.v}>{money(MIN_CHECK)}</span><span className={s.l}>Minimum payout</span></div>
          <div className={s.const}><span className={s.v}>{money(CHECK_FEE)}</span><span className={s.l}>Processing fee per payout</span></div>
          <div className={s.const}><span className={s.v}>{pct(POOL_PCT, 1)}</span><span className={s.l}>CCV set aside for each monthly pool</span></div>
          <div className={s.const}><span className={s.v}>{money(PACKS.Associate)} / {money(PACKS.Promoter)} / {money(PACKS.Coach)}</span><span className={s.l}>PACK amounts: Associate / Promoter / Coach</span></div>
        </div>

        <div>
          <h3 className="nf-card-title" style={{ fontSize: 14, marginBottom: 8 }}>Ranks and qualifications</h3>
          <div className="nf-table-wrap">
            <table className="nf-table">
              <thead>
                <tr><th>Rank</th><th className="is-num">Weak-leg volume (WKLQ)</th><th className="is-num">PS active left / right</th><th className="is-num">PS active total</th><th className="is-num">PS at Coach+</th><th className="is-num">PS at Ambassador+</th><th className="is-num">Per cycle</th><th className="is-num">Coaching Bonus</th><th>Matching Bonus by level</th></tr>
              </thead>
              <tbody>
                {RANKS.map((r) => {
                  const m = matchingPcts(r.idx);
                  return (
                    <tr key={r.idx}>
                      <td><span className="nf-lead">{r.name}</span><span className="nf-support">{r.abbr}</span></td>
                      <td className="is-num">{r.wklq ? num(r.wklq) : "—"}</td>
                      <td className="is-num">{r.psLeft} / {r.psRight}</td>
                      <td className="is-num">{r.psActive || "—"}</td>
                      <td className="is-num">{r.psCoach || "—"}</td>
                      <td className="is-num">{r.psAmb || "—"}</td>
                      <td className="is-num">{cycleValue(r.idx) ? money(cycleValue(r.idx)) : "—"}</td>
                      <td className="is-num">{coachingPct(r.idx) ? pct(coachingPct(r.idx)) : "—"}</td>
                      <td>{m.length ? m.map((p, i) => `L${i + 1} ${pct(p)}`).join(" · ") : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <span className="nf-row-meta">Double Diamond, Triple Diamond and Platinum Diamond lift to $32 / $34 / $36 per cycle only at the cycle cap.</span>
        </div>

        <div className="nf-grid-2">
          <div>
            <h3 className="nf-card-title" style={{ fontSize: 14, marginBottom: 8 }}>Retail Commissions</h3>
            <div className="nf-table-wrap">
              <table className="nf-table">
                <thead><tr><th>CV-Q (rolling 5 weeks)</th><th className="is-num">% of customer QV</th><th className="is-num">Product credits</th></tr></thead>
                <tbody>
                  {RETAIL_TIERS.map((t) => (
                    <tr key={t.min}><td><span className="nf-lead">{t.max === Infinity ? `${num(t.min)} and above` : `${num(t.min)} – ${num(t.max, 2)}`}</span></td><td className="is-num">{pct(t.pct)}</td><td className="is-num">{t.credits}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div>
            <h3 className="nf-card-title" style={{ fontSize: 14, marginBottom: 8 }}>Core Bonus (monthly)</h3>
            <dl className="nf-kv" style={{ alignContent: "start" }}>
              <dt>Personally sponsored with {CORE_BONUS.psQV} QV</dt><dd>{CORE_BONUS.ps}</dd>
              <dt>Paid through</dt><dd>{RANKS[CORE_BONUS.maxRankIdx].name}</dd>
              <dt>Bonus</dt><dd>{money(CORE_BONUS.flat)}</dd>
              <dt>With {CORE_BONUS.extraPS} more personally sponsored</dt><dd>{money(CORE_BONUS.extra)}</dd>
            </dl>
          </div>
        </div>

        <div>
          <h3 className="nf-card-title" style={{ fontSize: 14, marginBottom: 8 }}>Bonus types</h3>
          <div className="nf-table-wrap">
            <table className="nf-table">
              <thead><tr><th>Bonus</th><th>Paid</th><th>Tree</th><th>Returns clawed back</th></tr></thead>
              <tbody>
                {BONUS_TYPES.map((b) => (
                  <tr key={b.key}>
                    <td><span className="nf-lead">{b.name}</span></td>
                    <td><Badge tone={b.period === "Weekly" ? "info" : "neutral"}>{b.period}</Badge></td>
                    <td>{b.tree}</td>
                    <td>{b.clawback ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Card></div>
    </main>
  );
}
