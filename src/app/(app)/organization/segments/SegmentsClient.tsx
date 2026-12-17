"use client";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import Link from "next/link";
import type { IconProps } from "@phosphor-icons/react";
import {
  ArrowLineLeft, ArrowLineRight, ArrowRight, BookmarkSimple, CalendarX, CaretDown, CaretUp, ChatCircleText, Check, CheckCircle, Clock,
  Confetti, CrownSimple, DeviceMobile, Envelope, Export, HandPointing, Intersect, Lightbulb, Lightning, MagnifyingGlass, Medal, Megaphone,
  Moon, NumberOne, PaperPlaneTilt, PencilSimpleLine, Phone, Plus, Repeat, ShareNetwork, ShieldCheck, ShieldStar, ShoppingBag, ShoppingBagOpen,
  ShuffleAngular, Sparkle, Stack, TrendUp, User, UserMinus, UserPlus, UsersThree, Warning, WarningCircle, X, XCircle,
} from "@phosphor-icons/react";
import { Avatar, Badge, Empty, PageHead, RankBadge } from "@/components/ui";
import { cx, fmtDate, money, num } from "@/lib/format";
import { ACTIVE_PVQ, RANKS } from "@/lib/data/compplan";
import s from "./segments.module.css";

/* ───────────────────────── types shared with page.tsx ───────────────────────── */
export type AutoshipState = "Active" | "Paused" | "Payment failed" | "Cancelled" | null;
export interface Person {
  id: string; name: string; type: "distributor" | "customer"; rank: number | null;
  pvq: number; pvc: number; active: boolean; autoship: AutoshipState;
  joinDate: string; lastOrderDate: string | null; orderCount: number; lifetimeSpend: number;
  leg: "left" | "right" | null; level: number; personallySponsored: boolean; referredByMe: boolean;
  referrals: number; wklq: number; nextRankPct: number; market: string;
}
export type SegmentKind = "people" | "customers" | "distributors" | "personal";
export type Channel = "Email" | "SMS" | "In-app";
export interface SegmentDTO {
  id: string; name: string; kind: SegmentKind; description: string; rules: { label: string; field: string }[];
  memberIds: string[]; volumeAtStake: number; lifetimeValue: number; attention: string | null; channel: Channel; lastMessaged: string | null;
  custom?: boolean;
}
interface Props { today: string; me: { first: string; name: string; rankName: string }; people: Person[]; segments: SegmentDTO[]; lastRun: string }

type Icon = ComponentType<IconProps>;
type Tone = "warning" | "danger" | "success" | "brand" | "neutral";
type Pooled = Person & { dOrder: number; dJoin: number };

const dayMs = 86400000;
const parse = (iso: string) => new Date(iso.length === 10 ? iso + "T12:00:00Z" : iso).getTime();
const daysSince = (today: string, iso: string | null) => (iso ? Math.round((parse(today) - parse(iso)) / dayMs) : Infinity);
const COACH_IDX = RANKS.findIndex((r) => r.name === "Coach");
const KIND_LABEL: Record<SegmentKind, string> = { people: "People", customers: "Customers", distributors: "Distributors", personal: "Personal lists" };
const RAIL_ORDER: SegmentKind[] = ["people", "customers", "distributors", "personal"];

/* ───────────────────────── rule catalogue — predicates over the real pool ───────────────────────── */
interface Rule { id: string; label: string; group: string; icon: Icon; fn: (p: Pooled) => boolean }
const DIST_RULES: Rule[] = [
  { id: "inactive", label: `Below ${ACTIVE_PVQ} PV this week`, group: "Activity", icon: WarningCircle, fn: (p) => p.pvc < ACTIVE_PVQ },
  { id: "noOrder30", label: "No order in 30 days", group: "Activity", icon: CalendarX, fn: (p) => p.dOrder > 30 },
  { id: "noOrder90", label: "No order in 90 days", group: "Activity", icon: Moon, fn: (p) => p.dOrder > 90 },
  { id: "noSub", label: "No active subscription", group: "Activity", icon: ShuffleAngular, fn: (p) => p.autoship !== "Active" },
  { id: "hasSub", label: "On subscription", group: "Activity", icon: Repeat, fn: (p) => p.autoship === "Active" },
  { id: "orderedWk", label: "Ordered this week", group: "Activity", icon: ShoppingBagOpen, fn: (p) => p.dOrder <= 7 },
  { id: "leftLeg", label: "In my left leg", group: "Position", icon: ArrowLineLeft, fn: (p) => p.leg === "left" },
  { id: "rightLeg", label: "In my right leg", group: "Position", icon: ArrowLineRight, fn: (p) => p.leg === "right" },
  { id: "frontLine", label: "Personally enrolled", group: "Position", icon: UserPlus, fn: (p) => p.personallySponsored },
  { id: "level1", label: "Level 1", group: "Position", icon: NumberOne, fn: (p) => p.level === 1 },
  { id: "deep", label: "Level 3 or deeper", group: "Position", icon: Stack, fn: (p) => p.level >= 3 },
  { id: "associate", label: `Rank is ${RANKS[0].name}`, group: "Rank", icon: User, fn: (p) => p.rank === 0 },
  { id: "promoterPlus", label: `${RANKS[1].name} or above`, group: "Rank", icon: Medal, fn: (p) => (p.rank ?? 0) >= 1 },
  { id: "coachPlus", label: "Coach or above", group: "Rank", icon: CrownSimple, fn: (p) => (p.rank ?? 0) >= COACH_IDX },
  { id: "nearRank", label: "Within 20% of next rank", group: "Rank", icon: TrendUp, fn: (p) => p.nextRankPct >= 0.8 && p.nextRankPct < 1 },
  { id: "new30", label: "Joined in last 30 days", group: "Tenure", icon: Sparkle, fn: (p) => p.dJoin <= 30 },
  { id: "new90", label: "Joined in last 90 days", group: "Tenure", icon: Confetti, fn: (p) => p.dJoin <= 90 },
  { id: "veteran", label: "With us over a year", group: "Tenure", icon: ShieldStar, fn: (p) => p.dJoin > 365 },
  { id: "recruiting", label: "Sponsored 2 or more", group: "Tenure", icon: UsersThree, fn: (p) => p.referrals >= 2 },
];
const CUST_RULES: Rule[] = [
  { id: "cSub", label: "On a subscription", group: "Subscription", icon: Repeat, fn: (p) => p.autoship === "Active" },
  { id: "cNoSub", label: "One-time buyer", group: "Subscription", icon: ShoppingBag, fn: (p) => p.autoship !== "Active" },
  { id: "cLapsedSub", label: "Subscription cancelled", group: "Subscription", icon: XCircle, fn: (p) => p.autoship === "Cancelled" },
  { id: "cOrdered7", label: "Ordered this week", group: "Activity", icon: ShoppingBagOpen, fn: (p) => p.dOrder <= 7 },
  { id: "cLapsed30", label: "No order in 30 days", group: "Activity", icon: CalendarX, fn: (p) => p.dOrder > 30 },
  { id: "cLapsed90", label: "No order in 90 days", group: "Activity", icon: Moon, fn: (p) => p.dOrder > 90 },
  { id: "cFirst30", label: "First order in last 30 days", group: "Activity", icon: Sparkle, fn: (p) => p.dJoin <= 30 },
  { id: "cRepeat", label: "Three or more orders", group: "Value", icon: Repeat, fn: (p) => p.orderCount >= 3 },
  { id: "cHigh", label: "Lifetime over $500", group: "Value", icon: CrownSimple, fn: (p) => p.lifetimeSpend > 500 },
  { id: "cSingle", label: "Only ever ordered once", group: "Value", icon: NumberOne, fn: (p) => p.orderCount === 1 },
  { id: "cMine", label: "Referred by me", group: "Referrals", icon: UserPlus, fn: (p) => p.referredByMe },
  { id: "cAdvocate", label: "Has referred someone", group: "Referrals", icon: ShareNetwork, fn: (p) => p.referrals > 0 },
  { id: "cSuperRef", label: "Referred 3 or more", group: "Referrals", icon: Megaphone, fn: (p) => p.referrals >= 3 },
  { id: "cNoRef", label: "Never referred anyone", group: "Referrals", icon: UserMinus, fn: (p) => p.referrals === 0 },
];
const GROUPS: Record<"distributors" | "customers", string[]> = { distributors: ["Activity", "Position", "Rank", "Tenure"], customers: ["Subscription", "Activity", "Value", "Referrals"] };
const RULE_BY_LABEL: Record<string, Icon> = Object.fromEntries([...DIST_RULES, ...CUST_RULES].map((r) => [r.label.toLowerCase(), r.icon]));
const iconForRule = (label: string): Icon => {
  const l = label.toLowerCase();
  if (RULE_BY_LABEL[l]) return RULE_BY_LABEL[l];
  if (l.startsWith("rank is")) return User;
  if (l.includes("hand-picked")) return HandPointing;
  if (l === "distributors") return UsersThree;
  if (l === "customers") return ShoppingBagOpen;
  if (l.includes("subscription")) return Repeat;
  return Sparkle;
};

