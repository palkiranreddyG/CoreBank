# CoreBank Customer Portal — Visual Audit & Design Direction (v2)

## Part A: Visual Audit of Existing UI (`docs/design/before/`)

Audited live against `http://localhost:4200` (with seeded v2 demo backend) at `1440x900` and `390x844` across `/login`, `/register`, `/app/dashboard`, `/app/accounts`, `/app/accounts/:id`, `/app/payments`, `/app/history`, `/app/statements`, and `/app/profile`.

### Concrete Weaknesses & Why It Reads as AI-Generated

1. **Generic SaaS / Template Aesthetic ("Dark Rail + Indigo Pill + Floating White Cards"):**
   - The layout defaults to the ubiquitous `#171721` dark sidebar paired with `#5266eb` electric indigo active pills and shadow-floating `#ffffff` rounded cards over a cold `#fbfcfd` canvas.
   - Marketing copy on `/login` and `/register` uses generic AI filler ("Private banking, simplified", "cryptographic isolation, instant ledger availability") and displays a decorative badge ("256-bit AES • In-memory security") instead of grounded product utility.
2. **Flat Hierarchy & Repeated Identical Cards:**
   - The Dashboard (`dashboard-1440.png`) leads with three identical white `app-stat-card` rectangles in a 3-column grid. All three carry green helper lines underneath (`Across 2 non-closed accounts`, `Excludes closed accounts`, `2 of 2 active`) even when no trend exists, flattening importance and creating visual noise.
   - `Your Accounts` and `Recent Activity` sit as two symmetrical white boxes of equal visual weight; `Accounts` repeats the same card template side-by-side (`accounts-1440.png`).
3. **Typography & Numeric Legibility:**
   - `Inter Variable` is used uniformly for display balances, section headings, eyebrows, and body text, giving balances no focal contrast.
   - In `history-1440.png` and `dashboard-1440.png`, transaction direction checking broke (`direction === 'CR'` vs backend `'CREDIT'`/`'DEBIT'`), rendering **every** credit and deposit with a minus sign (`−₹50,000.00`, `−₹1,500.00`) and identical upward arrows.
4. **Layout & Alignment Defects:**
   - Double branding: `CoreBank` appears in both the sidebar header and the top app bar (`dashboard-1440.png`).
   - On `accounts-1440.png`, the header bottom divider stops at ~55% width because `app-page-header` sits inside a flex row next to `+ Open Account`.
   - On `profile-1440.png`, the `EMAIL` field is blank (component read an absent API field instead of session identity), the two cards float with awkward proportions (`Account Details` narrow vs `Personal Information` wide), and the address `<textarea>` shows a raw browser resize handle.
   - On `register-1440.png`, the `Date of Birth*` floating Material label is clipped at the bottom edge of the outline notch.
   - On `payments-390.png`, the `Source Account` select text overflows/clips horizontally, and the 3-tab switcher (`Deposit / Withdraw / Transfer`) stacks awkwardly inside a capsule border.
5. **Outdated v1 Product Surface & Missing v2 Flows:**
   - `payments-1440.png` exposes **Deposit** and **Withdraw** tabs that are obsolete in v2 (branch operations moved to Teller/Admin).
   - Missing onboarding OTP verification, profile completion, simulated KYC submission & status tracker, MPIN setup/management, recipient verification step, beneficiary management, notifications bell/drawer/page, transaction receipts, and security settings.
6. **Empty, Loading, and Error States:**
   - `statements-1440.png` uses a generic centered lavender icon circle inside a wide thin-bordered empty box rather than a structured editorial state or preset range guidance.
   - Initial boot on `/login` and `/register` fires an unconditional `/api/v1/auth/refresh` returning HTTP 401 and polluting the browser console.

---

## Part B: Design Direction & System

### Reference Inspiration (Principles, Not Imitation)
- **Wise & Monzo:** Unambiguous money-movement stepper, unmistakable recipient verification card, clear credit/debit signifiers (`+` in forest green vs `−` in deep ink), and calm confirmation/receipt states.
- **Stripe Dashboard & Coutts / Private Wealth Editorial:** Warm paper/stone surfaces, 1px hairline structure over drop shadows, editorial serif display numerals for primary balances, and restrained institutional navy for primary actions.
- **Mercury Product Pages:** Quiet typography weights, generous whitespace, single saturated primary action per group, zero decorative gradients or glows.

### 1. Deliberate Color Palette (No Gradients, No Glassmorphism, No Glow)

