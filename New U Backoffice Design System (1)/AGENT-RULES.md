# New U Life — Build Rules

> **New here? Read `AI-START-HERE.md` first.** It carries the brand briefing, the routing table
> (which file answers which question) and the spec-page section index. This file is the rules
> themselves.

**Jump to:** [§0 Seven rules](#0-the-seven-rules-that-matter-most) · [§1 Brand & logo](#1-brand--logo) ·
[§2 Voice](#2-voice) · [§3 Color](#3-color) · [§4 Typography](#4-typography) ·
[§5 Spacing & radius](#5-spacing-sizing-radius) · [§6 Strokes & elevation](#6-strokes--elevation) ·
[§7 Component specs](#7-component-specs-exact) · [§8 Iconography](#8-iconography) ·
[§9 Layout](#9-layout) · [§10 Copy tone](#10-copy-tone-in-the-back-office) · [§11 Prohibited](#11-prohibited)

Read this file before writing a single line of UI. Every value here is extracted from
`FIG3.fig` (page *Working Area / Customer*, 156 frames). Values marked **(derived)** did
not exist in the file and were extrapolated from its primitives — they are still binding.

Machine-readable source of truth: `tokens/tokens.json` · `styles.css`
Visual spec: `Design System.dc.html` · Reference screen: `Design System - Example Screen.dc.html`
Logo: `assets/newulife-logo.svg` · `assets/newulife-logomark-plain.svg`

---

## 0. The seven rules that matter most

1. **Manrope only.** Weights 400 / 500 / 600. Sizes 12 / 14 / 16 / 18 / 20 / 24 / 32. Nothing else.
2. **Container strokes are inset box-shadows, not borders**: `box-shadow: inset 0 0 0 1px #E3E8EF`.
   Real `border` is used *only* on table cells and app chrome (sidebar, header).
3. **The card recipe never changes**: radius 12 or 16, padding 20, white surface,
   `inset 0 0 0 1px #E3E8EF, 0 1px 3px rgba(12,17,28,.04), 0 1px 2px rgba(12,17,28,.05)`.
4. **Brand blue `#0F60F4` is for action and navigation state only.** Never for money, never
   as a decorative fill, never as a section background. The one large brand-coloured surface
   in the product is the balance hero, and that uses **secondary `#1174C6`**, not brand.
5. **Radii are role-locked**: 4 = chrome/nav/search, 8 = every interactive control, 12 = panel,
   16 = hero/feature card, 999 = pill/badge/avatar.
6. **Spacing comes from the scale**: 2, 4, 8, 12, 16, 20, 24, 28, 32, 40, 48, 60, 72.
   Section gap 32 · card grid gap 20 · card padding 20 · content padding 32/40.
7. **Don't round the odd numbers.** Input padding is `9px 12px`. Tab height is 50. `space-xl`
   is 28, not 32. Badge height is 24 with `2px 8px` padding. These are the design.

---

## 1. Brand & logo

**New U Life** — The Hormone Health Company. Tagline: **Life. Balanced.**
Mission: empower individuals to achieve hormone balance and lasting health.
Values: One Family · Loyalty in Action · Lead by Example · Own It · Think Global. Act Local. · Do it Right.

### Logo
Files in this project:
- `assets/newulife-logo.svg` — full lockup (562.5 × 132.3, ratio 4.25:1)
- `assets/newulife-logomark-plain.svg` — the U alone (223.5 × 253.3)
- `assets/newulife-logomark.svg` — the U with ®

The lockup is **new + a bold central U + LIFE**, locked. The U stands for the distributor and
the customer. Rules, verbatim from the brand guide:

- It appears in exactly three colours: **brand blue, black, or white.** Never any shade of grey.
- Clearspace: the height of the **"E" in LIFE** on all sides (half the U's height). For the mark
  alone, the width of the U's **stem**.
- Placement: a layout **corner**, inside the established margins. Centred only as a deliberate
  cover statement.
- Never retype it, never mix the wordmark with a separate U, never skew, rotate, outline, add
  shadows or effects, place it in a bounding shape, or rescale its elements relative to each other.
- In the app: 24px tall in the sidebar brand row; the mark alone in the collapsed sidebar, never
  below 16px tall.

### Legacy guide values — superseded, kept for continuity
The 2025 brand guide's print system does **not** govern product UI. The token system in this
document does. Recorded here only so print, packaging and marketing stay consistent:
- Print palette: `#003460` primary · `#0f100f` text · `#d9edfa` light blue · `#afa8ad` warm grey · `#fcfbe6` cream · `#656667` grey
- Print typography: Avenir Next (display) + Inter (body); Alexy Hand for executive letters only;
  Source Han Sans TW/CN/JP for CJK
- Graphic element: one rounded corner per element, subtle radius; opposing corners when floating

---

## 2. Voice

**Confident, supportive, grounded in science — with warmth. A knowledgeable guide, not a vendor.
Professional yet human.** Pillars: Empowerment · Transparency · Relatability · Approachable.

### Two registers
- **Professional** — product detail, formulation, science, compliance, money. Expert but
  plain-spoken. Use for commission maths, payout terms, product facts.
- **Casual** — community, recognition, testimonials, wellness tips. Friendly and conversational.
  Use for rank milestones, team updates, empty-state encouragement.

### Do
- Keep copy clear and supportive, especially anything scientific or financial
- Speak directly and warmly, as if guiding a friend through their journey
- Balance confidence with approachability; show genuine care
- Celebrate milestones with encouraging language
- Use headers like *How it works* and *What you can expect*
- Be the guide, not just the platform

### Don't
- Overuse technical or scientific jargon
- Use a formal or clinical tone
- Lead with science and omit the real-life impact
- Be dismissive or overly serious in customer-facing copy
- Dwell on negatives instead of the positive change
- Add exclamation marks or hype to system messages

### Approved phrases
Life. Balanced. · Wellness journey · Hormone health journey · Whole-body health ·
Wellness made simple · Empowered health · Innovative wellness · Wellness that fits your life

### Banned words — compliance, not style
**Miracle · Cure · Anti-aging solution · Medical-grade · Treatment · Prescription ·
Guaranteed results · Diseases.** Never in UI copy, notifications, email or empty states,
including anything an agent generates.

### Rewrite pattern
> Instead of "Utilizes transdermal delivery for optimal absorption."
> Write "Our advanced gel absorbs smoothly into the skin, so you can feel the benefits quickly and effectively."

> Instead of "Our products are formulated with a proprietary blend for efficacy."
> Write "Crafted with advanced ingredients and backed by science — support you can trust, for results you can feel."

### Microcopy examples
- Empty state — "Your first commission will show up here. Share your link to get your journey started."
- Rank milestone — "You reached Gold this period. Here's what changes in your payout rate."
- Failed payment — "Your bank declined this charge. No funds were taken — update your card and we'll retry."
- Team at risk — "Two members have no autoship for February. A quick check-in usually helps."

Second person, present tense, one idea per sentence. State what happened, then what to do.
Never invent rank names, payout percentages, volume thresholds or product claims — those come
from the business, never from the writer.

## 3. Color

### Ramps (11 families × 10 steps)
`brand` `secondary` `tertiary` `neutral` `green` `red` `orange` `yellow` `purple` `pink`
plus `white` / `black` / `transparent (rgba(0,0,0,.2))`.

Never write a raw hex in product code. Use a semantic token.

### Semantic assignment — light

| Role | Token | Value |
|---|---|---|
| Page canvas | `bg-canvas` | `#FFFFFF` |
| Recessed surface (sidebar, search, icon button) | `bg-subtle` | `#F8FAFC` |
| Muted surface (active nav, avatar frame) | `bg-muted` | `#F1F4F8` |
| Primary action | `bg-primary-default` | `#0F60F4` |
| Primary hover / pressed | `bg-primary-hovered` / `-pressed` | `#6FA0F8` / `#0B50DB` |
| Default border | `border-primary-2` | `#E3E8EF` |
| Strong border | `border-primary` | `#CDD5E0` |
| Selected border | `border-subtle` | `#97A3B6` |
| Text primary | `text-primary` | `#111729` |
| Text secondary | `text-subtle` | `#364153` |
| Text muted / placeholder | `text-contrast` | `#677489` |
| Text disabled | `text-disabled` | `#CDD5E0` |

### Status colours (background / border / text)
- Success `#DCFFF1` / `#BAF3DB` / `#2ABB7F`
- Warning `#FFEDD5` / `#FED7AA` / `#F97316`
- Error `#FFECEB` / `#FFD5D2` / `#F15B50`
- Info `#EFF6FF` / `#A0C7E8` / `#1174C6`
- Neutral `#F1F4F8` / `#E3E8EF` / `#677489`

### Dark theme (derived)
canvas `#111729` · subtle `#20293A` · muted `#364153` · border `#364153` ·
text `#F8FAFC` / `#CDD5E0` / `#97A3B6`. Brand fills stay `#0F60F4`; brand **text** on dark
lifts to `#6FA0F8`. Status surfaces become 14% alpha tints of the 500 step.
Never invert a card by only swapping background — swap border and shadow too.

### Money colour rule
Credit `#2ABB7F` · debit `#111729` with a leading `−` · refund/failure `#F15B50` ·
pending `#677489`. Money is **never** brand blue.

---

## 4. Typography

Family: `'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`

| Style | px | weight | line-height | Use |
|---|---|---|---|---|
| display-lg | 32 | 600 | 1.2 | Hero currency figure only |
| display-md | 24 | 600 | 1.2 | Page title / greeting |
| heading-lg | 20 | 600 | 1.4 | Card headline, modal title, large metric |
| heading-md | 18 | 500 | 1.4 | Section label above a card group |
| heading-sm | 16 | 600 | 1.4 | Card title |
| body-lg | 16 | 500 | 1.4 | Tab label, list row title |
| body-md-semibold | 14 | 600 | 1.4 | Nav item, search placeholder, row emphasis — **most-used style in the file** |
| body-md | 14 | 500 | 1.4 | Medium button label, input value, dropdown item |
| body-md-regular | 14 | 400 | 1.4 | Page subtitle, helper prose |
| body-sm-semibold | 12 | 600 | 1.4 | Table cell value |
| body-sm | 12 | 500 | 1.4 | Table header, badge, small button label |
| body-sm-regular | 12 | 400 | 1.4 | Caption, timestamp, helper text |

- `letter-spacing: normal` everywhere. No tracking tweaks.
- All currency and all table numerics: `font-variant-numeric: tabular-nums`.
- Numbers align right in tables; labels align left; never centre a numeric column.
- Weight 800 is reserved for the logo wordmark. Never in UI.

---

## 5. Spacing, sizing, radius

**Space scale (px):** 0 · 2 · 4 · 8 · 12 · 16 · 20 · 24 · 28 · 32 · 40 · 48 · 60 · 72
**Size scale (icon & control boxes):** 2 · 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48
**Radius:** none 0 · sm 2 · md 4 · lg 8 · xl 12 · 2xl 16 · 3xl 24 · 4xl 32 · 5xl 48 · full 999

Radius by role — do not deviate:

| Role | Radius |
|---|---|
| Header search, icon button, active nav pill, avatar frame inner | 4 |
| Buttons, inputs, dropdown options, selectable rows | 8 |
| Panels, tables, list containers | 12 |
| Hero cards, feature cards, product cards | 16 |
| Badges, status pills, toggles, avatars | 999 |

Density is **comfortable**: 40px medium controls, 56px table rows, 20px card padding.

---

## 6. Strokes & elevation

```css
--ring-default:  inset 0 0 0 1px #E3E8EF;   /* every card, input, panel */
--ring-hover:    inset 0 0 0 1px #CDD5E0;
--ring-selected: inset 0 0 0 1px #97A3B6;   /* chosen address, chosen card */
--ring-brand:    inset 0 0 0 1px #0F60F4;   /* focused / active */
--ring-on-color: inset 0 0 0 1px rgba(255,255,255,0.2); /* on the blue hero */
--divider:       1px solid #E3E8EF;
--divider-dashed:1px dashed #E3E8EF;        /* sidebar + card internal split */
--tab-active:    2px solid #0F60F4;         /* bottom edge only */
```

Elevation ladder — only four levels exist:

| Level | Value | Where |
|---|---|---|
| e0 | `none` | inside a card |
| e1 | `inset 0 0 0 1px #E3E8EF, 0 1px 3px rgba(12,17,28,.04), 0 1px 2px rgba(12,17,28,.05)` | cards, panels, secondary buttons |
| e2 | `0 4px 16px rgba(0,0,0,.04)` | sticky header on scroll, hero highlight |
| e3 *(derived)* | `0 12px 32px -4px rgba(12,17,28,.12), 0 4px 8px -2px rgba(12,17,28,.06)` | dropdown, popover, drawer, modal |

Primary buttons additionally carry the file's inner sheen:
`inset 0 1.6px 3.2px rgba(255,255,255,.3), inset 0 -6.4px 12.8px rgba(255,255,255,.5)`
plus `inset 0 0 0 1px #0B50DB`. Do not put a drop shadow on a primary button.

---

## 7. Component specs (exact)

### Button
| | Small | Medium |
|---|---|---|
| Height | 32 | 40 |
| Padding | `12px 8px` | `12px 10px` |
| Gap (icon↔label) | 4 | 4 |
| Icon | 16 | 20 |
| Label | 12 / 500 | 14 / 500 |
| Radius | 8 | 8 |

Hierarchies × styles (axes in the file: Size 2 · Hierarcy 4 · Style 3 · Left Icon · Right Icon · Text):
- **Primary** — `#0F60F4` fill, white label, `inset 0 0 0 1px #0B50DB` + sheen.
- **Line** — white fill, `#111729` label, `inset 0 0 0 1px #E3E8EF` + e1 shadow.
- **Text** — no fill, no ring, `#0F60F4` label, padding stays.
- **Destructive** — `#F15B50` fill, white label, `inset 0 0 0 1px #C9372C`.
- States: hover → `bg-*-hovered`; pressed → `bg-*-pressed`; disabled → `bg-*-disabled` +
  `text-disabled`, `cursor: not-allowed`, no shadow; focus → add `--focus-ring`.
- Icon-only: square 32×32 or 40×40, same radius 8.

### Input
Label 14/400 `#111729` → 4px gap → field → 4px gap → helper 12/400 `#677489`.
Field: height 40 (medium) / 32 (small), radius 8, white fill, `inset 0 0 0 1px #E3E8EF`,
padding `9px 12px`, value 14/500 `#111729`, placeholder `#97A3B6`.
States: hover ring `#CDD5E0` · focus ring `#0F60F4` + focus ring glow · error ring `#F15B50`
with helper text `#F15B50` · disabled fill `#F8FAFC`, text `#CDD5E0`.

### Checkbox / Radio / Toggle
Checkbox & radio: 16 (small) / 20 (medium), radius 4 (checkbox) / 999 (radio),
unchecked `inset 0 0 0 1px #CDD5E0` on white, checked `#0F60F4` fill with white glyph.
Toggle: **36×20**, track radius 40, padding 2, knob 16 radius 12 with `0 1px 4px rgba(0,0,0,.1)`.
Off track `#CDD5E0`, on track `#0F60F4`. Small toggle 28×16, knob 12.

### Badge / status pill
Height 24 (small) / 28 (medium), radius 999, padding `2px 8px`, gap 4,
label 12/500, optional 6px dot. Surface/text pairs from the status table above.
Styles in the file: `Icon` (leading dot), `Text`, `Left Icon`, `Right Icon`.

### Table
- Header cell: height 40, `#F8FAFC` fill, `1px solid #E3E8EF` border, padding `0 16px`,
  label 12/500 `#677489`.
- Body cell: height 56, white fill, `1px solid #E3E8EF`, padding `0 16px`, gap 12,
  value 12/600 `#364153`.
- Cell variants in the file: Lead Text · Lead Icon · Badge · Avatar · Checkbox · Action ·
  Support Text (adds a second 12/400 `#677489` line).
- Row hover `#F8FAFC`; selected row `#EFF6FF`.
- The table sits inside a radius-12 panel with `inset 0 0 0 1px #E3E8EF` and 2px vertical padding.

### Tabs
Row height 50. Active tab: label 16/500 `#0F60F4`, `2px solid #0F60F4` bottom edge.
Inactive: 16/500 `#677489`, no edge. Padding `14px 16px`, gap 16 between tabs.

### Sidebar (primary nav)
Width 256 (collapsed 72). Fill `#F8FAFC`, `1px solid #E3E8EF`.
Brand row height 60, padding `0 20px`, logo 24 tall, collapse icon 16.
Then a `1px dashed #E3E8EF` divider inside `4px 20px`.
Menu block padding `16px 20px 20px`, gap 32 between groups, gap 4 between items.
Item: height 36, radius 4, padding 8, gap 8, icon 18, label 14/600.
- Default: transparent fill, label `#364153`, icon `#364153`
- Hover: fill `#F1F4F8`
- **Active: fill `#F1F4F8`, label + icon `#0F60F4`**

### Header (top bar)
Height 64, `1px solid #E3E8EF` all round, padding `12px 40px`, space-between.
Search: 448×36, radius 4, `#F8FAFC` fill, `inset 0 0 0 1px #E3E8EF`, padding `8px 12px`,
gap 12, icon 20, placeholder 14/600 `#677489`.
Right cluster gap 8: notification button 36×36 radius 4 `#F8FAFC` icon 20;
avatar 36×36 radius 6 `#F1F4F8` padding 2 wrapping a 32×32 radius-4 white tile with
initials 14/600 `#0F60F4`.

### Cards
- **Panel** (chart, table, list): radius 12, white, e1, padding 20, internal gap 20.
- **Feature / hero**: radius 16, padding 20, internal gap 20.
- **Balance hero**: radius 16, fill `#1174C6`, `inset 0 0 0 1px rgba(255,255,255,.2)`,
  one soft white radial/diagonal sheen at 18% max, inner stat tiles at `rgba(255,255,255,.12)`
  radius 8 padding 12.
- **Metric card**: radius 12, e1, padding 20; label 14/500 `#364153`, delta 12/500,
  value 32/600 `#111729`, 40×40 radius 8 `#EFF6FF` icon tile top-right.
- Selected card swaps its ring to `#97A3B6`. Never add a coloured left border.

### Dropdown / menu
Container radius 8, white, e3, padding 4. Option height 32, radius 8, padding `6px 10px`,
gap 10, icon 18, label 14/500 `#111729`. Hover `#F1F4F8`, selected `#EFF6FF` with
`#0F60F4` label. Section headers 12/500 `#677489`, padding `6px 10px`.

### Alert / banner
Radius 8, padding `12px 16px`, gap 12, leading 20px icon, title 14/600, body 14/400.
Surface + border + icon from the status table. Full-width inside the content column.

### Toast *(derived)*
Fixed bottom-right, 24px inset. Width 360, radius 12, white, e3, padding 16, gap 12.
Enter: `translateY(8px)`+fade over 200ms `ease-enter`. Auto-dismiss 5s.

### Modal / drawer *(derived from the file's overlay frames)*
Scrim `rgba(0,0,0,.2)` (the file's `transparent` token). Modal: radius 16, white, e3,
width 480/560/720, padding 24, title 20/600, 16px gap to body, footer buttons right-aligned
gap 12. Drawer: right-anchored, width 480, radius 16 on the left corners only, full height.

### Tooltip
Radius 8, `#111729` fill, white 12/500 label, padding `6px 10px`, max-width 240, 6px arrow.

### Avatar
Radius 999 (or 4 inside the header tile). Sizes 24 / 32 / 40. Initials 12/600 or 14/600
`#0F60F4` on `#EFF6FF`. Stacked lists overlap −8 with a 2px white ring.

### Empty state *(derived)*
Centered, 48px vertical padding. 48×48 radius 999 `#F1F4F8` icon tile (icon 24 `#677489`),
16px gap, title 16/600 `#111729`, 8px gap, body 14/400 `#677489` max-width 360,
20px gap, one medium primary button.

### Loading *(derived)*
Skeletons only — no spinners in content areas. Skeleton block `#F1F4F8`, radius 4,
shimmer sweep `#F8FAFC` 1.2s linear infinite. Text skeleton heights: 12 / 14 / 20 matching
the real line. Buttons show a 16px spinner in `currentColor` and keep their width.

### Charts
Line `#0F60F4` at 2px with a top-down area fill `rgba(15,96,244,.16) → transparent`.
Gridlines `1px solid #E3E8EF`, axis labels 12/400 `#677489`. Range selector = a row of
small pills: inactive white with `inset 0 0 0 1px #E3E8EF`, active `#0F60F4` white label.
Categorical series order: `#0F60F4` `#1174C6` `#4ECDFF` `#2ABB7F` `#F97316` `#A855F7` `#EC4899` `#CF9F02`.

---

## 8. Iconography

Phosphor Icons, **Regular** weight. Sizes: 16 (small control) · 18 (nav, dropdown) ·
20 (medium control, chrome) · 24 (featured). Icons inherit `currentColor`.
Featured icon tile: 40×40 radius 8, status-50 fill, status-500 icon.
Never mix icon libraries; never use an emoji as an icon in a data surface.

---

## 9. Layout

```
1440 ─┬─ 256 sidebar ──┬─ main (fluid, max content 1184)
      │                ├─ header 64
      │                └─ content: padding 32 40, section gap 32
```
- Card grids: 2-up `1fr 1fr` gap 20 · 3-up gap 20 · 4-up stat strip gap 12.
- Main content + right rail: `1fr 384px`, gap 20.
- Breakpoints *(derived)*: ≥1440 full · 1200–1439 rail drops below · 960–1199 sidebar
  collapses to 72 · <960 sidebar becomes a drawer, content padding 20/16.

---

## 10. Copy tone in the back office

Direct, second person, plain. "Your commission is on the way." Never hype, never
exclamation marks in system copy, never "Congrats!". Currency always with symbol and two
decimals. Dates as `Feb 3, 2026`. Rank and volume names use the business's exact wording —
never invent tier names.

---

## 11. Prohibited

- Gradients other than the two named ones (hero sheen, chart area fill).
- Coloured left-border accent strips on cards.
- Border-radius values not on the scale.
- Any typeface other than Manrope.
- Brand blue used as a page or section background.
- Emoji in tables, metrics, or status.
- Spinners where a skeleton belongs.
- Drop shadows on buttons, inputs, badges or table rows.
- Animating layout properties.