/* icon + tone per segment, keyed off the app data (name / kind), never hard-coded counts */
function visual(seg: SegmentDTO): { Icon: Icon; tone: Tone } {
  const n = seg.name.toLowerCase();
  if (seg.custom) return { Icon: BookmarkSimple, tone: "brand" };
  if (seg.kind === "personal") return { Icon: BookmarkSimple, tone: "warning" };
  if (n.startsWith("at risk")) return { Icon: Warning, tone: "warning" };
  if (n.startsWith("close to")) return { Icon: Medal, tone: "brand" };
  if (n.startsWith("coach")) return { Icon: CrownSimple, tone: "brand" };
  if (n.startsWith("dormant")) return { Icon: Moon, tone: "danger" };
  if (n.startsWith("first order")) return { Icon: Sparkle, tone: "success" };
  if (n.startsWith("high lifetime")) return { Icon: TrendUp, tone: "brand" };
  if (n.startsWith("loyal but")) return { Icon: UserMinus, tone: "warning" };
  if (n.startsWith("advocates")) return { Icon: ShareNetwork, tone: "success" };
  if (n.startsWith("on a subscription")) return { Icon: Repeat, tone: "brand" };
  if (n.startsWith("all customers")) return { Icon: ShoppingBagOpen, tone: "neutral" };
  if (seg.kind === "customers") return { Icon: ShoppingBagOpen, tone: "brand" };
  return { Icon: UsersThree, tone: "neutral" };
}

/* "What to do about it" — designer's advice where the segment exists in the mockup, a kind-level fallback otherwise */
const ADVICE: [RegExp, string][] = [
  [/^at risk/, "A short personal message beats a broadcast here. Ask what changed, and offer to set up an autoship that clears the 140 threshold on its own."],
  [/^close to their next rank/, "Tell each person the exact number they are short. Vague encouragement does nothing."],
  [/^close to/, "Show them the weak-leg number they are short and where the next enrollment should be placed."],
  [/^coach/, "These are your matching-bonus earners. Protect the relationship. A monthly check-in is enough."],
  [/^dormant/, "Do not bulk message this group. Pick the ten you actually know and call them."],
  [/^first order/, "Tell them how to use the product, not what else to buy. Whether they reorder is decided in the next three weeks."],
  [/^high lifetime/, "Personal attention, never a broadcast."],
  [/^loyal but/, "Give them a referral link and one sentence they can forward. Most people simply do not know how."],
  [/^advocates/, "These are your warmest distributor conversations. Someone already recommending the product will often do it properly."],
  [/^on a subscription/, "Their volume arrives on its own. A thank-you once a quarter keeps it that way."],
  [/^entire organization/, "Broadcasts to everyone get ignored. Segment first, then write."],
  [/^all customers/, "Segment before you write. Broadcasts to everyone get ignored."],
  [/^follow up/, "This is a to-do list, not a segment. Empty it weekly."],
];
const adviceFor = (seg: SegmentDTO) => ADVICE.find(([re]) => re.test(seg.name.toLowerCase()))?.[1]
  ?? (seg.kind === "personal" ? "Hand-built lists work best when they stay short. Clear it as you go." : "Pick one thing to say to this group, say it once, and check who ordered a week later.");

const CHANNELS: { id: Channel; label: string; meta: string; Icon: Icon }[] = [
  { id: "In-app", label: "In-app", meta: "free", Icon: DeviceMobile },
  { id: "Email", label: "Email", meta: "free", Icon: Envelope },
  { id: "SMS", label: "SMS", meta: "$0.01 each", Icon: ChatCircleText },
];
const MERGE = ["First name", "Rank", "Their leg", `PV short of ${ACTIVE_PVQ}`, "My name"];
const TEMPLATES: { id: string; label: string; text: string }[] = [
  { id: "reorder", label: "Reorder nudge", text: "Hi {First name} — I noticed you have not ordered in a while. Is there anything I can help sort out? Happy to look at your autoship together." },
  { id: "checkin", label: "Check-in", text: "Hi {First name}, checking in. How is the week going? If anything is getting in the way, reply here and we will work it out together." },
  { id: "thanks", label: "Thank you", text: "Hi {First name}, thank you for your order this week. It counts toward the team's volume and I appreciate you." },
  { id: "gap", label: "Close the gap", text: `Hi {First name} — you are {PV short of ${ACTIVE_PVQ}} PV short this week. One order gets you over the line. Want to talk it through?` },
  { id: "blank", label: "Blank", text: "" },
];

type SortKey = "name" | "lastOrder" | "pvq" | "lifetime";
interface Composer { open: boolean; scope: "segment" | "selected"; channel: Channel; template: string; draft: string; sent: { count: number; channel: Channel } | null }
interface Builder { open: boolean; scope: "distributors" | "customers"; name: string; ruleIds: string[] }

