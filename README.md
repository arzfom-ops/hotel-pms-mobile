# Hotel PMS Mobile


Mobile-first, multi-tenant property management system for 10–80 room budget hotels.
Built with Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide icons and Supabase
(`@supabase/ssr` + `supabase-js`) with row-level security per property.

Designed at 390–430px first: sticky bottom navigation, tap targets of 36px+, bottom sheets for every
action, and a compact room board that fits 4 rooms per row.

## Modules

| Route | What it does |
| --- | --- |
| `/login` | Partner login (email + password) with a link to self-registration. |
| `/register` | Self-registration with a live pricing preview: pick a plan by room count and start a **14-day free trial**. Signup seeds the property (with `city`, `subscription_plan`, `extra_rooms`, `TRIAL` + `trial_ends_at`), 4 system roles (Owner, Front Office, Housekeeping, Finance) and assigns the Owner. |
| `/dashboard` | Today board: occupancy bar, filter pills (Arrivals, In-House, Departures, Dirty), one-tap check-in / folio / check-out, walk-in + OTA booking drawer. |
| `/rooms` | Compact room grid with floor, room type and status filters. Bottom sheet drives housekeeping (start/finish cleaning, report OOO) and front-office links. |
| `/reservations/[id]` | Guest folio: balance summary, add-on drawer, payment drawer (cash, transfer, QRIS, OTA collect, deposit, deposit refund), checkout guard, WhatsApp receipt. |
| `/finance` | Transparent shift handover — live petty cash + cash-sales reference, manual drawer count, instant variance — and OTA receivables with bank-reference settlement. |
| `/reports` | Five report modules with date range and CSV export at `/api/reports/export`. |
| `/settings` | Tax configuration, room types, physical rooms (create, edit nomor/lantai/kategori, delete when unused), full Rate Plan CRUD (modifier + default segment + activate/deactivate), meal plans, segments, custom role builder, and a team list with multi-branch staff assignment for Owners of 2+ hotels. |
| `/sign/[token]` | Public, login-free guest signature page opened from the check-in QR code. |
| `/admin/login`, `/admin` | Separate **platform owner** console (guarded by `is_platform_admin()`): subscription KPIs, MRR, room quota per partner, and one-click plan change / renew +30 days / suspend. |

Panduan operasional & arsitektural lengkap (Bahasa Indonesia) untuk keenam pilar — Pricing & Paket,
Reservasi & Paperless Check-In, Folio Utama/Kedua, Shift Kasir, Night Audit, serta Platform SaaS &
Langganan — ada di
[`docs/FEATURE_GUIDE.md`](docs/FEATURE_GUIDE.md). Riwayat rilis dan keputusan produk ada di
[`docs/PRD.md`](docs/PRD.md).

## Stack

- Next.js 15 App Router with server components + server actions
- TypeScript, Tailwind CSS v4 (`@theme` tokens in `src/app/globals.css`)
- Supabase Postgres, Auth, RLS and `SECURITY DEFINER` RPCs for all money and stock movements
- No client-side service keys: the browser only holds the anon key

## Getting started

```bash
npm install
cp .env.example .env.local    # fill in the Supabase values
npm run dev
```

Then apply every file in `supabase/migrations/` in order (0001 → 0024) in the Supabase SQL editor.

The first script creates the enum types, tables, indexes, RLS policies, the signup bootstrap trigger
and the RPCs used by the app and the channel manager API. Later migrations are idempotent and can be
re-run safely.

### Environment

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key (RLS enforced) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key used by `POST /api/sign/[token]` to upload a guest signature. Never exposed to the browser. |
| `OPENROUTER_API_KEY` | Optional, server-only. Enables the AI KTP/passport scan at `POST /api/ocr/ktp` (v1.14.1). When empty the app keeps the local `tesseract.js` OCR and never shows an error. |
| `OPENROUTER_KTP_MODELS` | Optional. Comma-separated `:free` vision model queue for the scan, evaluated left to right. Change it in the Vercel dashboard without redeploying. |
| `NEXT_PUBLIC_SUPPORT_WHATSAPP` | WhatsApp number behind **Hubungi Admin via WhatsApp** on the partner billing screen. Digits only; falls back to a placeholder number in `src/lib/billing.ts` when unset. |