| Role | Token | Hex | Contrast / Notes |
|---|---|---|---|
| Canvas (page background) | `--cb-canvas` | `#F7F5F0` | Warm alabaster paper; eliminates sterile `#fbfcfd` |
| Subtle Surface / Rail / Wells | `--cb-surface-subtle` | `#EFECE5` | Warm stone for navigation rail, table headers, inset panels |
| Elevated Surface / Card | `--cb-surface` | `#FFFFFF` | Pure paper cards bounded by 1px hairline `#E2DDD3` |
| Hairline Border | `--cb-border` | `#E2DDD3` | Primary structural separator |
| Strong Control Border | `--cb-border-strong` | `#C8C1B4` | Input outlines, secondary button borders |
| Primary Ink | `--cb-ink` | `#181A1B` | >14:1 on `#F7F5F0` and `#FFFFFF` |
| Secondary Ink | `--cb-ink-secondary` | `#4E5358` | ~7.1:1 on `#F7F5F0` |
| Muted Ink | `--cb-ink-muted` | `#5E646B` | ~5.4:1 on `#F7F5F0` (WCAG AA compliant even at 12px) |
| Primary Accent (Actions) | `--cb-primary` | `#1C3D5A` | Oxford Slate Navy; 10.8:1 with `#FFFFFF` |
| Primary Hover | `--cb-primary-hover` | `#142D44` | Solid state shift |
| Primary Tint | `--cb-primary-tint` | `#EAF0F6` | Active nav item, focus ring wash, subtle badges |
| Success / Credit / Approved | `--cb-success` / `-bg` | `#136F46` / `#E7F4ED` | >5.8:1 contrast |
| Warning / Pending / Frozen | `--cb-warning` / `-bg` | `#9A5B00` / `#FCF3E3` | >5.1:1 contrast |
| Danger / Error / Rejected | `--cb-danger` / `-bg` | `#B42318` / `#FDECEB` | >6.1:1 contrast |
| Info / Processing | `--cb-info` / `-bg` | `#1C3D5A` / `#EAF0F6` | >8.5:1 contrast |

### 2. Typography Pairing (Self-Hosted)
- **Display Face (`--cb-font-display`):** `'Source Serif 4 Variable'` (`@fontsource-variable/source-serif-4`) — editorial serif used for hero balances, page titles, and key totals (`font-variant-numeric: tabular-nums lining-nums`, weights 400–600, tight `-0.02em` tracking at >=28px).
- **UI & Body Face (`--cb-font-sans`):** `'Inter Variable'` (`@fontsource-variable/inter`) — used for navigation, form labels, tables, helper copy, and secondary numbers (`font-variant-numeric: tabular-nums` on `.cb-tabular`).
- **Monospace (`--cb-font-mono`):** `'JetBrains Mono Variable'` or system monospace fallback (`ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Consolas, monospace`) for 12-digit account numbers, OTP inputs, and transaction references.

### 3. Spacing, Radius, and Elevation Scales
- **Spacing (4px / 8px rhythm):** `4px` (`xxs`), `8px` (`xs`), `12px` (`sm`), `16px` (`md`), `20px` (`lg`), `24px` (`xl`), `32px` (`xxl`), `48px` (`huge`).
- **Radius:** `4px` (`xs`, badges/checkboxes), `8px` (`sm`, inputs/buttons/nav rows), `12px` (`md`, cards/tables/dialogs), `16px` (`lg`, hero ledger banner), `9999px` (`full`, status pills/avatars).
- **Elevation:** Tonal + 1px hairline borders by default (`--cb-shadow-0: none`); crisp subtle elevation only on floating menus/dialogs (`--cb-shadow-popover: 0 4px 16px rgba(24, 26, 27, 0.08)`).

### 4. Iconography (Single Consistent Family)
- Exclusively **Material Symbols Outlined** (`@import 'material-symbols/outlined.css'` or bundled woff2) at uniform optical weight (`FILL 0, wght 350, GRAD 0, opsz 24`), `20px` inside buttons/nav and `20–24px` in section headers.

### 5. Motion Principles (Purposeful, 120–280ms, CSS-First)
- **Curve:** `cubic-bezier(0.2, 0.8, 0.2, 1)` for entrances/transitions; `linear` for continuous processing pulse.
- **Moments:** Page entrance fade-rise (`180ms`), staggered dashboard section reveal (`40ms` step, capped at 4 items), balance hide/reveal crossfade (`160ms`), horizontal stepper step transition (`200ms`), transfer processing ring (`1.2s` pulse), SVG stroke-draw for success checkmark / failure cross (`260ms`), skeleton shimmer (`1.4s`), toast slide-in (`180ms`).
- **Accessibility:** Full `@media (prefers-reduced-motion: reduce)` override collapsing animation/transition durations to `0.01ms`.

---

## Part D: Post-Build Screenshot Loop Findings (`docs/design/after/`)

*(To be completed after Iteration 1 and Iteration 2 captures.)*
