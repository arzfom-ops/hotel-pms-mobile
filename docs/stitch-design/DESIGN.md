---
name: FrontDesk Slate
colors:
  surface: '#f8f9ff'
  surface-dim: '#cbdbf5'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e5eeff'
  surface-container-high: '#dce9ff'
  surface-container-highest: '#d3e4fe'
  on-surface: '#0b1c30'
  on-surface-variant: '#464555'
  inverse-surface: '#213145'
  inverse-on-surface: '#eaf1ff'
  outline: '#777587'
  outline-variant: '#c7c4d8'
  surface-tint: '#4d44e3'
  primary: '#3525cd'
  on-primary: '#ffffff'
  primary-container: '#4f46e5'
  on-primary-container: '#dad7ff'
  inverse-primary: '#c3c0ff'
  secondary: '#006591'
  on-secondary: '#ffffff'
  secondary-container: '#39b8fd'
  on-secondary-container: '#004666'
  tertiary: '#005338'
  on-tertiary: '#ffffff'
  tertiary-container: '#006e4b'
  on-tertiary-container: '#67f4b7'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#e2dfff'
  primary-fixed-dim: '#c3c0ff'
  on-primary-fixed: '#0f0069'
  on-primary-fixed-variant: '#3323cc'
  secondary-fixed: '#c9e6ff'
  secondary-fixed-dim: '#89ceff'
  on-secondary-fixed: '#001e2f'
  on-secondary-fixed-variant: '#004c6e'
  tertiary-fixed: '#6ffbbe'
  tertiary-fixed-dim: '#4edea3'
  on-tertiary-fixed: '#002113'
  on-tertiary-fixed-variant: '#005236'
  background: '#f8f9ff'
  on-background: '#0b1c30'
  surface-variant: '#d3e4fe'
typography:
  headline-lg:
    fontFamily: Inter
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: 0em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: 0em
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: 0em
  body-sm:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
    letterSpacing: 0em
  label-lg:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: 0.01em
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.02em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '700'
    lineHeight: 14px
    letterSpacing: 0.04em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-mobile: 0.75rem
  margin: 1.5rem
  margin-mobile: 1rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

This design system delivers a focused, highly utilitarian interface tailored for independent hoteliers, innkeepers, and front-desk operators running properties between 10 and 80 rooms. Designed primarily for mobile-first workflows—handling walk-ins, fast check-ins, housekeeping turnarounds, and reservation audits on handheld devices—the visual language prioritizes high scannability, rapid information processing, and operational confidence under active lobby conditions.

The aesthetic marries **Functional Minimalism** with **Calm Utility**. White surface cards float cleanly over a soft slate-tinted canvas, minimizing cognitive friction while keeping tactile operational boundaries evident. The identity radiates dependability, efficiency, and contemporary order, eliminating decorative distractions so room statuses, billing flags, and guest details remain instantly readable at arm's length.

## Colors

The palette relies on deliberate contrast hierarchies engineered for daylight readability and quick visual triage across operational shifts.

- **Primary Brand (`#4F46E5` / Hover `#4338CA`):** Deep Indigo commands primary action paths, active tabs, and authoritative confirmation triggers.
- **Secondary (`#0EA5E9`):** Sky Blue distinguishes distribution channels, OTA sync flags (e.g., Booking.com, Expedia), and incoming communication vectors.
- **Surface Canvas & Neutrals:**
  - App Canvas / Scaffold: `#F8FAFC`
  - Elevated Cards / Sheets: `#FFFFFF`
  - High-Contrast Display Text: `#0F172A`
  - Body & Secondary Headings: `#334155`
  - Muted Labels & Meta-Information: `#64748B`
  - Borders & Structural Dividers: `#E2E8F0`
- **Semantic Status Signals:**
  - **Available / Confirmed / Paid / In-House:** Emerald (`#10B981` / background tint `#ECFDF5`)
  - **Pending / Walk-In / Dirty / Inspection Needed:** Amber (`#F59E0B` / background tint `#FFFBEB`)
  - **Unpaid / Urgent / Maintenance Block / Overdue:** Rose (`#EF4444` / background tint `#FEF2F2`)
  - **Direct / Internal Booking:** Indigo tint (`#EEF2FF`)

Status indicators must always pair color with strong typographic contrast or iconography to safeguard accessibility for colorblind operators.

## Typography

Typography relies entirely on Inter to ensure clean geometric proportions, uncompromised screen legibility, and numeric clarity when reviewing room rates, folios, and dates. 

- **Numerical Uniformity:** Enable tabular figures (`tnum`) across all pricing tables, room grid schedules, and ledger screens to align decimal places cleanly.
- **Scale Hierarchy:** Headlines deliver rapid confirmation of room numbers and guest identities. Labels use slightly elevated weights (`600` and `700`) with modest letter spacing at small sizes (`11px–12px`) for badge indicators and table column headers.
- **Density Balance:** Body text stays strictly between `13px` and `16px` to avoid eye strain while presenting essential occupancy details within concise mobile layouts.