The public values are read from `process.env` in `src/lib/supabase/env.ts`. There are no credentials
in the repository: local development uses `.env.local`, and CI injects them from GitHub Secrets.

### Demo mode

Without Supabase credentials the app runs on a seeded read-only dataset (`src/lib/demo-data.ts`):
every screen renders with realistic property data, and actions return an inline "read-only demo"
message instead of writing. `isSupabaseConfigured()` is the single switch.

## Data model

- `properties` — tenant root, tax config (`pb1_rate`, `service_charge_enabled`, `service_charge_rate`,
  `tax_mode`), timezone and per-property `cm_api_key`. Since v1.11 it also holds the SaaS
  subscription: `city`, `subscription_plan` (`STARTER`/`BASIC`/`GROWTH`/`STANDARD`/`PRO`),
  `extra_rooms`, `subscription_status` (`TRIAL`/`ACTIVE`/`SUSPENDED`), `trial_ends_at`, and
  `subscription_ends_at`. Only a platform admin can write those columns.
- `platform_admins` — platform owner identities (`user_id` → `auth.users`) used by
  `public.is_platform_admin()`, the `/admin` console, and the `admin_*` RPCs.
- `roles` — custom roles with a `permissions` text array; `is_system_owner` roles are protected from
  edit and delete by a trigger, so an owner can never be locked out.
- `staff` — auth user ↔ property ↔ role.
- `room_types`, `rooms`, `rate_plans` — master data. Rate plans store a
  `modifier_type` / `modifier_value` applied to `room_types.base_rate`, an optional
  `default_segment`, and `is_active`; `BAR` / `CORP` / `PROMO` are seeded per property and `RO` /
  `RB` only exist as meal plans. Room status enum: `CLEAN`, `OCCUPIED`, `DIRTY`, `CLEANING`,
  `OUT_OF_ORDER`.
- `guests`, `reservations`, `folio_charges`, `payments` — the folio. Reservations snapshot
  `rate_plan_id` / `rate_plan_code`, meal plan fields, `pb1_rate`, `service_charge_rate` and
  `tax_mode` at booking time. Guests store an optional
  `address`; reservations store the check-in signature path, signed timestamp, and single-use QR
  token. Signature PNGs live in the private `guest-signatures` bucket.
- `ota_receivables` — one row per OTA collect payment, `UNSETTLED` → `SETTLED` with a bank reference.
- `shifts` — cashier shifts with `expected_cash`, `actual_cash`, `variance`,
  `PENDING_VERIFICATION` → `VERIFIED`.
- `housekeeping_logs` — `started_at` / `completed_at` / `duration_minutes` per room.
- `daily_ari` — availability and rate calendar served to channel managers.
- `channel_webhook_logs` — every inbound channel payload with its processing status.

All tenant tables carry `property_id`; RLS policies grant access only when
`property_id = current_property_id()` for an active staff member of that property.

Money-moving operations run in server actions (`src/app/actions/`) under the caller's JWT, so every
write passes through the same RLS policies as a direct API call. The actions:

| Action | Responsibility |
| --- | --- |
| `createBooking` | Guest upsert, reservation snapshot, room charge, optional deposit payment |
| `checkIn` | `CONFIRMED` → `IN_HOUSE`, room → `OCCUPIED` |
| `checkOut` | Refuses while a balance is open unless an OTA receivable covers it; room → `DIRTY` |
| `addCharge` | Applies the property service charge + PB1 rules to the posted amount |
| `recordPayment` | Validates the method, links the active shift, opens an OTA receivable for `OTA_COLLECT` |
| `openShift` / `closeShift` / `verifyShift` / `getShiftCashReferenceAction` | Transparent reconciliation: `expected_cash = cash_float + in-shift CASH payments`, shown live to the cashier and reused by `closeShift` at submit |
| `startCleaning` / `finishCleaning` / `reportOutOfOrder` | Writes `housekeeping_logs` and flips room status |
| `settleReceivable` | Marks a receivable settled with a bank reference |

