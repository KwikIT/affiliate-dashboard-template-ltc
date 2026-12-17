import { Target } from "@phosphor-icons/react/dist/ssr";
import { cx, money, num } from "@/lib/format";
import type { Live, TeamCommissions } from "./shared";
import s from "./dashboard.module.css";

// Binary cycles: each cycle takes `strongPer` from the strong leg and `weakPer` from the weak leg.
function cycleMath(left: number, right: number, strongPer: number, weakPer: number) {
  const strong = Math.max(left, right), weak = Math.min(left, right);
  const cycles = Math.min(Math.floor(strong / strongPer), Math.floor(weak / weakPer));
  const strongUsed = cycles * strongPer, weakUsed = cycles * weakPer;
  const strongLeft = strong - strongUsed, weakLeft = weak - weakUsed;
  const needStrong = Math.max(0, strongPer - strongLeft), needWeak = Math.max(0, weakPer - weakLeft);
  return { cycles, strongUsed, weakUsed, strongLeft, weakLeft, needStrong, needWeak, weakSide: left <= right ? "left" : "right", blocker: needStrong > needWeak ? "strong" : "weak" };
}

export function TeamCommissionsCard({ data, error }: Live<TeamCommissions>) {
  return (
    <section className={cx("nf-hero", s.hero)}>
      <span className={s.heroLabel}>This week&apos;s Team Commissions</span>
      {data ? <Body {...data} /> : <span className={s.heroSmall}>{error}</span>}
    </section>
  );
}

function Body({ amount, cycles, cycleValue, paidAsRankName, legVolumes, cycle }: TeamCommissions) {
  const cyc = cycleMath(legVolumes.left, legVolumes.right, cycle.strong, cycle.weak);
  const maxLeg = Math.max(legVolumes.left, legVolumes.right, 1);
  const otherSide = cyc.weakSide === "left" ? "right" : "left";

  return (
    <>
      <div className={s.heroHead}>
        <span className="nf-row is-wrap" style={{ gap: 10, alignItems: "baseline" }}>
          <span className={s.heroValue}>{money(amount)}</span>
          <span className={s.heroLabel}>{cycles} cycles × {money(cycleValue)} at {paidAsRankName}</span>
        </span>
        <div className={s.heroCallout}>
          <Target size={24} />
          <span className="nf-col" style={{ gap: 2 }}>
            <b>{cyc.blocker === "strong" ? `${num(cyc.needStrong)} BCV on your ${otherSide} leg = 1 more cycle` : `${num(cyc.needWeak)} BCV on your ${cyc.weakSide} leg = 1 more cycle`}</b>
            <span>That is one more {money(cycleValue)}. Everything left over carries into next week.</span>
          </span>
        </div>
      </div>
      <div className={s.heroRule} />
      <div className="nf-col" style={{ gap: 14 }}>
        <div className="nf-row is-between is-wrap" style={{ alignItems: "baseline" }}>
          <span style={{ fontWeight: 500 }}>Where your volume sits right now</span>
          <span className={s.heroSmall}>Each cycle takes {cycle.strong} from the strong leg and {cycle.weak} from the weak leg</span>
        </div>
        {([["Left leg", legVolumes.left, "left"], ["Right leg", legVolumes.right, "right"]] as const).map(([label, total, side]) => {
          const isWeak = side === cyc.weakSide;
          const used = isWeak ? cyc.weakUsed : cyc.strongUsed, rem = isWeak ? cyc.weakLeft : cyc.strongLeft;
          return (
            <div key={side} className="nf-col" style={{ gap: 6 }}>
              <div className="nf-row is-between" style={{ alignItems: "baseline" }}>
                <span className="nf-row" style={{ gap: 8 }}><b>{label}</b><span className={cx(s.heroTag, isWeak && s.heroTagWeak)}>{isWeak ? "weak leg — this is what pays" : "strong leg"}</span></span>
                <b className="nf-tabular" style={{ fontSize: 16 }}>{num(total)} BCV</b>
              </div>
              <div className={s.heroBar}><span style={{ width: `${(used / maxLeg) * 100}%` }} /><span style={{ left: `${(used / maxLeg) * 100}%`, width: `${(rem / maxLeg) * 100}%` }} /></div>
              <div className="nf-row is-wrap" style={{ gap: 16 }}>
                <span className={s.heroLegend}><i style={{ background: "#fff" }} />{num(used)} used by {cyc.cycles} cycles</span>
                <span className={s.heroLegend}><i style={{ background: "rgba(255,255,255,0.45)" }} />{num(rem)} carries over</span>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
