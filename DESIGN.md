---
version: 2.0
name: CoreBank Institutional Editorial Design System
description: CoreBank v2 design tokens — warm off-white alabaster and stone surfaces, deep charcoal ink, Oxford Slate Navy primary actions, semantic status tones tuned for WCAG AA+, Source Serif 4 display numerals paired with Inter Variable UI sans, and Material Symbols Outlined icons. Zero gradients, glassmorphism, or decorative glows.

colors:
  primary: "#1C3D5A"
  primary-hover: "#142D44"
  primary-tint: "#EAF0F6"
  on-primary: "#FFFFFF"
  canvas: "#F7F5F0"
  surface: "#FFFFFF"
  surface-subtle: "#EFECE5"
  surface-inset: "#F2EFE9"
  border: "#E2DDD3"
  border-strong: "#C8C1B4"
  ink: "#181A1B"
  ink-secondary: "#4E5358"
  ink-muted: "#5E646B"
  success: "#136F46"
  success-bg: "#E7F4ED"
  warning: "#9A5B00"
  warning-bg: "#FCF3E3"
  danger: "#B42318"
  danger-bg: "#FDECEB"
  info: "#1C3D5A"
  info-bg: "#EAF0F6"

typography:
  display-font: '"Source Serif 4 Variable", Georgia, serif'
  ui-font: '"Inter Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  mono-font: 'ui-monospace, "Cascadia Mono", "SFMono-Regular", Consolas, monospace'
  hero-balance:
    fontFamily: Source Serif 4 Variable
    fontSize: 40px
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: -0.02em
    fontVariantNumeric: tabular-nums lining-nums
  page-title:
    fontFamily: Source Serif 4 Variable
    fontSize: 28px
    fontWeight: 500
    lineHeight: 1.2
    letter-spacing: -0.015em
  section-title:
    fontFamily: Source Serif 4 Variable
    fontSize: 20px
    fontWeight: 500
    lineHeight: 1.25
  body:
    fontFamily: Inter Variable
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.5
  ui:
    fontFamily: Inter Variable
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.2
  eyebrow:
    fontFamily: Inter Variable
    fontSize: 11px
    fontWeight: 600
    lineHeight: 1.2
    letter-spacing: 0.08em
    textTransform: uppercase
  caption:
    fontFamily: Inter Variable
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.4

rounded:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  full: 9999px

spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 20px
  xl: 24px
  xxl: 32px
  huge: 48px

elevation:
  0: "none"
  1: "0 1px 2px rgba(24, 26, 27, 0.04)"
  popover: "0 6px 20px rgba(24, 26, 27, 0.08)"

motion:
  easing: "cubic-bezier(0.2, 0.8, 0.2, 1)"
  fast: 140ms
  base: 200ms
  slow: 280ms
  reducedMotion: "collapse all durations to 0.01ms"
---

# CoreBank v2 Design System

## Core Principles
1. **Warm Paper & Hairline Structure:** Pages sit on warm alabaster (`#F7F5F0`) with subtle stone rails/wells (`#EFECE5`) and crisp white cards (`#FFFFFF`) bounded by `1px solid #E2DDD3` borders rather than heavy drop shadows.
2. **Restrained Authority:** Oxford Slate Navy (`#1C3D5A`) is reserved strictly for primary actions and active navigation indicators. Semantic green (`#136F46`), amber (`#9A5B00`), and crimson (`#B42318`) communicate ledger credits, warnings/pending states, and errors/rejections.
3. **Editorial Numeric Clarity:** Hero balances and headings use `Source Serif 4 Variable` with `tabular-nums lining-nums`; transaction tables, controls, and metadata use `Inter Variable`; account numbers, OTP codes, and transaction references use monospace tabular characters.
4. **No Decorative Slop:** Zero gradients, zero glassmorphism, zero neon glows, and no repeated grids of identical KPI cards.
5. **Single Icon Family:** Exclusively `Material Symbols Outlined` (`wght 350`, `FILL 0`).
6. **Accessible by Default:** WCAG AA+ contrast across all ink/status tokens, `>=44px` touch targets on mobile controls, visible `:focus-visible` outlines, `aria-live` status regions, and full `prefers-reduced-motion` compliance.
