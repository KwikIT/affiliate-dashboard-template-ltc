# New U Life back office prototype — build guide for page authors

Next.js 15 (App Router) + React 19 + TypeScript. No Tailwind, no UI kit. **Read `New U Backoffice Design System (1)/AGENT-RULES.md` §0 first** (seven rules). This guide tells you how the app is wired so the pages you add match the rest.

## Layout of the repo
```
src/app/globals.css            ← design tokens (verbatim) + app classes `.nf-*` — DO NOT EDIT (ask if a class is missing: inline styles are fine)
src/app/(app)/layout.tsx       ← auth gate + <AppShell> (sidebar 256, header 64). Pages render INSIDE `.nf-main-col`.
src/app/(app)/<route>/page.tsx ← SERVER component: loads data with getData(), computes what the page needs, passes plain JSON props to a client component
src/app/(app)/<route>/<Name>Client.tsx ← "use client" component with the interactive UI
src/components/shell/nav.ts    ← the sidebar routes (already lists every page). Don't change hrefs.
src/components/ui/index.tsx    ← Avatar, Badge, RankBadge, StatusBadge, Money, PageHead, Card, Metric, Empty, Progress (server-safe)
src/lib/data/index.ts          ← getData(), getMe(), RANKS, PRODUCTS, comp-plan constants, all types
src/lib/data/queries.ts        ← downline(ds, {leg, tree, market}), orgSummary, atRisk, productMix, customersOf, ordersIn, daysAgo
src/lib/format.ts              ← money, num, pct, fmtDate (Feb 3, 2026), fmtRange, fmtMDY, fmtDateTime, relTime, initials, cx
```

## Page skeleton (copy this)
```tsx
// src/app/(app)/example/page.tsx
import type { Metadata } from "next";
import { getData, getMe, RANKS } from "@/lib/data";
import { ExampleClient } from "./ExampleClient";
export const metadata: Metadata = { title: "Example" };
export default function Page() {
  const ds = getData(); const me = getMe(ds);
  // compute compact props here — the dataset is ~4 MB; never pass `ds` itself to a client component
  return <ExampleClient me={{ name: me.name, rank: RANKS[me.paidAsRankIdx].name }} rows={ds.weekly.slice(0, 10)} />;
}
```
```tsx
// src/app/(app)/example/ExampleClient.tsx
"use client";
import { useState } from "react";
import { CaretDown } from "@phosphor-icons/react";           // icons in client components
import { PageHead, Card, Badge } from "@/components/ui";
export function ExampleClient(props: {...}) {
  return (
    <main className="nf-main">                                 {/* add `is-wide` for full-bleed pages like trees/tables */}
      <PageHead title="Example" sub="One line of helper prose." actions={<button className="nf-btn is-primary">Primary</button>} />
      <Card title="Card title">…</Card>
    </main>
  );
}
```
In **server** components import icons from `@phosphor-icons/react/dist/ssr`.

## Data you can rely on (see `src/lib/data/types.ts` for every field)
- `ds.reps` (486, includes `me`), `ds.customers` (~750), `ds.orders` (~5,500, newest first), `ds.autoships`, `ds.weekly` (30 Sat–Fri periods, index 0 = current open week), `ds.monthly`, `ds.details` (commission detail rows for me), `ds.volumes` (Volume Totals rows), `ds.alerts`, `ds.groups` (distributor/customer/personal groups with memberIds), `ds.segments`, `ds.recognition`, `ds.teamByRep`, `ds.rankHistoryByRep`, `ds.today` (ISO date).
- A rep's `path` is its binary placement path from me: `""` me, `"0"` left child, `"01"` left-then-right. `leftChildId`/`rightChildId` give the tree. `level` = sponsorship level from me; `sponsorId` / `personallySponsoredIds` give the sponsorship tree. `depth` = placement depth.
- Money and volume: `pvq` (rolling 5-week personal QV), `cvq`, `pvc` (this week's CV), `lvq`/`rvq`/`wklq`, `active` (≥140 PV-Q), `paidAsRankIdx` → `RANKS[idx].name` / `.abbr`. Never invent rank names, thresholds or percentages — import them from `@/lib/data` (RANKS, ACTIVE_PVQ, CYCLE_STRONG, CYCLE_WEAK, cycleValue(), RETAIL_TIERS, coachingPct(), matchingPcts(), LOYALTY_TIERS …).
- Products: `PRODUCTS`, `PRODUCT_BY_SKU[sku]` with `family`, `price`, `retail`, `autoship`, `qv`, `cv`, `tone`.
- Lookups: `Object.fromEntries(ds.reps.map(r => [r.id, r]))` or `repById(ds)` / `customerById(ds)` / `autoshipById(ds)` from `@/lib/data`.

## Rules that keep the pages consistent
1. Containers: `.nf-card` (radius 12, inset ring, padding 20). Tables: `.nf-table-wrap > table.nf-table` (header 40 / rows 56, numerics right-aligned with `.is-num`). Buttons `.nf-btn is-primary|is-line|is-text|is-destructive [is-sm]`. Inputs `.nf-input`. Badges `.nf-badge is-success|is-warning|is-danger|is-info|is-brand`. Tabs `.nf-tabs > .nf-tab.is-active`. Pills `.nf-pills > .nf-pill.is-active`. Segmented `.nf-seg`. Metric tiles `.nf-metric`. Hero `.nf-hero` + `.nf-hero-tile`. Drawer `.nf-drawer`, modal `.nf-scrim > .nf-modal`, menu `.nf-menu`.
2. Colours only through CSS variables (`var(--nf-text-contrast)` etc.). Status/money colours: credit green, debit neutral-900 with leading −, refund red, pending grey. Brand blue only for actions and “you are here”. Charts: inline SVG, line `var(--nf-chart-line)`, series `--nf-chart-series-1…8`, gridlines `var(--nf-chart-gridline)`.
3. Copy: second person, plain, no exclamation marks, no “Congrats!”, never the banned words (miracle, cure, anti-aging solution, medical-grade, treatment, prescription, guaranteed results, diseases). Currency `$1,234.56`, dates `Feb 3, 2026`.
4. Responsive: works at 1440, 1024 and 390px wide. Use `.nf-grid-2/3/4`, `.nf-split` (they collapse) or your own media queries in a CSS module. Mobile versions of the designer's screens (`* - Mobile.dc.html`) show the intended phone layout — fold them into the same page with media queries, don't make separate routes.
5. Interactivity is real: filters filter, tabs switch, drawers open, sort sorts, search searches, pagination pages — all client-side over the props you were given. Links to routes in `nav.ts` must work. Actions that would need a backend (place order, message, export) show an inline confirmation state or a toast-style note, never `alert()`.
6. Deterministic rendering: don't call `Math.random()` or `new Date()` in render paths (hydration mismatch). Use `ds.today` and the seeded data. For any “live” timestamp use props.
7. Only touch files under your own route folder(s). Run `npx tsc --noEmit` and fix every error under your paths before you finish (ignore errors in other authors' folders).
8. Keep the designer's section order, headings and feel. Where the mockup's data model and `types.ts` differ, the app's data wins; map it rather than hard-coding the mockup's numbers.
