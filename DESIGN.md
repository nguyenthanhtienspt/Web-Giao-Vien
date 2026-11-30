---
version: alpha
name: Luminous Stagecraft
description: High-contrast dual-theme projector & interactive smartboard design system for Vietnamese secondary school classrooms (THCS), engineered for 8-meter legibility and zero-clutter teaching flow.
colors:
  primary: "#4338CA"
  on-primary: "#FFFFFF"
  primary-hover: "#3730A3"
  secondary: "#047857"
  on-secondary: "#FFFFFF"
  tertiary: "#F59E0B"
  on-tertiary: "#090D16"
  danger: "#BE123C"
  on-danger: "#FFFFFF"
  dark-canvas: "#070B14"
  dark-surface: "#0F1629"
  dark-elevated: "#182238"
  dark-ink: "#F8FAFC"
  dark-muted: "#94A3B8"
  light-canvas: "#F4F6FB"
  light-surface: "#FFFFFF"
  light-elevated: "#EEF2FF"
  light-ink: "#0F172A"
  light-muted: "#475569"
typography:
  display-stage:
    fontFamily: Lexend
    fontSize: 4.5rem
    fontWeight: "900"
    lineHeight: 1.05
    letterSpacing: -0.03em
  headline-section:
    fontFamily: Lexend
    fontSize: 1.5rem
    fontWeight: "800"
    lineHeight: 1.25
    letterSpacing: -0.02em
  title-card:
    fontFamily: Lexend
    fontSize: 1rem
    fontWeight: "700"
    lineHeight: 1.4
  body-ui:
    fontFamily: Plus Jakarta Sans
    fontSize: 0.875rem
    fontWeight: "600"
    lineHeight: 1.5
  label-caps:
    fontFamily: Lexend
    fontSize: 0.75rem
    fontWeight: "800"
    lineHeight: 1.2
    letterSpacing: 0.06em
  metric-tabular:
    fontFamily: Lexend
    fontSize: 1.125rem
    fontWeight: "900"
    lineHeight: 1.2
    fontFeature: tnum
rounded:
  xs: 6px
  sm: 10px
  md: 14px
  lg: 20px
  xl: 26px
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 14px
  lg: 20px
  xl: 28px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: 12px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: 12px
  button-positive:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    rounded: "{rounded.md}"
    padding: 10px
  button-spotlight:
    backgroundColor: "{colors.tertiary}"
    textColor: "{colors.on-tertiary}"
    rounded: "{rounded.lg}"
    padding: 14px
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-danger}"
    rounded: "{rounded.md}"
    padding: 10px
  stage-dark:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-ink}"
    rounded: "{rounded.xl}"
    padding: 28px
  stage-dark-backdrop:
    backgroundColor: "{colors.dark-canvas}"
    textColor: "{colors.dark-muted}"
    rounded: "{rounded.lg}"
    padding: 16px
  chip-dark-elevated:
    backgroundColor: "{colors.dark-elevated}"
    textColor: "{colors.dark-ink}"
    rounded: "{rounded.sm}"
    padding: 8px
  stage-light:
    backgroundColor: "{colors.light-surface}"
    textColor: "{colors.light-ink}"
    rounded: "{rounded.xl}"
    padding: 28px
  stage-light-backdrop:
    backgroundColor: "{colors.light-canvas}"
    textColor: "{colors.light-muted}"
    rounded: "{rounded.lg}"
    padding: 16px
  chip-light-elevated:
    backgroundColor: "{colors.light-elevated}"
    textColor: "{colors.light-ink}"
    rounded: "{rounded.sm}"
    padding: 8px
---

## Overview

A modern broadcast game-show control desk engineered for a bright 45-student Vietnamese secondary school classroom (THCS). The audience sits up to 8–10 meters away viewing a ceiling-mounted DLP projector or a 65-inch interactive smartboard under fluorescent daylight.

Every screen separates cleanly into two zones: a quiet, single-row teacher instrument strip at the top, and an unmistakable centerpiece stage below. Nothing competes with the active student name, countdown clock, or grade badge.

## Colors

The system operates as a calibrated dual-polarity stage: **Obsidian Night** (`{colors.dark-canvas}`) for standard projection and **Warm Alabaster** (`{colors.light-canvas}`) for sunlit classrooms where dark backgrounds wash out on aging projectors.

- **Primary Cobalt (`{colors.primary}` / `{colors.primary-hover}`):** Deep royal cobalt reserved for navigation tabs, mode selection, and structural actions. Passes WCAG AAA (`7.9:1`) with crisp white text.
- **Jade Emerald (`{colors.secondary}`):** Dedicated exclusively to positive academic actions — awarding grades (`+ Điểm`), starting timers, and confirming completion.
- **Stage Gold (`{colors.tertiary}` with `{colors.on-tertiary}`):** Reserved for peak celebratory moments — Top 1 champions, spinning wheel CTAs, and 9–10 grade honors. Always paired with deep obsidian ink (`{colors.on-tertiary}`), never white text.
- **Crimson Rose (`{colors.danger}`):** Used sparingly for time-up alarms, score resets, and destructive confirmations.
- **Calibrated Muted Text (`{colors.dark-muted}` on dark, `{colors.light-muted}` on light):** Secondary metadata never drops below `4.6:1` contrast; pale gray-on-white labels are strictly forbidden.

