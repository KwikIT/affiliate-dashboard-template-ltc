"use client";
import { useState } from "react";
import { CaretLeft, CaretRight, CheckCircle, CircleDashed, Crown, Lightbulb, Scales } from "@phosphor-icons/react";
import { Progress } from "@/components/ui";
import { cx, fmtRange, num } from "@/lib/format";
import type { Live, RankClimb } from "./shared";
import s from "./dashboard.module.css";

const LEFT_COLOR = "var(--nf-chart-series-1)", RIGHT_COLOR = "var(--nf-chart-series-3)";

function Bar({ value, met }: { value: number; met: boolean }) {
  const fill = met ? "var(--nf-bg-success-default)" : "var(--nf-bg-warning-default)";
  return <span className={s.bar}><span style={{ width: `${Math.max(2, Math.min(100, value * 100))}%`, background: fill }} /></span>;
}

// One leg's rolling weeks as a stacked column, alternating colour and tint per week.
function StackColumn({ segments, scaleMax, color, tint, height = 180 }: { segments: number[]; scaleMax: number; color: string; tint: string; height?: number }) {
  let y = height;
  const rects = segments.map((v, i) => { const h = Math.max(3, (v / scaleMax) * height); y -= h; return <rect key={i} x={0} y={y} width={100} height={h} fill={i % 2 ? color : tint} stroke="var(--nf-bg-canvas)" strokeWidth={1} />; });
  return <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ width: "100%", height, borderRadius: 6 }} aria-hidden="true">{rects}</svg>;
}

