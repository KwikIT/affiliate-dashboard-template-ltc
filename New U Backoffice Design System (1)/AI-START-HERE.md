# START HERE — New U Life design system

You are building UI for the **New U Life** distributor back office. This file is the index.
Read this page fully, then open only the files the routing table sends you to.

**Ground rule:** this system was extracted from the current Figma file (`FIG3.fig`, 156 frames,
58,761 nodes). Where the 2025 print brand guide disagrees with it, **this system wins for
product UI**. The guide still governs print, packaging and marketing, and its voice rules still
govern all copy.

---

## 60-second brand briefing

| | |
|---|---|
| **Company** | New U Life — "The Hormone Health Company" |
| **Tagline** | Life. Balanced. |
| **Product you're building** | Distributor (sales rep) back office — commissions, payouts, wallet, autoship, team |
| **Who uses it** | Independent distributors, daily, on desktop. Their income is on this screen. |
| **Mission** | Empower individuals to achieve hormone balance and lasting health |
| **Values** | One Family · Loyalty in Action · Lead by Example · Own It · Think Global. Act Local. · Do it Right |
| **Logo** | `assets/newulife-logo.svg` (lockup) · `assets/newulife-logomark-plain.svg` (the U) |
| **Typeface** | Manrope only — weights 400 / 500 / 600 |
| **Action colour** | `#0F60F4` brand blue — actions and nav state only, never money, never a page background |
| **Default stroke** | `1px #E3E8EF`, drawn as an **inset box-shadow**, not a border |
| **Density** | Comfortable — 40px controls, 56px table rows, 20px card padding |
| **Voice** | Confident, supportive, grounded in science, with warmth. A guide, not a vendor. |

**The design feeling:** quiet institutional software. Neutral surfaces, one blue for action, colour
reserved for status and direction of money. No decoration. A distributor should be able to read
their balance in one glance and never wonder what is clickable.

---

## Routing table — what to read for what

| If you are… | Read | Why |
|---|---|---|
| Writing any UI at all | `AGENT-RULES.md` §0 (the seven rules) | 90% of drift is prevented by seven lines |
| Picking a colour | `styles.css` → `--nf-*` semantic vars | Never hard-code a hex; both themes resolve automatically |
| Needing an exact number (height, padding, ring) | `tokens/netfi.component-specs.json`, or the **component-specs.json** download in the spec page toolbar | Machine-readable spec per component family |
| Building a specific component | `AGENT-RULES.md` §7 + the matching section of the spec page | Prose rules plus a rendered reference |
| Unsure what a component should look like | `Design System.dc.html` | Every family rendered with real states |
| Unsure how a whole screen composes | `Design System - Example Screen.dc.html` | A full screen built only from this system — match this fidelity |
| Writing any user-facing words | `AGENT-RULES.md` §2 (Voice) | Includes 8 **banned words** that are compliance risks |
| Using the logo | `AGENT-RULES.md` §1 | Three approved colours, clearspace, nine prohibitions |
| Doing print, packaging or marketing | `AGENT-RULES.md` §1 → "Legacy guide values" | The print palette and Avenir Next live there, and only there |
| Adding dark mode | `styles.css` → `[data-theme="dark"]` | Swap surface **and** border **and** shadow, never background alone |
| Told "make it on brand" and nothing else | This file, then `AGENT-RULES.md` top to bottom | ~15 min read, then you cannot get it wrong |

---

## File map

```
AI-START-HERE.md                      ← you are here. The index + briefing.
AGENT-RULES.md                        ← the full rules in prose. Paste into your context.
Design System.dc.html      ← visual spec. 21 sections, click any value to copy it.
Design System - Example Screen.dc.html      ← reference screen. The fidelity bar.
tokens/
  tokens.json                   ← machine-readable master: both themes, usage notes
  styles.css                     ← CSS custom properties. Import this.
  fig-tokens.css                      ← raw Figma Variables, original names, for tracing a value
styles.css                            ← root stylesheet; imports the theme + Manrope
assets/
  newulife-logo.svg                   ← full lockup, 562.5 × 132.3 (4.25:1)
  newulife-logomark-plain.svg         ← the U alone, 223.5 × 253.3
  newulife-logomark.svg               ← the U with ®
```

Downloadable from the spec page toolbar: `tokens.json`, `theme.css`,
**`component-specs.json`** (generated — every component family's exact geometry and states),
and `AGENT-RULES.md`.

---

## Spec page section index

Open `Design System.dc.html` and jump straight to an anchor:

| Anchor | Section | What's in it |
|---|---|---|
| `#overview` | How to use this | What each file is for |
| `#brand` | Brand & logo | Lockup, on-dark, mark, clearspace |
| `#voice` | Voice & personality | Registers, do/don't, approved + banned words, microcopy |
| `#color` | Color primitives | 10 ramps × 10 steps, with usage per family |
| `#semantic` | Semantic color | 86 tokens, all four interaction states, status triads |
| `#dark` | Dark theme | Derived surfaces, controls on dark |
| `#type` | Typography | Full scale with px / weight / line-height / use |
| `#space` | Spacing & sizing | Both scales + the fixed-height table |
| `#radius` | Radius | Radius-by-role — the fastest way to look off-brand |
| `#stroke` | Strokes & elevation | The inset-ring mechanic, four elevation levels |
| `#icons` | Iconography | Phosphor Regular, sizes, featured tiles |
| `#motion` | Motion | Durations, curves, what may animate |
| `#buttons` | Buttons | 4 styles × 2 sizes × 5 states |
| `#forms` | Inputs & forms | Field stack, states, search chrome, layout rules |
| `#selection` | Checkbox, radio, toggle | Exact toggle geometry |
| `#badges` | Badges & status | 6 hierarchies × 4 styles |
| `#cards` | Cards & panels | Five card types, balance hero recipe |
| `#tables` | Tables & data grids | Cell variants, row rules, pagination |
| `#nav` | Navigation | Sidebar, header, tabs, segmented, breadcrumb |
| `#overlays` | Menus, modals, drawers | Dropdown, modal, drawer |
| `#feedback` | Alerts, toasts, tooltips | Which to use when |
| `#charts` | Charts & data viz | Line, bars, progress, series order |
| `#avatars` | Avatars & lists | Sizes, stacking, list rows |
| `#states` | Empty & loading | Skeletons, not spinners |
| `#payment` | Payment components | Cards, method rows, money formatting |
| `#layout` | Layout & page shells | The shell, grid recipes, breakpoints |
| `#dos` | Do & don't | Six pairs covering the common drift |
| `#checklist` | Agent checklist | Run before shipping |

---

## The four things most likely to go wrong

1. **Using `border` instead of an inset ring.** Containers use
   `box-shadow: inset 0 0 0 1px #E3E8EF`. Only table cells and app chrome use real borders.
2. **Brand blue as decoration.** It means "action" or "you are here". Money is green for credit,
   neutral-900 with a leading minus for debit, red for refund or failure.
3. **Rounding the odd numbers.** Input padding is `9px 12px`. Tab height is 50. `space-xl` is 28.
   Badge height 24 with `2px 8px`. These are the design, not mistakes.
4. **Writing marketing copy.** This is a tool people check their income in. No exclamation marks
   in system messages, no hype, and never the eight banned words.