SQL functions cover the paths that must not be trusted to the client:

| Function | Responsibility |
| --- | --- |
| `bootstrap_property` | Creates the property, the 4 system roles and the owner staff row atomically |
| `protect_system_owner_role` | Trigger that blocks deleting, demoting or re-permissioning the owner role |
| `cm_ari` / `cm_ingest_booking` | Channel manager ARI read and booking ingestion (API key auth, idempotent on `external_ref`) |

## Channel manager API

Both endpoints authenticate with the property API key in `x-cm-api-key`. Open
**Settings → Channel Manager** to copy the key or regenerate it; the request is matched against
`properties.cm_api_key`, and there is no shared secret and no `property_id` override.

### Availability & rates

```bash
curl "https://your-app/api/v1/cm/ari?from=2026-12-01&to=2026-12-07" \
  -H "x-cm-api-key: $PROPERTY_CM_KEY"
```

```json
{
  "ok": true,
  "currency": "IDR",
  "property_id": "…",
  "from": "2026-12-01",
  "to": "2026-12-07",
  "days": [
    { "stay_date": "2026-12-01", "room_type_code": "STD", "rooms_available": 4, "rate": 350000 }
  ]
}
```

### Booking webhook

```bash
curl -X POST "https://your-app/api/v1/cm/webhook" \
  -H "x-cm-api-key: $PROPERTY_CM_KEY" \
  -H "content-type: application/json" \
  -d '{
    "event_type": "booking.created",
    "external_id": "TRV-99812",
    "ota_name": "Traveloka",
    "guest_name": "Budi Santoso",
    "guest_phone": "+6281234567890",
    "room_type_code": "STD",
    "check_in": "2026-12-01",
    "check_out": "2026-12-03",
    "room_rate": 350000,
    "notes": "High floor"
  }'
```

The handler mirrors the payload into `channel_webhook_logs`, allocates a free room of the requested
type, creates a `CONFIRMED` reservation, and returns `201` with the reservation code. A regenerate
rotates the key immediately, so update every connected channel manager afterward. A repeated
`external_id` returns `200` with the original reservation, so retries are safe. Unsupported events,
unknown room types and full occupancy return `4xx` with an error code.

## Tax rules

- `EXCLUSIVE`: service charge and PB1 are added on top of the rate.
- `INCLUSIVE`: the rate already contains them; the folio shows the embedded portion.
- PB1 defaults to 10% and service charge to 5%, both configurable per property.
- Reservations and charges store their own snapshot, so changing the configuration never rewrites
  historical bills.

## Useful commands

```bash
npm run lint     # ESLint (next/core-web-vitals + TS)
npm run build    # type-check + production build
npm start        # serve the production build
```

## Layout notes

- `src/app/(app)/` holds the authenticated shell: a fixed mobile app bar, a scrolling content column
  capped at 430px and centred on desktop, plus the sticky bottom navigation. There is no sidebar —
  the layout stays mobile-first (390–430px) at every breakpoint.
- `src/components/shell/` contains the app bar (`app-header.tsx`) and bottom navigation.
- `src/components/ui/` contains the primitives: badge, bottom sheet, action form (pending state +
  result feedback), stat tiles, fields and empty states.
- Design tokens live in `src/app/globals.css` (Material 3 `@theme` palette, type scale, spacing) and
  shared utility class strings in `src/components/styles.ts`. The visual system follows the Google
  Stitch exports in `docs/stitch-design/`.