export function RankClimbCard({ data, error }: Live<RankClimb>) {
  const [rankOffset, setRankOffset] = useState(1);
  if (!data) {
    return (
      <section className="nf-card">
        <h2 className="nf-card-title">Your climb to the next rank</h2>
        <div className="nf-alert is-warning"><span className="nf-alert-body" style={{ fontSize: 13 }}>{error}</span></div>
      </section>
    );
  }

  const { paidAsRankIdx, lifetimeRankIdx, weakerLegQv: weaker, legQv, requirements, rollingWeeks, ranks } = data;
  const maxOffset = ranks.length - 1 - paidAsRankIdx;
  const targetIdx = Math.min(ranks.length - 1, paidAsRankIdx + Math.max(1, rankOffset));
  const floorRank = ranks[Math.max(0, targetIdx - 1)], nextRank = ranks[targetIdx];
  const climbPct = Math.max(0, Math.min(1, (weaker - floorRank.wklq) / Math.max(1, nextRank.wklq - floorRank.wklq)));
  const gap = Math.max(0, nextRank.wklq - weaker);

  const reqs = requirements[targetIdx] ?? [];
  const shortfalls = reqs.filter((r) => r.have < r.need).map((r) => `${num(r.need - r.have)} more on “${r.label.toLowerCase()}”`);
  const weakSideWord = legQv.left <= legQv.right ? "left" : "right";
  const rankAdvice = shortfalls.length === 0
    ? `You meet every requirement for ${nextRank.name}. It locks in when the bonus run closes Friday.`
    : `For ${nextRank.name} you need ${shortfalls.join(", and ")}. Sponsoring into your ${weakSideWord} leg moves the QV and the sponsor count at once; growth on the other leg does nothing for your rank right now.`;

  // Oldest first, so the newest week sits on top of each column.
  const rolling = rollingWeeks.map((w, i) => ({ label: i === 0 ? "This week" : `W-${i}`, dates: fmtRange(w.start, w.end), left: w.left, right: w.right })).reverse();
  const totL = rolling.reduce((a, r) => a + r.left, 0), totR = rolling.reduce((a, r) => a + r.right, 0);
  const lesser = Math.min(totL, totR) || 1;
  // At least 1: with no volume on either leg (e.g. a new rep) the columns would divide by zero.
  const scaleMax = Math.max(1, Math.min(Math.max(totL, totR), lesser * 2));
  const ratio = Math.max(totL, totR) / Math.max(1, Math.min(totL, totR));

  return (
    <section className="nf-card">
      <div className="nf-row is-between is-wrap" style={{ alignItems: "flex-start", gap: 16 }}>
        <span className="nf-col" style={{ gap: 4 }}>
          <h2 className="nf-card-title">Your climb to {nextRank.name}</h2>
          <span className={s.sub13} style={{ maxWidth: 520 }}>Rank is set by your <b className="nf-subtle">weaker leg</b> over a rolling five weeks. Only the smaller of your two numbers counts, so the fastest way up is to grow the leg that is behind.</span>
        </span>
        <div className="nf-col" style={{ gap: 6, alignItems: "flex-end" }}>
          <div className="nf-row" style={{ gap: 6 }}>
            <button type="button" className={s.stepBtn} disabled={rankOffset <= 1} aria-label="Previous rank" onClick={() => setRankOffset((o) => Math.max(1, o - 1))}><CaretLeft size={15} /></button>
            <span className={s.goldPill}><Crown size={14} weight="fill" /> Paid as {ranks[paidAsRankIdx].name}</span>
            <button type="button" className={s.stepBtn} disabled={rankOffset >= maxOffset} aria-label="Next rank" onClick={() => setRankOffset((o) => Math.min(maxOffset, o + 1))}><CaretRight size={15} /></button>
          </div>
          <span className="nf-row-meta" style={{ fontSize: 11 }}>{targetIdx > lifetimeRankIdx ? `A new lifetime rank: you have never held ${nextRank.name}` : "Lifetime rank already earned"}</span>
        </div>
      </div>

      <div className="nf-col" style={{ gap: 10 }}>
        <div className="nf-row is-between is-wrap" style={{ alignItems: "baseline" }}>
          <span className="nf-row" style={{ gap: 8, alignItems: "baseline" }}><span className="nf-metric-value">{num(weaker)}</span><span className="nf-row-meta" style={{ fontSize: 14, fontWeight: 500 }}>weaker-leg QV, 5-week rolling</span></span>
          <span style={{ fontWeight: 500, color: "var(--nf-text-warning)" }}>{num(gap)} QV to go on your weaker leg</span>
        </div>
        <Progress value={climbPct} />
        <div className="nf-row is-between nf-sm"><span className="nf-muted" style={{ fontWeight: 500 }}>{num(floorRank.wklq)} · {floorRank.name}</span><b style={{ fontSize: 11 }}>{num(nextRank.wklq)} · {nextRank.name}</b></div>
      </div>

      <div className={s.dashed} />
      <div className="nf-col" style={{ gap: 10 }}>
        <span className={s.h13}>What {nextRank.name} needs</span>
        {reqs.length === 0 && <span className="nf-row-meta">ByDesign lists no requirements for {nextRank.name}.</span>}
        {reqs.map((r) => (
          <div key={r.label} className="nf-row" style={{ gap: 12 }}>
            {r.met ? <CheckCircle size={20} weight="fill" style={{ color: "var(--nf-icon-success)", flexShrink: 0 }} /> : <CircleDashed size={20} style={{ color: "var(--nf-icon-warning)", flexShrink: 0 }} />}
            <span className="nf-col" style={{ gap: 3, flex: 1, minWidth: 0 }}>
              <span className="nf-row is-between" style={{ alignItems: "baseline" }}><span className={s.sub13} style={{ color: "var(--nf-text-subtle)", fontWeight: 500 }}>{r.label}</span><b className="nf-sm nf-tabular" style={{ color: r.met ? "var(--nf-green-600)" : "var(--nf-orange-700)", whiteSpace: "nowrap" }}>{num(r.have)} / {num(r.need)}</b></span>
              <Bar value={r.have / r.need} met={r.met} />
            </span>
          </div>
        ))}
        {reqs.length > 0 && <div className={cx("nf-alert is-warning", s.advice)}><Lightbulb size={20} style={{ color: "var(--nf-icon-warning)", flexShrink: 0 }} /><span className="nf-alert-body" style={{ fontSize: 13 }}>{rankAdvice}</span></div>}
      </div>

      <div className={s.dashed} />
      <div className="nf-col" style={{ gap: 12 }}>
        <div className="nf-row is-between is-wrap" style={{ alignItems: "baseline" }}><span className={s.h13}>Your rolling five-week window</span><span className="nf-row-meta">Each Friday the oldest week drops off and this week joins</span></div>
        <div className={s.stacks}>
          {([["Left leg", totL, rolling.map((r) => r.left), LEFT_COLOR, "var(--nf-brand-100)", totL < totR], ["Right leg", totR, rolling.map((r) => r.right), RIGHT_COLOR, "var(--nf-tertiary-100)", totR <= totL]] as const).map(([name, total, segs, color, tint, weak]) => (
            <div key={name} className="nf-col" style={{ gap: 8, flex: 1, minWidth: 0 }}>
              <div className="nf-row is-between" style={{ alignItems: "baseline", gap: 8 }}>
                <span className="nf-row" style={{ gap: 6 }}><i className={s.sq} style={{ background: color }} /><span className={s.h13}>{name}</span></span>
                <span className={cx("nf-badge", weak ? "is-warning" : "")} style={{ height: 22, fontSize: 10, fontWeight: 600 }}>{weak ? "This is what pays" : total > scaleMax ? "Off the scale" : "Stronger leg"}</span>
              </div>
              <span style={{ fontSize: 24, fontWeight: 600, lineHeight: 1.2 }} className="nf-tabular">{num(total)} CV</span>
              <div className={s.stackRow}>
                <div style={{ flex: "0 0 44%" }}><StackColumn segments={segs} scaleMax={scaleMax} color={color} tint={tint} /></div>
                <ul className={s.stackList}>{[...rolling].reverse().map((r, i) => <li key={r.label} title={`${r.label} · ${r.dates}`}><i style={{ background: (rolling.length - 1 - i) % 2 ? color : tint }} /><span>{r.label}</span><b className="nf-tabular">{num(segs[rolling.length - 1 - i])}</b></li>)}</ul>
              </div>
            </div>
          ))}
        </div>
        <div className={cx("nf-alert", s.note)}><Scales size={17} style={{ color: "var(--nf-icon-contrast)", flexShrink: 0 }} /><span className="nf-sm nf-subtle">
          {ratio > 2 ? `Your ${totL > totR ? "left" : "right"} leg is ${ratio.toFixed(1)}× the other, so the taller column is capped at twice the smaller leg to keep both readable. ` : "Both legs are within twice each other, so the columns are to scale. "}
          These are the weekly commissionable volumes that arrived on each leg. Your rolling weaker-leg QV of {num(weaker)} is the number your rank and cycles are built on.
        </span></div>
      </div>
    </section>
  );
}