export function SegmentsClient({ today, me, people, segments: initialSegments, lastRun }: Props) {
  /* pool with derived day counts — every rule reads this */
  const pool = useMemo<Pooled[]>(() => people.map((p) => ({ ...p, dOrder: daysSince(today, p.lastOrderDate), dJoin: daysSince(today, p.joinDate) })), [people, today]);
  const byId = useMemo(() => Object.fromEntries(pool.map((p) => [p.id, p])), [pool]);
  const distributors = useMemo(() => pool.filter((p) => p.type === "distributor"), [pool]);
  const customers = useMemo(() => pool.filter((p) => p.type === "customer"), [pool]);

  const [segments, setSegments] = useState<SegmentDTO[]>(initialSegments);
  const membersOf = (seg: SegmentDTO): Pooled[] => seg.memberIds.map((id) => byId[id]).filter(Boolean);
  const countOf = (seg: SegmentDTO) => seg.memberIds.reduce((a, id) => a + (byId[id] ? 1 : 0), 0);

  const firstWithPeople = initialSegments.find((x) => x.attention && countOf(x)) ?? initialSegments[0];
  const [activeId, setActiveId] = useState(firstWithPeople?.id ?? "");
  const [kindFilter, setKindFilter] = useState<SegmentKind | "all">("all");
  const [segQuery, setSegQuery] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);
  const [tab, setTab] = useState<"members" | "insights" | "automation">("members");
  const [memberQuery, setMemberQuery] = useState("");
  const [legFilter, setLegFilter] = useState<"all" | "left" | "right">("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "distributor" | "customer">("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "pvq", dir: -1 });
  const [selected, setSelected] = useState<Record<string, true>>({});
  const [limit, setLimit] = useState(10);
  const [auto, setAuto] = useState<Record<string, boolean>>({});
  const [builder, setBuilder] = useState<Builder>({ open: false, scope: "distributors", name: "", ruleIds: ["rightLeg", "noOrder30"] });
  const [composer, setComposer] = useState<Composer>({ open: false, scope: "segment", channel: "Email", template: "reorder", draft: TEMPLATES[0].text, sent: null });
  const [toast, setToast] = useState<{ title: string; body: string } | null>(null);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 4500); return () => clearTimeout(t); }, [toast]);
  const notify = (title: string, body: string) => setToast({ title, body });

  const active = segments.find((x) => x.id === activeId) ?? segments[0];
  const activeMembers = useMemo(() => (active ? membersOf(active) : []), [active, byId]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeReps = activeMembers.filter((p) => p.type === "distributor");
  const activeCusts = activeMembers.filter((p) => p.type === "customer");
  const autoOn = active ? (auto[active.id] ?? !!active.attention) : false;

  const select = (id: string) => { setActiveId(id); setTab("members"); setSelected({}); setMemberQuery(""); setLegFilter("all"); setTypeFilter("all"); setLimit(10); };

  /* rail */
  const q = segQuery.trim().toLowerCase();
  const railGroups = RAIL_ORDER.filter((k) => kindFilter === "all" || kindFilter === k).map((kind) => ({
    kind, title: KIND_LABEL[kind],
    items: segments.filter((x) => x.kind === kind && countOf(x) > 0 && (!q || x.name.toLowerCase().includes(q))),
  })).filter((g) => g.items.length > 0);
  const emptySegments = segments.filter((x) => countOf(x) === 0);
  const liveCount = segments.filter((x) => countOf(x) > 0).length;

  /* attention strip: rule-based segments the data flagged, biggest stake first */
  const attention = segments.filter((x) => x.attention && countOf(x) > 0).sort((a, b) => b.volumeAtStake + b.lifetimeValue - (a.volumeAtStake + a.lifetimeValue)).slice(0, 3);

  /* member table */
  const mq = memberQuery.trim().toLowerCase();
  const filtered = activeMembers.filter((p) => {
    if (legFilter !== "all" && p.leg !== legFilter) return false;
    if (typeFilter !== "all" && p.type !== typeFilter) return false;
    return !mq || p.name.toLowerCase().includes(mq) || p.id.toLowerCase().includes(mq);
  }).sort((a, b) => {
    const d = sort.dir;
    if (sort.key === "name") return d * a.name.localeCompare(b.name);
    if (sort.key === "lastOrder") return d * ((a.dOrder === Infinity ? 1e6 : a.dOrder) - (b.dOrder === Infinity ? 1e6 : b.dOrder)) * -1;
    if (sort.key === "lifetime") return d * (a.lifetimeSpend - b.lifetimeSpend);
    return d * (a.pvq - b.pvq);
  });
  const shown = filtered.slice(0, limit);
  const selCount = Object.keys(selected).length;
  const allShownSelected = shown.length > 0 && shown.every((p) => selected[p.id]);
  const toggleSort = (key: SortKey) => setSort((cur) => (cur.key === key ? { key, dir: cur.dir === 1 ? -1 : 1 } : { key, dir: key === "name" ? 1 : -1 }));
  const SortIcon = ({ k }: { k: SortKey }) => (sort.key === k ? (sort.dir === 1 ? <CaretUp size={12} /> : <CaretDown size={12} />) : null);

  /* overlaps with other segments — intersections of real member sets */
  const overlaps = useMemo(() => {
    if (!active) return [];
    const mine = new Set(active.memberIds.filter((id) => byId[id]));
    return segments.filter((x) => x.id !== active.id && x.kind !== "personal")
      .map((x) => ({ seg: x, n: x.memberIds.reduce((a, id) => a + (mine.has(id) ? 1 : 0), 0) }))
      .filter((o) => o.n > 0 && o.n < mine.size).sort((a, b) => b.n - a.n).slice(0, 3);
  }, [active, segments, byId]);

  /* insights */
  const total = activeMembers.length || 1;
  const composition = (activeReps.length >= activeCusts.length ? [
    ["In my left leg", activeMembers.filter((p) => p.leg === "left").length],
    ["In my right leg", activeMembers.filter((p) => p.leg === "right").length],
    ["On a subscription", activeMembers.filter((p) => p.autoship === "Active").length],
    ["Personally enrolled", activeMembers.filter((p) => p.type === "distributor" && p.personallySponsored).length],
    [`${RANKS[1].name} or above`, activeMembers.filter((p) => (p.rank ?? 0) >= 1).length],
  ] : [
    ["On a subscription", activeMembers.filter((p) => p.autoship === "Active").length],
    ["Three or more orders", activeMembers.filter((p) => p.orderCount >= 3).length],
    ["Lifetime over $500", activeMembers.filter((p) => p.lifetimeSpend > 500).length],
    ["Has referred someone", activeMembers.filter((p) => p.referrals > 0).length],
    ["Ordered in the last 30 days", activeMembers.filter((p) => p.dOrder <= 30).length],
  ]) as [string, number][];

  /* builder */
  const rules = builder.scope === "customers" ? CUST_RULES : DIST_RULES;
  const ruleById = Object.fromEntries(rules.map((r) => [r.id, r]));
  const bRules = builder.ruleIds.map((id) => ruleById[id]).filter(Boolean);
  const bPool = builder.scope === "customers" ? customers : distributors;
  const matchAll = (rs: Rule[]) => bPool.filter((p) => rs.every((r) => r.fn(p)));
  const bMatches = matchAll(bRules);
  const bCount = bMatches.length;
  const bPct = bPool.length ? bCount / bPool.length : 0;
  const openBuilder = (scope?: Builder["scope"]) => setBuilder((b) => ({ ...b, open: true, scope: scope ?? (active?.kind === "customers" ? "customers" : "distributors") }));
  const saveSegment = () => {
    if (!active && bCount === 0) return;
    const name = builder.name.trim() || bRules.map((r) => r.label).join(" · ") || (builder.scope === "customers" ? "All my customers" : "Entire downline");
    const id = `custom-${segments.length}`;
    const seg: SegmentDTO = {
      id, name, kind: builder.scope, custom: true,
      description: bRules.length ? `${builder.scope === "customers" ? "Customers" : "Distributors"} where ${bRules.map((r) => r.label.toLowerCase()).join(" and ")}.` : (builder.scope === "customers" ? "Every customer you sponsor." : "Everyone in your downline."),
      rules: bRules.map((r) => ({ label: r.label, field: r.id })),
      memberIds: bMatches.map((p) => p.id),
      volumeAtStake: Math.round(bMatches.reduce((a, p) => a + p.pvq, 0)),
      lifetimeValue: Math.round(bMatches.reduce((a, p) => a + p.lifetimeSpend, 0) * 100) / 100,
      attention: null, channel: "Email", lastMessaged: null,
    };
    setSegments((list) => [...list, seg]);
    setBuilder((b) => ({ ...b, open: false, name: "", ruleIds: [] }));
    select(id);
    notify("Segment saved", `${name} — ${num(bCount)} ${bCount === 1 ? "person" : "people"}, recalculating nightly.`);
  };
  const saveSelectionAsSegment = () => {
    if (!active || selCount === 0) return;
    const ids = Object.keys(selected);
    const members = ids.map((id) => byId[id]).filter(Boolean);
    const id = `custom-${segments.length}`;
    const name = `${active.name} — picked ${num(ids.length)}`;
    setSegments((list) => [...list, {
      id, name, kind: "personal", custom: true, description: "Hand-picked list — no rules", rules: [{ label: "Hand-picked list — no rules", field: "manual" }],
      memberIds: ids, volumeAtStake: Math.round(members.reduce((a, p) => a + p.pvq, 0)), lifetimeValue: Math.round(members.reduce((a, p) => a + p.lifetimeSpend, 0) * 100) / 100,
      attention: null, channel: active.channel, lastMessaged: null,
    }]);
    select(id);
    notify("List saved", `${name} is in your personal lists.`);
  };

  /* composer */
  const targets = composer.scope === "selected" ? Object.keys(selected).map((id) => byId[id]).filter(Boolean) : activeMembers;
  const previewPerson = targets[0] ?? activeMembers[0] ?? pool[0];
  const merge = (text: string, p: Pooled | undefined) => !p ? text : text
    .split("{First name}").join(p.name.split(" ")[0])
    .split("{Rank}").join(p.rank === null ? "Customer" : RANKS[p.rank].name)
    .split("{Their leg}").join(p.leg ? `${p.leg} leg` : "your side")
    .split(`{PV short of ${ACTIVE_PVQ}}`).join(String(Math.max(0, ACTIVE_PVQ - p.pvc)))
    .split("{My name}").join(me.first);
  const openComposer = (scope: Composer["scope"]) => setComposer((c) => ({ ...c, open: true, scope, sent: null, channel: active?.channel ?? c.channel }));
  const send = () => {
    if (!active || targets.length === 0) return;
    const count = targets.length, channel = composer.channel;
    setSegments((list) => list.map((x) => (x.id === active.id ? { ...x, lastMessaged: today, channel } : x)));
    setComposer((c) => ({ ...c, sent: { count, channel } }));
    setSelected({});
    notify("Message queued", `${num(count)} ${count === 1 ? "person" : "people"} will get it by ${channel === "In-app" ? "in-app message" : channel.toLowerCase()} within a few minutes.`);
  };
  const smsSegments = Math.max(1, Math.ceil(composer.draft.length / 160));

  if (!active) return <main className="nf-main"><PageHead title="Groups & Segments" /><Empty title="No segments yet" body="Build one to get started." /></main>;
  const { Icon: ActiveIcon, tone: activeTone } = visual(active);
  const isManual = active.rules.some((r) => r.field === "manual");
  const hasReps = activeReps.length > 0, hasCusts = activeCusts.length > 0;

  return (
    <main className="nf-main is-wide">
      <PageHead
        title="Groups & Segments"
        sub="Your downline and your customers sorted into living segments. Every group recalculates nightly — open one to see who is in it right now, and message them without leaving the page."
        actions={<>
          <button type="button" className="nf-btn is-line" onClick={() => notify("Export started", `${active.name} (${num(activeMembers.length)} rows) will download as a CSV in a moment. Prototype — nothing is sent.`)}><Export size={20} />Export</button>
          <button type="button" className="nf-btn is-primary" onClick={() => openBuilder()}><Plus size={20} />Build a segment</button>
        </>}
      />

      {/* scope chips */}
      <div className={s.scopes} role="tablist" aria-label="Segment scope">
        {([["all", "All segments", liveCount, UsersThree], ["people", "People", segments.filter((x) => x.kind === "people" && countOf(x)).length, UsersThree], ["customers", "Customers", segments.filter((x) => x.kind === "customers" && countOf(x)).length, ShoppingBagOpen], ["distributors", "Distributors", segments.filter((x) => x.kind === "distributors" && countOf(x)).length, Medal], ["personal", "Personal lists", segments.filter((x) => x.kind === "personal" && countOf(x)).length, BookmarkSimple]] as [SegmentKind | "all", string, number, Icon][]).map(([k, label, n, I]) => (
          <button key={k} type="button" role="tab" aria-selected={kindFilter === k} className={cx(s.scope, kindFilter === k && s.active)} onClick={() => setKindFilter(k)}><I size={18} /><span>{label}</span><span>{n} {n === 1 ? "segment" : "segments"}</span></button>
        ))}
      </div>

      {/* attention */}
      {attention.length > 0 && (
        <section className="nf-col" style={{ gap: 12 }}>
          <div className="nf-row is-wrap" style={{ gap: 8 }}>
            <Lightning size={18} weight="fill" style={{ color: "var(--nf-icon-warning)" }} />
            <span className="nf-card-title">Worth your attention this week</span>
            <span className="nf-row-meta">Ranked by what is at stake, not alphabetically</span>
          </div>
          <div className={s.attn}>
            {attention.map((seg) => {
              const { Icon, tone } = visual(seg); const n = countOf(seg);
              return (
                <button key={seg.id} type="button" className={cx(s.attnCard, seg.id === active.id && s.selected)} onClick={() => select(seg.id)}>
                  <div className="nf-row is-between" style={{ alignItems: "flex-start" }}>
                    <span className={cx(s.tile, s.sm, s[tone])}><Icon size={20} /></span>
                    <Badge>Automatic</Badge>
                  </div>
                  <div className="nf-col" style={{ gap: 4 }}>
                    <span className="nf-row-title" style={{ fontSize: 15 }}>{seg.name}</span>
                    <span className="nf-row" style={{ alignItems: "baseline", gap: 8 }}>
                      <span className={s.attnCount}>{num(n)}</span>
                      <span className="nf-sm nf-muted" style={{ fontWeight: 500 }}>{seg.kind === "customers" ? `${money(seg.lifetimeValue)} lifetime` : `${num(seg.volumeAtStake)} PV at stake`}</span>
                    </span>
                  </div>
                  <span className="nf-row-meta" style={{ lineHeight: 1.6 }}>{seg.description}</span>
                  <span className="nf-row" style={{ gap: 6, marginTop: "auto", color: "var(--nf-text-brand)", fontSize: 12, fontWeight: 500 }}><ArrowRight size={14} />{seg.attention}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className={s.work}>
        {/* rail — desktop */}
        <aside className={s.rail} aria-label="Segments">
          <label className={s.find}><MagnifyingGlass size={18} /><input value={segQuery} onChange={(e) => setSegQuery(e.target.value)} placeholder="Find a segment" aria-label="Find a segment" /></label>
          {railGroups.length === 0 && <div className="nf-row-meta" style={{ padding: 8 }}>No segment matches that name.</div>}
          {railGroups.map((g) => (
            <div key={g.kind} className={s.railGroup}>
              <span className={s.railTitle}>{g.title}</span>
              {g.items.map((seg) => {
                const { tone } = visual(seg); const n = countOf(seg); const isManualSeg = seg.rules.some((r) => r.field === "manual");
                return (
                  <button key={seg.id} type="button" className={cx(s.railRow, seg.id === active.id && s.active)} onClick={() => select(seg.id)} aria-current={seg.id === active.id ? "true" : undefined}>
                    <span className={cx(s.dot, s[tone])} />
                    <span className="nf-col" style={{ gap: 1, flex: "1 1 auto", minWidth: 0 }}>
                      <span className={s.railName}>{seg.name}</span>
                      <span className={s.railMeta}>{isManualSeg ? "hand-built list" : seg.rules.length === 0 ? "everyone" : `${seg.rules.length} ${seg.rules.length === 1 ? "condition" : "conditions"}`}</span>
                    </span>
                    <span className="nf-row" style={{ gap: 6 }}>
                      {(auto[seg.id] ?? !!seg.attention) && !isManualSeg && <Lightning size={12} style={{ color: "var(--nf-icon-warning)" }} aria-label="Automation on" />}
                      <span className={s.railCount}>{num(n)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          {emptySegments.length > 0 && (
            <>
              <button type="button" className={s.railRow} style={{ minHeight: 36 }} onClick={() => setShowEmpty((v) => !v)} aria-expanded={showEmpty}>
                {showEmpty ? <CaretUp size={14} style={{ color: "var(--nf-icon-contrast)" }} /> : <CaretDown size={14} style={{ color: "var(--nf-icon-contrast)" }} />}
                <span className="nf-sm nf-muted" style={{ fontWeight: 500 }}>{showEmpty ? "Hide" : "Show"} {emptySegments.length} {emptySegments.length === 1 ? "segment" : "segments"} with nobody in them</span>
              </button>
              {showEmpty && <div className="nf-col" style={{ gap: 2, paddingLeft: 8 }}>{emptySegments.map((seg) => <div key={seg.id} className={s.emptyRow}><span className={s.dot} style={{ width: 6, height: 6, background: "var(--nf-neutral-200)" }} /><span style={{ flex: "1 1 auto" }}>{seg.name}</span><span>0</span></div>)}</div>}
            </>
          )}
        </aside>

        {/* rail — phone: a grouped select */}
        <div className={s.railMobile}>
          <label className="nf-field"><span className="nf-label">Segment</span>
            <select className="nf-input" value={active.id} onChange={(e) => select(e.target.value)}>
              {RAIL_ORDER.map((kind) => { const items = segments.filter((x) => x.kind === kind); return items.length ? <optgroup key={kind} label={KIND_LABEL[kind]}>{items.map((seg) => <option key={seg.id} value={seg.id}>{seg.name} ({num(countOf(seg))})</option>)}</optgroup> : null; })}
            </select>
          </label>
        </div>

        <div className="nf-col" style={{ gap: 20, minWidth: 0 }}>
          {/* selected segment header */}
          <section className="nf-card">
            <div className="nf-row is-between is-wrap" style={{ alignItems: "flex-start", gap: 16 }}>
              <div className="nf-row" style={{ gap: 14, alignItems: "flex-start", minWidth: 0 }}>
                <span className={cx(s.tile, s[activeTone])}><ActiveIcon size={22} /></span>
                <div className="nf-col" style={{ gap: 6, minWidth: 0 }}>
                  <div className="nf-row is-wrap" style={{ gap: 10 }}>
                    <h2 className="nf-card-title" style={{ fontSize: 20 }}>{active.name}</h2>
                    <Badge tone={isManual ? "neutral" : "success"}>{isManual ? "Manual list" : "Automatic"}</Badge>
                    <Badge>{KIND_LABEL[active.kind]}</Badge>
                  </div>
                  <p className="nf-row-meta" style={{ margin: 0, fontSize: 13, lineHeight: 1.5, maxWidth: 560 }}>{active.description}</p>
                </div>
              </div>
              <div className="nf-row is-wrap" style={{ gap: 8 }}>
                {!isManual && <button type="button" className="nf-btn is-line is-sm" onClick={() => setTab("automation")}><Lightning size={16} />Automate</button>}
                <button type="button" className="nf-btn is-primary is-sm" onClick={() => openComposer("segment")} disabled={activeMembers.length === 0}><PaperPlaneTilt size={16} />Message {num(activeMembers.length)}</button>
              </div>
            </div>

            <div className={s.definition}>
              <span className={s.defLabel}>Definition</span>
              {active.rules.length === 0 && <span className={s.cond}><UsersThree size={13} />Everyone in my organization</span>}
              {active.rules.map((r, i) => { const I = iconForRule(r.label); return <span key={i} className={s.cond}><I size={13} />{r.label}</span>; })}
              {!isManual && <button type="button" className="nf-btn is-text is-sm" style={{ height: 26 }} onClick={() => openBuilder(active.kind === "customers" ? "customers" : "distributors")}><PencilSimpleLine size={13} />Edit</button>}
            </div>

            <div className={s.stats}>
              <div className={s.stat}><span className={s.statLabel}>Members</span><span className="nf-row" style={{ alignItems: "baseline", gap: 6 }}><span className={s.statValue}>{num(activeMembers.length)}</span><span className={s.statSub}>{hasReps && hasCusts ? `${num(activeReps.length)} reps · ${num(activeCusts.length)} customers` : hasCusts ? "customers" : "distributors"}</span></span></div>
              <div className={s.stat}><span className={s.statLabel}>Volume at stake</span><span className="nf-row" style={{ alignItems: "baseline", gap: 6 }}><span className={s.statValue}>{num(active.volumeAtStake)}</span><span className={s.statSub}>PV-Q, 5 weeks</span></span></div>
              <div className={s.stat}><span className={s.statLabel}>Lifetime value</span><span className="nf-row" style={{ alignItems: "baseline", gap: 6 }}><span className={s.statValue}>{money(active.lifetimeValue)}</span><span className={s.statSub}>all orders</span></span></div>
              <div className={s.stat}><span className={s.statLabel}>Last messaged</span><span className="nf-row" style={{ alignItems: "baseline", gap: 6 }}><span className={s.statValue}>{active.lastMessaged ? fmtDate(active.lastMessaged) : "Never"}</span><span className={s.statSub}>{active.lastMessaged ? `by ${active.channel === "In-app" ? "in-app" : active.channel}` : `prefers ${active.channel}`}</span></span></div>
            </div>

            {overlaps.length > 0 && (
              <div className="nf-alert is-info">
                <Intersect size={20} style={{ color: "var(--nf-icon-info)", flexShrink: 0 }} />
                <div className="nf-col" style={{ gap: 6, flex: "1 1 auto", minWidth: 0 }}>
                  <span className="nf-alert-title" style={{ fontSize: 13 }}>This segment overlaps others</span>
                  <div className="nf-row is-wrap" style={{ gap: 8 }}>
                    {overlaps.map((o) => <button key={o.seg.id} type="button" className={s.overlapChip} onClick={() => select(o.seg.id)}><strong>{num(o.n)}</strong> also in {o.seg.name}</button>)}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* tabs + body */}
          <section className="nf-card is-flush">
            <div className="nf-tabs" style={{ padding: "0 20px", overflowX: "auto" }}>
              <button type="button" className={cx("nf-tab", tab === "members" && "is-active")} onClick={() => setTab("members")}>Members <span className="nf-nav-count" style={{ marginLeft: 0 }}>{num(activeMembers.length)}</span></button>
              <button type="button" className={cx("nf-tab", tab === "insights" && "is-active")} onClick={() => setTab("insights")}>Insights</button>
              {!isManual && <button type="button" className={cx("nf-tab", tab === "automation" && "is-active")} onClick={() => setTab("automation")}>Automation</button>}
            </div>

            {tab === "members" && (
              <div className="nf-col" style={{ gap: 0 }}>
                <div className={s.toolbar}>
                  <div className="nf-row is-wrap" style={{ gap: 10 }}>
                    <label className={s.find} style={{ width: 260, maxWidth: "100%" }}><MagnifyingGlass size={18} /><input value={memberQuery} onChange={(e) => { setMemberQuery(e.target.value); setLimit(10); }} placeholder="Search members" aria-label="Search members" /></label>
                    {hasReps && (["all", "left", "right"] as const).map((l) => <button key={l} type="button" className={cx(s.chip, legFilter === l && s.active)} onClick={() => { setLegFilter(l); setLimit(10); }}>{l === "all" ? "Both legs" : l === "left" ? "Left" : "Right"}</button>)}
                    {hasReps && hasCusts && (["all", "distributor", "customer"] as const).map((t) => <button key={t} type="button" className={cx(s.chip, typeFilter === t && s.active)} onClick={() => { setTypeFilter(t); setLimit(10); }}>{t === "all" ? "Everyone" : t === "distributor" ? "Distributors" : "Customers"}</button>)}
                  </div>
                  <span className="nf-row-meta">Showing {num(shown.length)} of {num(filtered.length)}</span>
                </div>

                {selCount > 0 && (
                  <div className={s.selBar}>
                    <span style={{ fontWeight: 600, fontSize: 13, color: "var(--nf-text-info)" }}>{selCount} {selCount === 1 ? "person" : "people"} selected</span>
                    <div className="nf-row is-wrap" style={{ gap: 8 }}>
                      <button type="button" className={s.selBtn} onClick={() => openComposer("selected")}><PaperPlaneTilt size={16} />Message</button>
                      <button type="button" className={s.selBtn} onClick={saveSelectionAsSegment}><BookmarkSimple size={16} />Save as segment</button>
                      <button type="button" className="nf-btn is-text is-sm" onClick={() => setSelected({})}>Clear</button>
                    </div>
                  </div>
                )}

                {filtered.length === 0 ? (
                  <Empty icon={<UsersThree size={24} />} title="Nobody matches those filters" body="Clear the leg filter or the search to see the whole segment." action={<button type="button" className="nf-btn is-line" onClick={() => { setMemberQuery(""); setLegFilter("all"); setTypeFilter("all"); }}>Clear filters</button>} />
                ) : (
                  <div className="nf-table-wrap" style={{ borderRadius: 0, boxShadow: "none", padding: 0 }}>
                    <table className={cx("nf-table", s.tableInner)}>
                      <thead>
                        <tr>
                          <th style={{ width: 44 }}><button type="button" className={cx("nf-checkbox", allShownSelected && "is-on")} aria-label="Select all shown" onClick={() => { if (allShownSelected) setSelected({}); else { const next: Record<string, true> = {}; shown.forEach((p) => (next[p.id] = true)); setSelected(next); } }}>{allShownSelected && <Check size={11} weight="bold" />}</button></th>
                          <th><button type="button" className={s.sortBtn} onClick={() => toggleSort("name")}>Member <SortIcon k="name" /></button></th>
                          <th>{hasCusts && !hasReps ? "Orders" : hasReps && hasCusts ? "Rank / type" : "Rank"}</th>
                          <th>{hasReps ? "Leg" : "Subscription"}</th>
                          <th className="is-num"><button type="button" className={s.sortBtn} onClick={() => toggleSort("lastOrder")}>Last order <SortIcon k="lastOrder" /></button></th>
                          <th className="is-num"><button type="button" className={s.sortBtn} onClick={() => toggleSort("pvq")}>PV-Q <SortIcon k="pvq" /></button></th>
                          <th className="is-num"><button type="button" className={s.sortBtn} onClick={() => toggleSort("lifetime")}>Lifetime <SortIcon k="lifetime" /></button></th>
                          <th>Reach</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shown.map((p) => {
                          const isSel = !!selected[p.id];
                          const href = p.type === "distributor" ? `/organization/distributors?member=${p.id}` : `/organization/customers?customer=${p.id}`;
                          const lastOrder = p.dOrder === Infinity ? "Never" : p.dOrder <= 7 ? "This week" : `${p.dOrder} days`;
                          const lastTone = p.dOrder > 60 ? "var(--nf-text-danger)" : p.dOrder > 30 ? "var(--nf-text-warning)" : "var(--nf-text-contrast)";
                          return (
                            <tr key={p.id} className={cx(isSel && "is-selected")}>
                              <td><button type="button" className={cx("nf-checkbox", isSel && "is-on")} aria-label={`Select ${p.name}`} onClick={() => setSelected((cur) => { const next = { ...cur }; if (next[p.id]) delete next[p.id]; else next[p.id] = true; return next; })}>{isSel && <Check size={11} weight="bold" />}</button></td>
                              <td><div className="nf-row" style={{ gap: 12 }}><Avatar name={p.name} size={32} /><div className="nf-col" style={{ gap: 0, minWidth: 0 }}><Link href={href} className="nf-lead">{p.name}</Link><span className="nf-support">{p.id} · joined {p.dJoin > 365 ? `${Math.floor(p.dJoin / 365)}y ago` : `${p.dJoin}d ago`}</span></div></div></td>
                              <td>{p.type === "distributor" && p.rank !== null ? <RankBadge idx={p.rank} /> : <span className="nf-regular nf-muted">Customer · {p.orderCount} {p.orderCount === 1 ? "order" : "orders"}</span>}</td>
                              <td>{p.type === "distributor" ? <Badge tone={p.leg === "left" ? "brand" : "info"}>{p.leg === "left" ? "Left" : "Right"}</Badge> : <Badge tone={p.autoship === "Active" ? "success" : p.autoship === "Payment failed" ? "danger" : "neutral"} dot>{p.autoship ?? "One-time"}</Badge>}</td>
                              <td className="is-num"><span style={{ color: lastTone, fontWeight: p.dOrder > 60 ? 600 : 400 }}>{lastOrder}</span></td>
                              <td className="is-num"><span style={{ color: p.type === "distributor" && p.pvq < ACTIVE_PVQ ? "var(--nf-text-danger)" : "var(--nf-text-subtle)" }}>{num(p.pvq)}</span></td>
                              <td className="is-num"><span className={cx("nf-money", p.lifetimeSpend > 500 && "is-credit")}>{money(p.lifetimeSpend)}</span></td>
                              <td><div className="nf-row" style={{ gap: 4 }}>
                                <button type="button" className={s.reach} title="Chat" aria-label={`Chat with ${p.name}`} onClick={() => notify("Opening chat", `Starting a conversation with ${p.name}.`)}><ChatCircleText size={15} /></button>
                                <button type="button" className={s.reach} title="Email" aria-label={`Email ${p.name}`} onClick={() => notify("Opening email", `Composing an email to ${p.name}.`)}><Envelope size={15} /></button>
                                <button type="button" className={s.reach} title="Call" aria-label={`Call ${p.name}`} onClick={() => notify("Calling", `Dialing ${p.name}.`)}><Phone size={15} /></button>
                              </div></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="nf-pager" style={{ borderTop: filtered.length ? undefined : 0 }}>
                  <span>Recalculated nightly · last run {lastRun}</span>
                  <div className="nf-row" style={{ gap: 8 }}>
                    {shown.length < filtered.length && <button type="button" className="nf-btn is-text is-sm" onClick={() => setLimit((l) => l + 25)}>Show 25 more</button>}
                    {shown.length < filtered.length && <button type="button" className="nf-btn is-text is-sm" onClick={() => setLimit(filtered.length)}>Load the rest</button>}
                    {limit > 10 && filtered.length > 10 && <button type="button" className="nf-btn is-text is-sm" onClick={() => setLimit(10)}>Show fewer</button>}
                  </div>
                </div>
              </div>
            )}

            {tab === "insights" && (
              <div className="nf-col" style={{ gap: 20, padding: 20 }}>
                <div className="nf-grid-2">
                  <div className={s.insightCard}>
                    <span className="nf-row-title">Who is in here</span>
                    {composition.map(([label, n]) => (
                      <div key={label} className="nf-col" style={{ gap: 5 }}>
                        <div className="nf-row is-between" style={{ alignItems: "baseline" }}><span className="nf-sm" style={{ fontWeight: 500, color: "var(--nf-text-subtle)" }}>{label}</span><span className="nf-sm nf-semibold nf-tabular">{num(n)} · {Math.round((n / total) * 100)}%</span></div>
                        <span className={s.bar}><span style={{ width: `${Math.max(2, (n / total) * 100).toFixed(1)}%` }} /></span>
                      </div>
                    ))}
                  </div>
                  <div className={s.insightCard}>
                    <span className="nf-row-title">Where the value sits</span>
                    <dl className="nf-kv" style={{ margin: 0 }}>
                      <dt>Volume at stake</dt><dd>{num(active.volumeAtStake)} PV-Q</dd>
                      <dt>Average per person</dt><dd>{num(Math.round(active.volumeAtStake / total))} PV-Q</dd>
                      <dt>Lifetime value</dt><dd>{money(active.lifetimeValue)}</dd>
                      <dt>Average lifetime</dt><dd>{money(active.lifetimeValue / total)}</dd>
                      <dt>Ordered in the last 7 days</dt><dd>{num(activeMembers.filter((p) => p.dOrder <= 7).length)}</dd>
                      <dt>No order in 90 days</dt><dd>{num(activeMembers.filter((p) => p.dOrder > 90).length)}</dd>
                      <dt>Reachable by {active.channel}</dt><dd>{num(activeMembers.length)}</dd>
                    </dl>
                  </div>
                </div>
                <div className={s.advice}>
                  <Lightbulb size={20} style={{ color: "var(--nf-icon-warning)", flexShrink: 0 }} />
                  <div className="nf-col" style={{ gap: 6 }}>
                    <span className="nf-alert-title" style={{ fontSize: 13 }}>What to do about it</span>
                    <span style={{ fontSize: 13, lineHeight: 1.6, color: "var(--nf-text-subtle)" }}>{adviceFor(active)}</span>
                  </div>
                </div>
              </div>
            )}

            {tab === "automation" && !isManual && (
              <div className="nf-col" style={{ gap: 16, padding: 20 }}>
                <div className={s.insightCard} style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
                  <div className="nf-col" style={{ gap: 4, maxWidth: 520 }}>
                    <span className="nf-row-title">Message people the moment they enter this segment</span>
                    <span className="nf-row-meta" style={{ fontSize: 13, lineHeight: 1.6 }}>Runs once per person, never twice. You can still message the whole segment by hand at any time.</span>
                  </div>
                  <button type="button" role="switch" aria-checked={autoOn} className={cx("nf-toggle", autoOn && "is-on")} onClick={() => { const next = !autoOn; setAuto((a) => ({ ...a, [active.id]: next })); notify(next ? "Automation on" : "Automation off", next ? "New people entering this segment get your first message automatically." : "Nobody will be messaged automatically."); }}><span /></button>
                </div>
                {autoOn && (
                  <div className="nf-col" style={{ gap: 12 }}>
                    {[
                      { Icon: UserPlus, title: "Someone enters this segment", body: "Checked nightly at 3am MT, right after volumes settle.", bg: "var(--nf-bg-primary-default)" },
                      { Icon: Clock, title: "Wait one day", body: "Gives them a chance to act on their own first.", bg: "var(--nf-neutral-500)" },
                      { Icon: PaperPlaneTilt, title: `Send your ${active.channel === "In-app" ? "in-app" : active.channel} message`, body: "Uses the draft saved on this segment, with their first name merged in.", bg: "var(--nf-bg-success-default)" },
                    ].map((st) => (
                      <div key={st.title} className="nf-row" style={{ gap: 12, alignItems: "flex-start" }}>
                        <span className={s.stepTile} style={{ background: st.bg }}><st.Icon size={16} /></span>
                        <div className={s.insightCard} style={{ flex: "1 1 auto", padding: 14, gap: 4 }}><span className="nf-row-title" style={{ fontSize: 13 }}>{st.title}</span><span className="nf-row-meta" style={{ lineHeight: 1.6 }}>{st.body}</span></div>
                      </div>
                    ))}
                    <div className="nf-alert is-success"><CheckCircle size={18} style={{ color: "var(--nf-icon-success)", flexShrink: 0 }} /><span className="nf-alert-body" style={{ fontSize: 12 }}>{active.lastMessaged ? `Last message to this segment went out ${fmtDate(active.lastMessaged)} by ${active.channel === "In-app" ? "in-app message" : active.channel}.` : "Nothing has gone out to this segment yet. The first run happens after tonight's recalculation."}</span></div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* builder drawer */}
      {builder.open && (
        <>
          <div className="nf-scrim" onClick={() => setBuilder((b) => ({ ...b, open: false }))} />
          <aside className="nf-drawer" role="dialog" aria-modal="true" aria-label="Build a segment" style={{ width: 560 }}>
            <div className="nf-drawer-head" style={{ alignItems: "flex-start" }}>
              <div className="nf-col" style={{ gap: 4 }}><h2 className="nf-modal-title">Build a segment</h2><span className="nf-row-meta" style={{ fontSize: 13 }}>Stack conditions and watch the count settle as you go.</span></div>
              <button type="button" className="nf-btn is-icon is-line is-sm" aria-label="Close" onClick={() => setBuilder((b) => ({ ...b, open: false }))}><X size={18} /></button>
            </div>
            <div className={s.builderHero}>
              <div className="nf-col" style={{ gap: 2 }}>
                <span className="nf-row-meta">Matching right now</span>
                <span className="nf-row" style={{ alignItems: "baseline", gap: 8 }}><span className="nf-metric-value">{num(bCount)}</span><span className="nf-sm nf-muted" style={{ fontWeight: 500 }}>of {num(bPool.length)} {builder.scope === "customers" ? "customers" : "in your downline"}</span></span>
                <div className="nf-seg" style={{ marginTop: 8 }}>
                  <button type="button" className={cx(builder.scope === "distributors" && "is-active")} onClick={() => setBuilder((b) => ({ ...b, scope: "distributors", ruleIds: [] }))}>Distributors</button>
                  <button type="button" className={cx(builder.scope === "customers" && "is-active")} onClick={() => setBuilder((b) => ({ ...b, scope: "customers", ruleIds: [] }))}>Customers</button>
                </div>
              </div>
              <svg viewBox="0 0 120 120" width={120} height={120} style={{ display: "block", transform: "rotate(-90deg)", flexShrink: 0 }} aria-hidden="true">
                <circle cx={60} cy={60} r={46} fill="none" stroke="var(--nf-chart-gridline)" strokeWidth={12} />
                <circle cx={60} cy={60} r={46} fill="none" stroke="var(--nf-chart-line)" strokeWidth={12} strokeLinecap="round" strokeDasharray={2 * Math.PI * 46} strokeDashoffset={2 * Math.PI * 46 * (1 - Math.max(0.01, Math.min(1, bPct)))} />
              </svg>
            </div>
            <div className="nf-drawer-body" style={{ flex: "1 1 auto" }}>
              <label className="nf-field"><span className="nf-label">Segment name</span><input className="nf-input" value={builder.name} onChange={(e) => setBuilder((b) => ({ ...b, name: e.target.value }))} placeholder="e.g. Right leg, no order in 30 days" /></label>
              <div className="nf-col" style={{ gap: 10 }}>
                <span className="nf-row-title" style={{ fontSize: 13 }}>Conditions — all must be true</span>
                {bRules.length === 0 ? (
                  <div className="nf-alert" style={{ flexDirection: "column", alignItems: "center", gap: 6, textAlign: "center" }}><span className="nf-alert-title" style={{ fontSize: 13 }}>No conditions yet</span><span className="nf-row-meta">Add one below. With none, the segment is {builder.scope === "customers" ? "every customer you sponsor" : "your entire downline"}.</span></div>
                ) : bRules.map((r) => (
                  <div key={r.id} className={s.ruleRow}>
                    <span className={cx(s.tile, s.brand)} style={{ width: 28, height: 28, borderRadius: 8 }}><r.icon size={15} /></span>
                    <span className="nf-col" style={{ gap: 1, flex: "1 1 auto", minWidth: 0 }}><span className="nf-row-title" style={{ fontSize: 13 }}>{r.label}</span><span className={s.railMeta} style={{ color: "var(--nf-text-contrast)" }}>{num(matchAll([r]).length)} match this alone</span></span>
                    <button type="button" className="nf-btn is-icon is-text is-sm" aria-label={`Remove ${r.label}`} onClick={() => setBuilder((b) => ({ ...b, ruleIds: b.ruleIds.filter((id) => id !== r.id) }))}><X size={16} /></button>
                  </div>
                ))}
              </div>
              <div className="nf-col" style={{ gap: 14 }}>
                <span className="nf-row-title" style={{ fontSize: 13 }}>Add a condition</span>
                {GROUPS[builder.scope].map((g) => (
                  <div key={g} className="nf-col" style={{ gap: 8 }}>
                    <span className={s.railTitle} style={{ padding: 0 }}>{g}</span>
                    <div className="nf-row is-wrap" style={{ gap: 6 }}>
                      {rules.filter((r) => r.group === g).map((r) => { const on = builder.ruleIds.includes(r.id); const wouldBe = on ? bCount : matchAll([...bRules, r]).length; return (
                        <button key={r.id} type="button" className={cx(s.ruleChip, on && s.on)} aria-pressed={on} onClick={() => { if (!on) setBuilder((b) => ({ ...b, ruleIds: [...b.ruleIds, r.id] })); }}><r.icon size={14} /><span>{r.label}</span><span className={s.n}>{num(wouldBe)}</span></button>
                      ); })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className={s.drawerFoot}>
              <button type="button" className="nf-btn is-text is-sm" onClick={() => setBuilder((b) => ({ ...b, ruleIds: [], name: "" }))}>Start over</button>
              <div className="nf-row" style={{ gap: 12 }}>
                <button type="button" className="nf-btn is-line" onClick={() => setBuilder((b) => ({ ...b, open: false }))}>Cancel</button>
                <button type="button" className="nf-btn is-primary" onClick={saveSegment}><BookmarkSimple size={18} />Save segment</button>
              </div>
            </div>
          </aside>
        </>
      )}

      {/* composer drawer */}
      {composer.open && (
        <>
          <div className="nf-scrim" onClick={() => setComposer((c) => ({ ...c, open: false }))} />
          <aside className="nf-drawer" role="dialog" aria-modal="true" aria-label="Message" style={{ width: 600 }}>
            <div className="nf-drawer-head" style={{ alignItems: "flex-start" }}>
              <div className="nf-row" style={{ gap: 12, alignItems: "flex-start" }}>
                <span className={cx(s.tile, s.sm, s.brand)}><PaperPlaneTilt size={20} /></span>
                <div className="nf-col" style={{ gap: 4 }}>
                  <h2 className="nf-modal-title">Message {composer.scope === "selected" ? `${num(targets.length)} selected` : active.name}</h2>
                  <span className="nf-row-meta" style={{ fontSize: 13 }}>{composer.scope === "selected" ? "Just the people you ticked. They will not get the segment broadcast as well." : "Everyone currently in this segment. Anyone who leaves it before you send is dropped automatically."}</span>
                </div>
              </div>
              <button type="button" className="nf-btn is-icon is-line is-sm" aria-label="Close" onClick={() => setComposer((c) => ({ ...c, open: false }))}><X size={18} /></button>
            </div>

            {composer.sent ? (
              <div className="nf-drawer-body" style={{ flex: "1 1 auto" }}>
                <div className="nf-alert is-success" style={{ alignItems: "flex-start" }}>
                  <CheckCircle size={20} style={{ color: "var(--nf-icon-success)", flexShrink: 0 }} />
                  <div className="nf-col" style={{ gap: 4 }}>
                    <span className="nf-alert-title">Queued (prototype)</span>
                    <span className="nf-alert-body">{num(composer.sent.count)} {composer.sent.count === 1 ? "person" : "people"} will get your {composer.sent.channel === "In-app" ? "in-app message" : composer.sent.channel} within a few minutes. Nothing was actually sent — this is a prototype.</span>
                  </div>
                </div>
                <div className={s.bubble}>{merge(composer.draft, previewPerson)}</div>
                <div className="nf-row" style={{ justifyContent: "flex-end" }}><button type="button" className="nf-btn is-primary" onClick={() => setComposer((c) => ({ ...c, open: false }))}>Done</button></div>
              </div>
            ) : (
              <>
                <div className="nf-drawer-body" style={{ flex: "1 1 auto" }}>
                  <div className="nf-col" style={{ gap: 8 }}>
                    <span className="nf-label">Send by</span>
                    <div className="nf-row is-wrap" style={{ gap: 8 }}>
                      {CHANNELS.map((ch) => <button key={ch.id} type="button" className={cx(s.channel, composer.channel === ch.id && s.on)} aria-pressed={composer.channel === ch.id} onClick={() => setComposer((c) => ({ ...c, channel: ch.id }))}><ch.Icon size={18} /><span>{ch.label}</span><small>{ch.meta}</small></button>)}
                    </div>
                  </div>
                  <label className="nf-field"><span className="nf-label">Template</span>
                    <select className="nf-input" value={composer.template} onChange={(e) => { const t = TEMPLATES.find((x) => x.id === e.target.value); setComposer((c) => ({ ...c, template: e.target.value, draft: t ? t.text : c.draft })); }}>
                      {TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                  </label>
                  <div className="nf-field">
                    <span className="nf-label">Message</span>
                    <div className="nf-card" style={{ padding: 12, gap: 10 }}>
                      <textarea className={s.textarea} rows={6} value={composer.draft} onChange={(e) => setComposer((c) => ({ ...c, draft: e.target.value, template: "blank" }))} placeholder="Write something short and specific. One idea per message." />
                      <div className="nf-row is-wrap" style={{ gap: 6, paddingTop: 10, borderTop: "1px solid var(--nf-bg-muted)" }}>
                        <span className={s.railMeta}>Insert</span>
                        {MERGE.map((m) => <button key={m} type="button" className={s.mergeChip} onClick={() => setComposer((c) => ({ ...c, draft: `${c.draft}{${m}}` }))}>{m}</button>)}
                      </div>
                    </div>
                    <span className="nf-helper" style={{ color: composer.channel === "SMS" && composer.draft.length > 160 ? "var(--nf-text-warning)" : undefined }}>{composer.draft.length} characters{composer.channel === "SMS" ? ` · ${smsSegments} SMS ${smsSegments === 1 ? "segment" : "segments"}` : ""}</span>
                  </div>
                  <div className="nf-col" style={{ gap: 8 }}>
                    <span className="nf-label">Preview — as {previewPerson ? previewPerson.name.split(" ")[0] : "they"} will see it</span>
                    <div className="nf-alert" style={{ borderRadius: 12, padding: 16, gap: 10 }}>
                      {previewPerson && <Avatar name={previewPerson.name} size={32} />}
                      <div className="nf-col" style={{ gap: 4, flex: "1 1 auto", minWidth: 0 }}>
                        <span className="nf-sm nf-semibold" style={{ color: "var(--nf-text-subtle)" }}>From {me.name} · {me.rankName}</span>
                        <div className={s.bubble}>{merge(composer.draft, previewPerson) || "Your message will appear here."}</div>
                      </div>
                    </div>
                  </div>
                  <div className={s.advice} style={{ padding: "12px 16px", gap: 10 }}>
                    <ShieldCheck size={18} style={{ color: "var(--nf-icon-warning)", flexShrink: 0 }} />
                    <span className="nf-sm" style={{ lineHeight: 1.6, color: "var(--nf-text-subtle)" }}>No income claims, no product claims beyond approved language. Messages are logged and reviewable by compliance.</span>
                  </div>
                </div>
                <div className={s.drawerFoot}>
                  <span className="nf-row-meta">Sending by {composer.channel === "In-app" ? "in-app message" : composer.channel.toLowerCase()} to {num(targets.length)} {targets.length === 1 ? "person" : "people"}{composer.channel === "SMS" ? ` · about ${money(targets.length * 0.01 * smsSegments)}` : ""}</span>
                  <div className="nf-row" style={{ gap: 12 }}>
                    <button type="button" className="nf-btn is-line" onClick={() => setComposer((c) => ({ ...c, open: false }))}>Cancel</button>
                    <button type="button" className="nf-btn is-primary" disabled={targets.length === 0 || composer.draft.trim().length === 0} onClick={send}><PaperPlaneTilt size={18} />Send to {num(targets.length)}</button>
                  </div>
                </div>
              </>
            )}
          </aside>
        </>
      )}

      {toast && (
        <div className={s.toast} role="status">
          <CheckCircle size={20} style={{ color: "var(--nf-icon-success)", flexShrink: 0 }} />
          <span className="nf-col" style={{ gap: 2, flex: "1 1 auto", minWidth: 0 }}><span className="nf-row-title">{toast.title}</span><span className="nf-row-meta" style={{ lineHeight: 1.5 }}>{toast.body}</span></span>
          <button type="button" className="nf-btn is-icon is-text is-sm" aria-label="Dismiss" onClick={() => setToast(null)}><X size={16} /></button>
        </div>
      )}
    </main>
  );
}