## Layout & Spacing

The layout is built around a vertical mobile card stream that transitions into a compact multi-column operational grid on tablets and desktop front-desk terminals.

- **Canvas & Rhythms:**
  - Mobile screens use an outer canvas margin of `1rem` (`margin-mobile`), maintaining a compact edge-to-edge content area with a `0.75rem` card gutter.
  - Tablets and desktop interfaces expand to `1.5rem` outer margins with standard `1rem` column gutters.
- **Card Nesting & Structure:**
  - Use `space-md` (`1rem`) as standard internal card padding for summary records.
  - Form groups and room checklist blocks utilize `space-sm` (`0.5rem`) vertical stacking to retain vertical screen real estate without feeling cluttered.
- **Touch Ergonomics:**
  - Interactive targets guarantee a strict minimum bound of `44px` along the primary axis. Primary action trays pin to the bottom safe area on mobile for immediate thumb reach.

## Elevation & Depth

Visual hierarchy uses crisp boundary containment instead of heavy drop shadows, maintaining clean legibility under harsh ambient lighting.

- **Level 0 (Backdrop Canvas):** `#F8FAFC`. Provides a cool, tinted foundation that makes pure white cards immediately distinct.
- **Level 1 (Standard Surface / Cards):** `#FFFFFF` surface bounded by a subtle `1px` border in `#E2E8F0`. Shadow is minimal: `0 1px 3px 0 rgba(15, 23, 42, 0.05)`.
- **Level 2 (Active Dropdowns / Floating Actions / Tap States):** `#FFFFFF` with `0 4px 12px -1px rgba(15, 23, 42, 0.08)`, bounded by `#E2E8F0`.
- **Level 3 (Modal Sheets / Key Drawers / Quick Walk-In Check-In):** Bottom sheets slide over an overlay backdrop (`rgba(15, 23, 42, 0.4)`), featuring an elevated shadow: `0 10px 25px -3px rgba(15, 23, 42, 0.12)`.

## Shapes

The design system maintains a coherent, modern contour standard with soft, friendly geometry that remains professional and compact.

- **Standard Containers (`rounded-lg` / `12px` equivalent):** Applied to guest cards, room tiles, data modules, and modal sheets.
- **Interactive Controls (`rounded` / `8px` equivalent):** Applied to input fields, buttons, dropdown selectors, and segmented toggles.
- **Status Tags & Badges (`rounded-full` / Pill):** Reserved exclusively for semantic chips (e.g., "Clean", "Due Out", "Paid", "OTA") to visually differentiate status meta-information from rectangular actionable buttons.

## Components

### Buttons & Quick Actions
- **Primary Action:** Solid `#4F46E5` background with white text, `44px` minimum height, `8px` border radius, font `label-lg`. Tap state triggers `#4338CA`.
- **Secondary Action:** White surface, `1px` `#E2E8F0` border, `#334155` text. Hover/tap yields `#F8FAFC`.
- **Destructive / Flag Action:** `#FEF2F2` background with `#EF4444` label for dispute flags or checkout warnings.

### Status Chips & Badges
- Compact `24px` height with full pill radius. 
- Pair a `6px` solid status circle dot with capitalized `label-sm` text.
  - *Occupied / Paid:* `#ECFDF5` background, `#065F46` text, `#10B981` dot.
  - *Dirty / Action Needed:* `#FFFBEB` background, `#92400E` text, `#F59E0B` dot.
  - *Arriving Today / Reserved:* `#EEF2FF` background, `#3730A3` text, `#4F46E5` dot.

### Room Cards & Matrix Items
- Container features white background, `12px` border radius, and `1px` `#E2E8F0` border.
- Layout displays room number prominently in `headline-sm` (`#0F172A`), guest name in `body-md` (`#334155`), channel source icon in Sky (`#0EA5E9`), and status badge pinned right.
- Tap triggers immediate quick-action drawer (Check-in, Key Reissue, Room Move, Folio Summary).

### Input Fields & Search Bars
- Minimum touch height of `44px` with `8px` radius and `#FFFFFF` background.
- Border is `1px` `#E2E8F0`, transitioning to `2px` focus ring in `#4F46E5` with `0` offset.
- Floating label or compact persistent top label in `label-md` (`#64748B`).

### Checklists & Toggle Controls
- Housekeeping toggles and inspection items utilize generous `48px` tap bands.
- Checkboxes feature an `8px` outer footprint, `#E2E8F0` idle state, filling to `#4F46E5` upon completion with a crisp white check icon.