## Typography

Two geometric Vietnamese-optimized families carry the entire interface with zero decorative fonts:

- **`Lexend` (`display-stage`, `headline-section`, `title-card`, `metric-tabular`):** Originally designed to maximize reading fluency and character recognition at distance. Used for all student names, countdown digits, grade chips, and action buttons. All numbers enforce `tabular-nums` so ticking clocks and grade columns never jitter horizontally.
- **`Plus Jakarta Sans` (`body-ui`):** Crisp, neutral workhorse for search inputs, helper hints, and compact teacher controls.

## Layout

- **Single-Bar Instrument Deck:** Each tab opens with one compact horizontal control bar (`px-3.5 py-2.5`). Secondary rosters or settings collapse into drawers below the stage so the teacher never scrolls during a live activity.
- **12-Column Scoreboard Split:** On desktop/projector (`lg:grid-cols-12`), the Class Leaderboard anchors sticky in 4 columns on the left while compact single-line student grade rows occupy 8 columns on the right.

## Elevation & Depth

Projectors flatten subtle drop shadows and clip ultra-faint borders. Depth is communicated through **crisp 1px–2px structural borders** and **subtle top-edge specular highlights** rather than heavy blurred shadows:

- Dark surfaces (`{colors.dark-surface}`) carry a `1px` slate border plus an inset `rgba(255,255,255,0.06)` top rim that separates cards cleanly on low-contrast projectors.
- Light surfaces (`{colors.light-surface}`) sit atop a soft `{colors.light-canvas}` backdrop (`#F4F6FB`) instead of pure white-on-white, eliminating projector glare bloom.

## Shapes

- **Outer Stages & Modals (`{rounded.xl}` — `26px`):** Generous, friendly geometry appropriate for middle-school energy.
- **Control Bars & Student Rows (`{rounded.md}` — `14px`):** Tight, disciplined rhythm that packs 15+ student rows cleanly in view.
- **Grade Chips (`{rounded.xs}` — `6px`):** Crisp rectangular badges right beside student names (`[7] [8] [9]`) resembling official gradebook stamps.

## Motion & Micro-interaction

Classroom tools must feel instantaneous like physical studio buttons — never floaty or sluggish:

- **Tactile Press (`110ms`, `cubic-bezier(0.22, 1, 0.36, 1)`):** Every interactive button responds with a subtle `scale(0.97)` press and immediate audio confirmation.
- **Panel & Drawer Reveal (`200ms`, `cubic-bezier(0.22, 1, 0.36, 1)`):** Inline grade pickers, answer reveals, and modals enter along a crisp quintic curve with zero bounce overshoot.
- **Spotlight Stage Entrance (`320ms`, `cubic-bezier(0.16, 1, 0.3, 1)`):** Winner modals and podium cards settle swiftly into place.
- **Reduced Motion:** All non-essential decorative animations collapse cleanly when `prefers-reduced-motion: reduce` is active, preserving only canvas game physics when explicitly triggered.

## Voice & Content Strategy

- Respectful, concise Vietnamese pedagogical terminology (`Lớp`, `Học sinh`, `Cột điểm`, `ĐTB`, `Lật đáp án`, `Bảng Vàng`).
- Action labels stay 1–3 words long (`+ Điểm`, `Lật đáp án`, `Bảng Vàng`, `Quay ngay`).
- Feedback uses non-blocking bottom toasts instead of browser `alert()` dialogs.

## Components

- **Navigation & Shell** → `@src/components/Header.tsx`, `@src/components/TabsNav.tsx` — `button-primary`, `chip-dark-elevated`, `chip-light-elevated`
- **Projector Game Stage** → `@src/components/RandomPickerTab.tsx` — `stage-dark`, `stage-light`, `button-spotlight`
- **Student Gradebook & Podium** → `@src/components/ScoreboardTab.tsx` — `button-positive`, `button-danger`, `stage-dark-backdrop`, `stage-light-backdrop`

## Do's and Don'ts

- **Do** pair bright amber/gold (`{colors.tertiary}`) exclusively with dark `#090D16` text for instant `9.3:1` legibility.
- **Do** switch semantic accent shades between Dark Mode and Light Mode (e.g., `emerald-400` on dark surfaces vs `emerald-700` on light surfaces) so digits never wash out on white backgrounds.
- **Do** enforce `tabular-nums` on every timer, STT badge, grade chip, and leaderboard metric.
- **Don't** place `text-slate-400` on white Light Mode cards — always step up to `{colors.light-muted}` (`#475569`) for secondary labels in Light Mode.
- **Don't** stack multiple tall toolbars above the projector stage; keep controls consolidated into a single compact deck.
- **Don't** use browser `window.alert()` for routine confirmations; use the non-blocking toast system.
