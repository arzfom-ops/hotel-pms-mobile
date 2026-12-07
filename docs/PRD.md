# Hotel PMS Mobile — Product Requirements Document

Single source of truth for the product. Scope: multi-tenant, mobile-first (390–430px) property
management for 10–80 room budget hotels, with a desktop-adaptive layout at `>= 1024px`.

---

## 1. Release Roadmap & Status

### v1.0 — Live

| Area | Delivered |
| --- | --- |
| UI | Mobile-first + Desktop Adaptive UI (mobile `< 1024px`, desktop `>= 1024px`). |
| Tenancy & access | Multi-tenant properties, custom roles, permission builder, protected system Owner role. |
| Today | Today Dashboard: arrivals, in-house, departures, dirty rooms, occupancy, one-tap check-in / check-out / folio. |
| Rooms | Room Grid with floor/type/status filters and Housekeeping Timer (start / finish cleaning, OOO). |
| Cashier | Blind Count Shift Handover (`OPEN` → `PENDING_VERIFICATION` → `VERIFIED`). |
| OTA | OTA Receivables ledger (`UNSETTLED` → `SETTLED` with bank reference). |
| Tax | Toggleable PB1 (default 10%) and Service Charge, `INCLUSIVE` / `EXCLUSIVE` tax mode snapshotted per reservation. |
| Reports | 5 core reports (Occupancy, Revenue, Receivables, Tax, Housekeeping) + CSV export. |
| Channel Manager | `/api/v1/cm/ari` (ARI read) and `/api/v1/cm/webhook` (booking ingest) authenticated by `properties.cm_api_key`. |

### v1.1 — Baseline Release

| # | Feature | Summary |
| --- | --- | --- |
| 1 | **Guest Double Input Check & Blacklist** | Debounced live search on name / phone / KTP-passport while creating a booking. Inline matches show stay count (`3x menginap`) and a red **BLACKLIST** badge + reason. Selecting a match reuses the existing `guest_id` instead of creating a duplicate. Owner / `settings.manage` can toggle `is_blacklisted` + `blacklist_reason` from the Guest Folio. |
| 2 | **Split Bill (Folio A / Folio B)** | Every charge and payment belongs to `folio_window` `'A'` (Utama / Kamar & Sponsor) or `'B'` (Pribadi / Add-on). The folio shows both windows with their own subtotal, payments and remaining balance; charges can be moved A↔B in one click; new charges/payments choose the target window. |
| 3 | **Check-Out Lock + Owner Force Check-Out + Posting Date Lock** | Standard check-out is locked while `Folio A Balance + Folio B Balance > 0`. Owner / `settings.manage` can **Force Check-Out (Tagihan Gantung)** with a mandatory reason; the room becomes `DIRTY` and the balance moves to Finance → Tagihan Gantung. Past-day or verified-shift postings are locked against edit / delete / move. |

Schema additions shipped with v1.1 (`supabase/migrations/0003_v1_1_controls.sql`):

- `guests.is_blacklisted`, `guests.blacklist_reason`, `guests.notes` + search indexes.
- `folio_charges.folio_window`, `payments.folio_window` (`'A'` | `'B'`, default `'A'`).
- `reservations.force_checkout_reason`, `force_checked_out_by`, `force_checked_out_at`.
- `enforce_posting_date_lock()` trigger on `folio_charges` and `payments`.

### v1.1.x — Meal Plan (Set Meal Plan & VHP Inclusive Split)

| # | Feature | Summary |
| --- | --- | --- |
| 4 | **Set Meal Plan (Settings)** | A dedicated **Set Meal Plan** section, separate from Rate Plans, lets Owner / `settings.manage` create, edit, activate/deactivate, and set the default meal plan. Fields: `code` (e.g. `RO`, `RB`), `name`, `includes_breakfast`, and `breakfast_rate_per_pax` labelled **“Nett (sudah termasuk PB1 & Service)”**. One default per property. Seed data: `RO` (Room Only, no breakfast, `0`, default) and `RB` (Room Breakfast, `35000`). |
| 5 | **Meal Plan on New Booking / Walk-In** | Rate Plan (optional) and Meal Plan are separate selectors. The meal plan defaults to the property's default plan. `Dewasa` (`adults`) is the only breakfast multiplier; children never multiply breakfast (extra child breakfast is posted manually as F&B). The guest total is unchanged by the meal plan. |
| 6 | **VHP Inclusive Split** | The package total already contains breakfast, so the breakfast allocation is carved **out of** `total_amount`, never added to it. Exact Nett formula below. Snapshot values are stored on the reservation so later meal-plan edits never change historical reports. |
| 7 | **Unified Guest Folio** | The guest folio keeps one room charge line, e.g. `Room charge 1 night(s) — RB (2 pax)`. The breakfast allocation and split cost are internal and are **not** shown on the folio, invoice, or WhatsApp receipt. |
| 8 | **Today — Daftar Sarapan Hari Ini** | Today cards show a compact `RO` or `RB • X Pax` badge. A collapsible panel lists every in-house reservation with `breakfast_pax > 0`: room number, guest name, meal plan code, pax, and total breakfast pax today. |
| 9 | **Reports — Room vs Breakfast Revenue** | The Revenue report shows the VHP split in Nett terms (package, room allocation, breakfast allocation) and exports `meal_plan_code`, `breakfast_pax`, `breakfast_allocation`. PB1 and Service Charge reporting is unchanged because `breakfast_allocation` is already Nett/tax-inclusive. |

#### VHP Inclusive Split — exact calculation

```
mealPlan.includes_breakfast = true:
  breakfast_pax            = adults
  breakfast_rate_per_pax   = mealPlan.breakfast_rate_per_pax   (Nett, tax & service inclusive)
  breakfast_allocation     = min(total_amount, breakfast_rate_per_pax * adults * nights)

mealPlan.includes_breakfast = false:
  breakfast_pax            = 0
  breakfast_rate_per_pax   = 0
  breakfast_allocation     = 0

total_amount             = unchanged by the meal plan (room rate × nights, per tax mode)
room_revenue_nett        = total_amount - breakfast_allocation
```

Rules:

- `adults` is the sole multiplier. `children` do **not** multiply breakfast.
- Selecting `RB` never increases `total_amount`; the guest pays the same package price.
- `breakfast_allocation` is capped at `total_amount` via `Math.min`.
- Snapshot values (`meal_plan_id`, `meal_plan_code`, `breakfast_pax`, `breakfast_rate_per_pax`,
  `breakfast_allocation`) are written to `reservations` at booking time.
- Reports aggregate: **Total Pendapatan Paket Kamar (Nett)** = `SUM(total_amount)`,
  **Alokasi Pendapatan Kamar (Nett)** = `SUM(total_amount - breakfast_allocation)`,
  **Alokasi Pendapatan Sarapan (Nett)** = `SUM(breakfast_allocation)`.

Schema additions shipped with v1.1.x (`supabase/migrations/0004_meal_plans.sql`):

- `public.meal_plans` (`property_id`, `code`, `name`, `includes_breakfast`,
  `breakfast_rate_per_pax`, `is_default`, `is_active`, unique `(property_id, code)`), RLS
  `meal_plans_select` / `meal_plans_write`, `set_updated_at` trigger, single-default index.
- Seed `RO` + `RB` for every existing property; `bootstrap_property` also creates both for new
  properties.
- `reservations.meal_plan_id`, `meal_plan_code` (default `'RO'`), `breakfast_pax` (default `0`),
  `breakfast_rate_per_pax` (default `0`), `breakfast_allocation` (default `0`).

### v1.2 — VHP Reservation Modal & Today Per-Tab Filters (Previous Release)

| # | Feature | Summary |
| --- | --- | --- |
| 10 | **VHP Reservation Modal** | One modal for walk-in and advance bookings. Desktop `>= 1024px`: 2-column, 4-block layout — **Informasi Tamu**, **Detail Menginap & Kamar**, **Tarif & Keuangan**, **Status & Catatan** — sized to the viewport with no excessive scrolling. Mobile `< 1024px`: the same blocks stacked in a single column inside a bottom sheet. |
| 11 | **Live GCF search** | The modal's top bar searches guests by **Nama / No. HP / No. KTP** with a ~350 ms debounce. Picking a match auto-fills title, name, phone, KTP, nationality and links `guest_id`; a blacklisted guest shows the red **BLACKLIST** banner with the stored reason. |
| 12 | **Anti-overlap room filter** | `Nomor Kamar` options are recomputed from `Check-In`, `Check-Out` and `Kategori Kamar`: `OUT_OF_ORDER` rooms and rooms holding an overlapping `CONFIRMED` / `IN_HOUSE` reservation are hidden. If nothing is left the modal shows **Fully Booked** and blocks saving. |
| 13 | **Unassigned advance booking** | `room_id` is optional. Advance bookings save as **Belum Ditentukan / Unassigned** and are assigned later; Today flags them with **Belum Ada Kamar**. |
| 14 | **Dual-action footer** | **Simpan Reservasi** saves `CONFIRMED` (room may be empty). **Simpan & Check-In ⚡** is enabled only when `check_in` is today and a `CLEAN` room is selected: it creates the reservation as `IN_HOUSE`, posts the room charge plus the optional deposit, sets the room `OCCUPIED`, and redirects to `/reservations/[id]`. KTP stays optional. |
| 15 | **Today per-tab date filters** | `Arrivals`, `In-House` and `Departures` each keep an independent date filter (default: today) with `<` / **Hari Ini** / `>` controls, a date picker, and the search box. Arrivals adds **Semua Mendatang** to list every future advance booking. The server loads reservations for the selected tab date instead of hard-coding today. |
| 16 | **Operational badges** | Arrivals: a `SIX_PM_RELEASE` `CONFIRMED` booking with `check_in <= today` after 18:00 in the property timezone shows **Lewat 18:00** with a one-click **Rilis Kamar**. `room_id = null` shows **Belum Ada Kamar**. `IN_HOUSE` cards without `guest.id_number` show **KTP belum diisi**. |
| 17 | **EDC payment method** | `public.payment_method` gains `'EDC'` (card terminal). The deposit selector offers **Cash / QRIS / Transfer / EDC**, and the folio payment sheet exposes EDC as well. |

Schema additions shipped with v1.2 (`supabase/migrations/0005_reservation_modal_vhp.sql`):

- `guests.title` (`'Mr.'` | `'Mrs.'` | `'Ms.'`, default `'Mr.'`) and `guests.nationality`
  (ISO 3166-1 alpha-3, default `'INA'`), each with a check constraint.
- `reservations.guarantee_type` (`'GUARANTEED'` | `'SIX_PM_RELEASE'` | `'TENTATIVE'`,
  default `'GUARANTEED'`) and `reservations.segment`
  (`'WALK_IN'` | `'CORPORATE'` | `'OTA'` | `'VIP'`, default `'WALK_IN'`).
- `reservations.room_id` nullable for unassigned advance bookings, plus
  `reservations_room_window_idx (property_id, room_id, check_in, check_out)` for the
  anti-overlap filter.
- `payment_method` enum gains `'EDC'`.

#### VHP reservation modal — rules

```
available(room) =
      room.room_type_id = selected_category
  and room.status <> 'OUT_OF_ORDER'
  and not exists reservation r
        where r.room_id = room.id
          and r.status in ('CONFIRMED', 'IN_HOUSE')
          and r.check_in < selected_check_out
          and selected_check_in < r.check_out
```

- Available rooms are ordered `CLEAN → CLEANING → DIRTY → OCCUPIED`, then by room number, and the
  first one is preselected. An `OCCUPIED` room whose guest checks out before the selected check-in
  stays bookable (same-day turnover); it is simply not eligible for immediate check-in.
- `Fully Booked` is shown when the category has no room for the selected dates; both footer actions
  are disabled so the desk cannot oversell by accident.
- **Simpan Reservasi** writes `status = 'CONFIRMED'`, `room_id = null` when Unassigned.
- **Simpan & Check-In ⚡** requires `check_in = today` (property timezone) and a `CLEAN` room; the
  server re-validates dates, room state and overlap before writing.
- The deposit payment records the chosen method (`CASH` / `QRIS` / `TRANSFER` / `EDC`) so the shift
  blind count sees it; `reservations.deposit_amount` keeps the booking-time snapshot.
- `segment` drives `source`: `OTA` → `source = 'OTA'` (OTA name required), every other segment →
  `source = 'WALK_IN'`. Segment replaces the old Walk-in / Direct WA / OTA source picker.

#### Today per-tab filters — rules

- **Arrivals** shows `CONFIRMED` bookings with `check_in <= selected date` so yesterday's no-show
  never disappears; **Semua Mendatang** switches the list to `check_in >= date` (all future
  bookings, sorted by arrival).
- **In-House** shows `IN_HOUSE` bookings with `check_in <= date < check_out`.
- **Departures** shows `IN_HOUSE` bookings with `check_out <= date`, keeping overdue departures
  visible.
- Tab state lives in the URL (`?tab=…&arrival=…&inhouse=…&departure=…&upcoming=1`) and is resolved on
  the server, so the data always matches the selected date.
- **Lewat 18:00** requires `guarantee_type = 'SIX_PM_RELEASE'`, `status = 'CONFIRMED'`,
  `check_in <= today` and a property-local clock at or past 18:00.
- **Rilis Kamar** re-checks the same four conditions server-side and sets `status = 'CANCELLED'`.
- **Belum Ada Kamar** = `room_id IS NULL` on a `CONFIRMED` booking; **KTP belum diisi** =
  `IN_HOUSE` with an empty `guest.id_number`.

### v1.3 — Night Audit Engine & Business Date (Previous Release)

Release v1.3 replaces wall-clock accounting with an explicit **hotel business date** and moves room
revenue from booking-time pre-posting to **night-by-night posting during Night Audit**.

| # | Feature | Summary |
| --- | --- | --- |
| 18 | **Business Date architecture** | `properties.current_business_date` is the single hotel day used by every posting, filter, and report. It advances only when Night Audit closes the day. The app header shows a **`Buku: DD MMM YYYY`** badge; it turns amber when the wall-clock date in the property timezone is ahead of the business date, reminding staff to run Night Audit. |
| 19 | **Night Audit custom permission** | New permission key `night_audit` (**Jalankan Night Audit / Tutup Hari**) appears in Settings → Roles & Permissions. Owners can toggle it per custom role. Owner, Front Office, and Finance defaults include it. Finance/Owner can still view the Night Audit tab read-only without the action permission. |
| 20 | **No early room posting** | Creating a reservation or checking in no longer posts the full-stay room charge. Only the upfront **Deposit** is recorded in `payments`, stamped with `business_date = current_business_date`. Room revenue is recognised one night at a time. |
| 21 | **Nightly room charge auto-posting** | Night Audit posts exactly one `folio_charges` row per in-house reservation per business date (`is_room_night_charge = true`, `folio_window = 'A'`). The guest folio keeps one unified line, e.g. `Room charge 1 night(s) — RB (2 pax)`; VHP breakfast allocation stays internal and feeds the Manager Flash Report. |
| 22 | **Double-posting guarantee** | Unique partial index `(reservation_id, business_date) WHERE is_room_night_charge = TRUE` makes a second room-night posting for the same stay and date impossible, even under concurrent requests. |
| 23 | **Extend / early check-out** | Changing `check_out` only recalculates the stay and future nights. Already-posted nights are untouched; future nights are added or removed from what Night Audit will post. No void, no double posting. |
| 24 | **Same-day check-out** | On `/reservations/[id]`, an in-house guest with zero room-night rows sees a one-click **Posting 1 Malam & Check-Out** prompt. It posts one night (`business_date = current_business_date`) and completes check-out only when the folio balance is zero. |
| 25 | **Pre-Audit Checklist** | Finance → **Night Audit** tab shows four green/red checks: Pending Check-Out, Pending Arrival (1-click Check-In / No-Show), Tarif Rp 0 without a compliment note, and Kamar Belum Ditentukan. |
| 26 | **Manager Flash Report** | Night Audit snapshots Occupancy %, ARR, RevPAR, Room Revenue Nett, Breakfast Revenue Nett, and Cashier Summary (Cash / QRIS / Transfer / EDC) into `night_audits`. Staff can **Salin Ringkasan WA** (clipboard + toast) or **Export PDF** (print-optimised `@media print` view) from desktop and mobile. |
| 27 | **Business-date posting lock** | Postings lock when `business_date < properties.current_business_date` (or the payment belongs to a `VERIFIED` shift), not at wall-clock midnight. The insert trigger auto-stamps `NEW.business_date := current_business_date`. |

Schema additions shipped with v1.3 (`supabase/migrations/0006_night_audit_business_date.sql`):

- `properties.current_business_date` (date, default property-local today).
- `folio_charges.business_date`, `folio_charges.is_room_night_charge` (default `false`), and the
  unique partial index `folio_charges_room_night_unique_idx`.
- `payments.business_date`.
- `public.night_audits` with `UNIQUE (property_id, business_date)`, RLS select/insert guarded by
  `has_permission('night_audit')`, and `run_night_audit()` as a `SECURITY DEFINER` RPC.
- `bootstrap_property()` seeds `night_audit` into Owner / Front Office / Finance and backfills
  existing roles.

#### Night Audit — exact run sequence

```
run_night_audit()  [requires night_audit permission]
  1. lock properties row FOR UPDATE; read current_business_date
  2. reject if night_audits already has (property_id, current_business_date)
  3. INSERT one room night charge for every IN_HOUSE reservation without one for that date
       amount        = room_total / nights
       tax_amount    = (service_charge + pb1) / nights
       folio_window  = 'A'
       business_date = current_business_date
  4. mark leftover CONFIRMED arrivals with check_in <= current_business_date as NO_SHOW
  5. snapshot occupancy, ARR, RevPAR, room/breakfast nett, cashier summary
  6. INSERT night_audits(property_id, current_business_date, ...)
  7. UPDATE properties SET current_business_date = current_business_date + 1
```

After step 7 the posting trigger rejects every insert/update/delete whose `business_date` is the
closed day, so late edits cannot reopen a closed ledger.

### v1.4 — Expanded Market Segments, 6-Tab Settings, Segment Analytics & 7-Day Forecast (Previous Release)

Release v1.4 expands the market-segment model to seven segments, reorganises Settings into six
operational tabs, adds a per-segment revenue summary to Reports, and adds a 7-day room-type forecast
with Friday/Saturday weekend highlighting and 1-click quick booking.

| # | Feature | Summary |
| --- | --- | --- |
| 28 | **Seven market segments** | `reservations.segment` accepts `WALK_IN`, `INDIVIDUAL`, `CORPORATE`, `GOVERNMENT`, `OTA`, `TRAVEL_AGENT`, and `VIP`. The segment control uses clear Indonesian labels: **Walk-In (Tamu Langsung)**, **Individual (FIT Direct WA/Telp)**, **Corporate (Perusahaan Swasta)**, **Government (Pemerintah/BUMN)**, **OTA (Online Travel Agent)**, **Travel Agent (Biro Wisata)**, **VIP / Complimentary**. |
| 29 | **Property segment configuration** | `properties.active_segments` (JSONB array) and `properties.default_segment` decide which segments appear in the Reservation Modal. The modal shows only active segments and pre-selects the property default. `OTA` additionally reveals and requires **Nama OTA** (Traveloka, Agoda, Tiket.com, Booking.com, …). |
| 30 | **6-tab Settings** | `/settings` is reorganised into **Profil & Channel Manager**, **Segmen Pasar**, **Set Meal Plan**, **Pajak (PB1) & Service**, **Peran & Hak Akses**, and **Kamar & Kategori**. Mobile `< 1024px` uses horizontally scrollable pill tabs; desktop `>= 1024px` uses a sticky sidebar. |
| 31 | **Market segment revenue analytics** | `/reports` adds a **Ringkasan per Segmen Pasar** section with reservation count, room nights, total revenue (Nett), and share (%) for the selected date range. CSV exports include `segment` and `ota_name` columns plus the segment summary block. |
| 32 | **7-day room forecast** | `/rooms` gains a **Forecast (7 Hari)** tab beside **Denah Kamar**. It shows seven consecutive days from `current_business_date`, with `< 7 Hari`, **Hari Ini**, `7 Hari >`, and a date picker. **Friday (Jumat)** and **Saturday (Sabtu)** columns are highlighted with a subtle accent and a **Weekend** badge. |
| 33 | **Anti-overbooking availability** | The forecast counts availability by `room_type_id`, including **Unassigned** reservations (`room_id IS NULL`). Each cell shows the bold available count colour-coded green (≥ 3), amber (1–2), red (0 / Penuh) plus a `booked/sellable` subtitle. The **Total Hotel** row shows total available rooms and occupancy % per day. Clicking an available cell opens the Reservation Modal pre-filled with that date, the next day, and the clicked room type. |

Schema additions shipped with v1.4 (`supabase/migrations/0007_segments_and_forecast.sql`):

- `reservations_segment_check` allows all seven segment values (`segment` stays `TEXT` + `CHECK`;
  no `ALTER TYPE`).
- `properties.active_segments` (JSONB array, default all seven) and `properties.default_segment`
  (`TEXT`, default `'WALK_IN'`, guarded by `properties_default_segment_check`).
- `reservations_forecast_idx (property_id, room_type_id, status, check_in, check_out)` for the
  7-day forecast query.

#### Seven market segments

| Key | Label |
| --- | --- |
| `WALK_IN` | Walk-In (Tamu Langsung) |
| `INDIVIDUAL` | Individual (FIT Direct WA/Telp) |
| `CORPORATE` | Corporate (Perusahaan Swasta) |
| `GOVERNMENT` | Government (Pemerintah/BUMN) |
| `OTA` | OTA (Online Travel Agent) |
| `TRAVEL_AGENT` | Travel Agent (Biro Wisata) |
| `VIP` | VIP / Complimentary |

Reservation Modal rules:

- The segment picker renders only `property.active_segments`, in canonical order.
- The initial selection is `property.default_segment` (falling back to the first active segment).
- `segment = 'OTA'` requires `ota_name`; every other segment hides it. `source` remains `'OTA'` for
  OTA and `'WALK_IN'` otherwise.
- Existing front-office speed rules are unchanged: `id_number` (KTP) stays **optional** on both
  **Simpan Reservasi** and **Simpan & Check-In ⚡**, and `room_id` stays **optional (Unassigned)**
  for advance bookings.

#### Settings — six tabs

| Tab | Contents |
| --- | --- |
| **Profil & Channel Manager** | Property name, legal name, phone, email, address; timezone (read-only); read-only `current_business_date`; channel-manager `cm_api_key` with copy/regenerate. |
| **Segmen Pasar** | Toggle active/inactive for each of the seven segments and choose the property `default_segment`. At least one segment must stay active; the default is always active. |
| **Set Meal Plan** | Existing VHP Inclusive Split `RO` / `RB` management (create, edit, activate/deactivate, set default). |
| **Pajak (PB1) & Service** | PB1 %, Service Charge %, service-charge toggle, and Inclusive/Exclusive tax mode. |
| **Peran & Hak Akses** | Custom Role Permissions Builder (including `night_audit`) plus the staff/role roster. |
| **Kamar & Kategori** | Room types, physical rooms, and rate plans. |

#### 7-day forecast — exact availability formula

```
sellable(room_type) = total_rooms_in_type - ooo_rooms_in_type
booked(room_type, date) = COUNT reservations
    WHERE room_type_id = room_type
      AND status IN ('CONFIRMED', 'IN_HOUSE')
      AND check_in <= date AND check_out > date
available(room_type, date) = max(0, sellable - booked)

occupancy(room_type, date) = sellable > 0 ? booked / sellable × 100 : 0
```

- The count is by `room_type_id`, so an **Unassigned** reservation still consumes availability.
- `OUT_OF_ORDER` rooms are removed from `sellable`, never from `booked`.
- The forecast window starts at `current_business_date` and always shows seven consecutive dates.
- **Weekend highlight** = Friday (`weekday = 5`) and Saturday (`weekday = 6`).
- Clicking a cell with `available > 0` opens the Reservation Modal with
  `check_in = clickedDate`, `check_out = clickedDate + 1 day`, and `room_type_id = clickedRoomType`.

#### Market segment analytics — calculation

For reservations overlapping the selected range:

```
room_nights = nights inside [from, to]
revenue_nett = total_amount × (room_nights / reservation.nights)
share(%)     = segment_revenue / total_segment_revenue × 100
```

- Grouped by `reservations.segment`; the table is sorted by revenue descending.
- Revenue is Nett (the VHP package total, breakfast allocation already carved out internally).
- CSV adds `segment` and `ota_name` to reservation tables and appends a **Market Segment Summary**
  block (`Segment`, `Reservations`, `Room nights`, `Revenue (Nett)`, `Share (%)`).

### v1.5 — Upgraded Shift Handover (Current Release)

Release v1.5 separates the cashier's **petty cash float** from the **Finance cash drop**, adds a
blind-count denomination calculator (including Rp 500 notes and coins), auto-detects the shift type
from the property timezone, and produces a WhatsApp-ready handover summary.

| # | Feature | Summary |
| --- | --- | --- |
| 34 | **Petty Cash Float vs Finance Cash Drop** | `shifts.cash_float` is the physical change money left in the drawer and is **not** deposited to Finance. `shifts.cash_drop` is the sealed envelope handed to Finance: `max(0, actual_cash - cash_float)`. The two amounts are shown separately on the close-shift modal, the shift card, and the WhatsApp summary. |
| 35 | **Blind Count Denomination Calculator** | The **Tutup Shift** modal counts `100000`, `50000`, `20000`, `10000`, `5000`, `2000`, `1000`, and `500` notes plus one **Uang Koin / Receh Lainnya** input. Each row shows `nominal × qty = subtotal`; the live box calculates **Total Fisik Uang di Laci**, subtracts **Modal Kasir (Petty Cash)**, and shows **AMPLOP SETORAN KE FINANCE**. The system cash sales and expected cash stay hidden until the cashier submits. |
| 36 | **Auto-Detect Shift Type** | **Buka Shift Kasir** pre-selects `MORNING` (`06:00–14:59`), `AFTERNOON` (`15:00–22:59`), or `NIGHT` (`23:00–05:59`) from the property timezone. Cashiers can override with `LONG_SHIFT`. The modal shows the active staff name and the read-only `current_business_date` (Tanggal Buku). |
| 37 | **WhatsApp Shift Handover Summary** | Closed shifts expose **Salin Ringkasan WA**. The clipboard text contains the property name, Tanggal Buku, shift, cashier, Modal Laci (Petty Cash), Total Fisik di Laci, AMPLOP SETORAN FINANCE, Penjualan Tunai Sistem, variance status (`Rp 0 (PAS / BALANCED)` or `+/- Rp X`), QRIS / Transfer / EDC, **TOTAL REVENUE SHIFT**, and the Finance verification status. |

Schema additions shipped with v1.5 (`supabase/migrations/0008_shift_handover_v2.sql`):

- `shifts.shift_type` (`TEXT NOT NULL DEFAULT 'MORNING'`, `CHECK` in
  `MORNING`, `AFTERNOON`, `NIGHT`, `LONG_SHIFT`).
- `shifts.business_date` (`DATE`), backfilled from `opened_at` in the property timezone.
- `shifts.cash_float` and `shifts.cash_drop` (`NUMERIC(12,2) NOT NULL DEFAULT 0`, `CHECK >= 0`).
- `shifts.expected_qris`, `shifts.expected_transfer`, `shifts.expected_edc`
  (`NUMERIC(12,2) NOT NULL DEFAULT 0`).
- `shifts.denominations` (`JSONB NOT NULL DEFAULT '{}'`) holding the counted notes, coins, and total.
- `shifts_property_business_date_idx (property_id, business_date DESC)`.

#### Petty cash float vs cash drop — exact calculation

```
cash_float      = Modal Kasir / Petty Cash Float entered when opening the shift
actual_cash     = Σ(nominal × qty) for 100000…500 + Uang Koin / Receh Lainnya
cash_drop       = max(0, actual_cash - cash_float)
cash_sales      = Σ payments.amount WHERE shift_id = shift AND method = 'CASH'
expected_cash   = cash_float + cash_sales
variance        = actual_cash - expected_cash
expected_qris   = Σ payments.amount WHERE shift_id = shift AND method = 'QRIS'
expected_transfer = Σ payments.amount WHERE shift_id = shift AND method = 'TRANSFER'
expected_edc    = Σ payments.amount WHERE shift_id = shift AND method = 'EDC'
total_revenue   = cash_sales + expected_qris + expected_transfer + expected_edc
```

- **Blind Count is preserved**: the close-shift modal never renders `expected_cash` or `cash_sales`
  before the cashier submits. The cashier only sees the physical count, petty cash, and cash drop.
- If `actual_cash < cash_float`, the modal shows a red warning, the cash drop is `Rp 0`, and the
  shortfall is recorded in `variance`.
- On submit the shift becomes `PENDING_VERIFICATION` with `actual_cash`, `cash_drop`,
  `expected_cash`, `variance`, the three non-cash totals, and the `denominations` JSONB snapshot.
- Finance / Owner **Verifikasi & Catat Audit** still moves `PENDING_VERIFICATION` → `VERIFIED`, so
  verified shifts remain protected by the Posting Date Lock.

#### Auto-detect shift type — mapping

| Property-local time | `shift_type` | Label |
| --- | --- | --- |
| `06:00–14:59` | `MORNING` | Shift Pagi |
| `15:00–22:59` | `AFTERNOON` | Shift Siang/Sore |
| `23:00–05:59` | `NIGHT` | Shift Malam / Night Audit |
| Manual override | `LONG_SHIFT` | Long Shift |

#### WhatsApp handover summary — required fields

The copied text always contains: Property name, `Tanggal Buku`, `Shift`, `Kasir`,
`Modal Laci (Petty Cash)`, `Total Fisik di Laci`, `AMPLOP SETORAN FINANCE`,
`Penjualan Tunai Sistem`, `Status Selisih (Variance)` (`Rp 0 (PAS / BALANCED)` or `+/- Rp X`),
`QRIS`, `Transfer`, `EDC`, `TOTAL REVENUE SHIFT`, and the shift status
(`PENDING VERIFICATION` or `VERIFIED`).

---

## 2. Roles & Permissions

| Role | Default modules | Key actions |
| --- | --- | --- |
| **Owner** (`is_system_owner`) | today, rooms, finance, reports, settings | Everything, including Force Check-Out, blacklist, settings.manage, finance.verify, night_audit. |
| **Front Office** | today, rooms, finance, reports | Check-in/out, folio cashiering, add-on posting, split-bill move, booking, night_audit. |
| **Housekeeping** | today, rooms | Start/finish cleaning, report OOO. |
| **Finance** | finance, reports | Shift verification, OTA settlement, Tagihan Gantung settlement, night_audit. |
| **Custom roles** | configurable | Permission checklist (`fo.actions`, `hk.actions`, `finance.verify`, `settings.manage`, `reports.export`, `night_audit`). |

Force Check-Out and blacklist management require `is_system_owner` **or** `settings.manage`.
Split-bill move requires `fo.actions`. Hanging-bill settlement requires `finance`,
`finance.verify`, or Owner.

`night_audit` (**Jalankan Night Audit / Tutup Hari**) gates the execute button and the
`run_night_audit()` RPC. Users who can open Finance but lack `night_audit` see the Night Audit tab
read-only: checklist, latest report, WA copy, and PDF export remain available, but the close-day
button does not run. Check-in and No-Show from the Pre-Audit Checklist accept `fo.actions` or
`night_audit`.

---

## 3. End-to-End Operational Flow & Feature Relationships

```
guests ──▶ reservations ──▶ folio_charges (Folio A/B) ──┐
   │            │                                        ├──▶ balance check ──▶ CHECK_OUT lock
   │            └──▶ payments (Folio A/B) ───────────────┘          │
   │                                                               ├── balance = 0 ──▶ CHECKED_OUT ──▶ rooms.DIRTY ──▶ Housekeeping
   │                                                               └── balance > 0 ──▶ Force Check-Out ──▶ Tagihan Gantung ──▶ Finance settlement
   │
   ├──▶ is_blacklisted ──▶ warning at booking
   └──▶ stay history ──▶ double-input check (reuse guest_id)

shifts ──▶ payments.shift_id ──▶ VERIFIED shift ──▶ posting date lock
ota_receivables ◀── OTA_COLLECT payment ──▶ Finance settlement
properties.current_business_date ──▶ folio_charges.business_date / payments.business_date
current_business_date ──▶ Night Audit ──▶ room night charges ──▶ night_audits ──▶ +1 day
```

### 3.1 Guest identity (double input check)

1. Receptionist types name, phone, or ID number in New Booking / Walk-In.
2. Debounced search queries `public.guests` scoped to the property.
3. Matching rows show stay count and, if `is_blacklisted`, the red BLACKLIST badge and reason.
4. Selecting a match fills the form and submits its `guest_id`, so the reservation links to the
   existing guest instead of creating a duplicate row.
5. If no match is chosen, `createBooking` still de-duplicates by phone and ID number before inserting.

### 3.2 Reservation → folio (split bill)

1. A booking creates the `ROOM` charge in **Folio A** and an optional deposit payment.
2. Add-on charges default to **Folio B** (pribadi) and can be posted to either window.
3. Payments are recorded against a chosen window.
4. Each window computes its own subtotal, credits, and remaining balance; the folio header shows
   `Folio A balance`, `Folio B balance`, and `Total Sisa = A + B`.
5. Any charge can be moved A↔B with `Pindah ke Folio B` / `Pindah ke Folio A` while the posting is
   not locked.

### 3.3 Check-out lock → Tagihan Gantung → housekeeping

1. Standard check-out calculates `total = Folio A balance + Folio B balance`.
2. If `total > 0`, the Check-Out button is disabled and the UI shows
   `Sisa tagihan Rp X belum lunas`.
3. Owner / `settings.manage` may use **Force Check-Out (Tagihan Gantung)** with a mandatory reason.
4. On confirm: reservation status → `CHECKED_OUT`, `force_checkout_reason` /
   `force_checked_out_by` / `force_checked_out_at` saved, room → `DIRTY`.
5. The reservation leaves Today's active Departures and enters the Housekeeping queue.
6. Finance → **Tagihan Gantung** lists every `CHECKED_OUT` reservation with remaining balance > 0,
   showing the reason and a **Catat Pembayaran** action (partial or full).
7. Once fully settled, the hanging bill disappears from the list; the folio keeps the audit trail.

### 3.4 Shift handover → posting date lock

1. Cash payments link to the active shift (`shifts.status = 'OPEN'`).
2. Opening the shift saves `shift_type` (auto-detected, editable to `LONG_SHIFT`),
   `business_date = properties.current_business_date`, and `cash_float` (petty cash float left in
   the drawer).
3. Closing the shift runs a blind physical count of the denominations plus coins. The cashier sees
   `actual_cash`, `cash_float`, and `cash_drop`, but never the system `cash_sales` or `expected_cash`
   before submitting.
4. On submit the shift records `actual_cash`, `cash_drop = max(0, actual_cash - cash_float)`,
   `expected_cash = cash_float + cash_sales`, `variance`, `expected_qris`, `expected_transfer`,
   `expected_edc`, and the `denominations` JSONB snapshot → `PENDING_VERIFICATION`.
5. Finance verifies → `VERIFIED`.
6. `posting_is_locked()` marks a posting locked when its business date (property timezone) is
   earlier than today, or when a payment belongs to a `VERIFIED` shift.
7. `enforce_posting_date_lock()` raises `POSTING_DATE_LOCKED` for update / delete of locked rows.
8. The UI shows a lock icon and hides move / edit actions for locked charges and payments, and
   surfaces `POSTING_DATE_LOCKED` gracefully if a request still hits the trigger.

### 3.5 Meal plan → booking → VHP split → reports

```
meal_plans (RO / RB) ──▶ New Booking / Walk-In meal plan selector
                              │
                              ├── breakfast_pax = adults (children excluded)
                              ├── breakfast_allocation = min(total_amount, rate × adults × nights)
                              └── snapshot on reservations (never mutated by later edits)
                                        │
                                        ├──▶ Guest Folio: 1 unified room charge line
                                        ├──▶ Today: RB • X Pax badge + Daftar Sarapan Hari Ini
                                        └──▶ Reports: total package = room allocation + breakfast allocation
```

1. Owner / `settings.manage` maintains meal plans in Settings → **Set Meal Plan**.
2. The New Booking / Walk-In modal defaults to the property's default meal plan (`RO`) and lets
   staff pick another active plan in a selector separate from Rate Plan.
3. On save, `createBooking` re-reads the meal plan from the database (never trusting the client),
   computes the Nett split, and snapshots it on the reservation.
4. The guest folio shows a single room charge line with the package code and pax; allocation cost
   stays internal.
5. Today surfaces the breakfast list for Front Office / Kitchen; Reports exposes the Nett split.

### 3.6 OTA receivables

1. An `OTA_COLLECT` payment records a credit on the folio and creates/updates
   `ota_receivables` (`UNSETTLED`).
2. Finance settles the receivable with a bank reference → `SETTLED`.
3. Reporting (Receivables module) reconciles unsettled vs settled amounts.

### 3.7 VHP reservation modal → reservation → check-in

```
GCF search ──▶ guest_id (auto-fill + blacklist warning)
      │
      ├── Segmen / Status Jaminan / Kategori Kamar
      ├── Anti-overlap filter ──▶ available rooms (or Fully Booked)
      │
      ├── Simpan Reservasi ──────▶ CONFIRMED (room_id may be null / Unassigned)
      └── Simpan & Check-In ⚡ ──▶ IN_HOUSE + room charge + deposit + rooms.OCCUPIED ──▶ /reservations/[id]
```

1. Receptionist searches the guest by name, phone, or KTP; picking a match reuses the existing
   `guest_id` and fills the identity fields.
2. Choosing category and dates recomputes the room list; rooms that are `OUT_OF_ORDER` or hold an
   overlapping `CONFIRMED`/`IN_HOUSE` stay are removed, and `Fully Booked` appears when the list is
   empty.
3. **Simpan Reservasi** stores a `CONFIRMED` reservation (room optional) and posts the room charge.
4. **Simpan & Check-In ⚡** runs the same write as `IN_HOUSE`, stamps `checked_in_at`, posts the room
   charge and the optional deposit with the selected method, flips the room to `OCCUPIED`, and opens
   the folio. KTP may still be captured later from the folio.

### 3.8 Business date → Night Audit → Manager Flash Report

1. Every posting action reads `properties.current_business_date` and writes it to
   `folio_charges.business_date` or `payments.business_date`. The database trigger also stamps it on
   insert, so a stale browser tab cannot post into a closed day.
2. Staff open Finance → **Night Audit**. The Pre-Audit Checklist surfaces pending departures,
   pending arrivals, zero-rate stays, and unassigned arrivals.
3. Staff fix the checklist, then press **Jalankan Night Audit — Tutup Buku [Tanggal]**.
4. `run_night_audit()` posts one room night per in-house stay, marks leftover arrivals as no-show,
   snapshots the Manager Flash Report, and advances `current_business_date` by one day.
5. The just-closed date is now immutable: the posting trigger rejects any later write whose
   `business_date` is earlier than the new business date.
6. Staff share the result with **Salin Ringkasan WA** or **Export PDF**. Past audits stay available
   in the history list.

Same-day check-out before Night Audit: the folio shows **Posting 1 Malam & Check-Out**, which posts
the current night once and completes check-out when the balance is zero. Extending or shortening a
stay only changes future nights; posted nights are never voided or duplicated.

### 3.9 6 PM release → room back on sale

1. A `SIX_PM_RELEASE` reservation that has not arrived shows **Lewat 18:00** on the Arrivals tab once
   the property clock passes 18:00 and `check_in <= today`.
2. **Rilis Kamar** re-validates the guarantee type, status, arrival date and clock server-side, then
   sets `status = 'CANCELLED'`.
3. The room disappears from the anti-overlap filter and returns to the sellable pool; the folio keeps
   the audit trail.

---

## 4. Functional Requirements (v1.1)

### 4.1 Guest Double Input Check & Blacklist

- Live search must be debounced (~350ms) and only run from 2 characters.
- Match row must show name, phone, ID number, stay count badge, and BLACKLIST badge + reason.
- Selecting a match must populate name, phone, email, ID number, and hidden `guest_id`.
- Blacklist toggle is available on the Guest Folio for Owner / `settings.manage`; enabling requires
  a reason; disabling clears the reason.

### 4.2 Split Bill (Folio A / Folio B)

- Two tabs/sections: **Folio A (Utama / Kamar & Sponsor)** and **Folio B (Pribadi / Add-on)**.
- Each tab shows its own subtotal, payment list, and remaining balance.
- One-click move per charge row, disabled when the posting is locked.
- New charge and payment sheets include a target-window selector.
- The top summary always shows both balances and the combined total.

### 4.3 Check-Out Lock, Force Check-Out, Posting Date Lock

- Standard Check-Out disabled while total balance > 0, with the exact warning
  `Sisa tagihan Rp X belum lunas`.
- Force Check-Out visible only for Owner / `settings.manage` and only when balance > 0.
- Mandatory `force_checkout_reason`; saves actor and timestamp; room → `DIRTY`.
- Finance **Tagihan Gantung** tab lists unpaid checked-out reservations with reason and
  **Catat Pembayaran** (partial or full, amount cannot exceed the outstanding balance).
- Locked charges/payments show a lock icon and no edit/delete/move controls.

### 4.4 Meal Plan & VHP Inclusive Split

- Settings → **Set Meal Plan** is separate from Rate Plans. Fields: code, name, includes-breakfast
  toggle, and breakfast allocation per pax per night in Rupiah, labelled
  **“Nett (sudah termasuk PB1 & Service)”**. Only one plan may be `is_default`.
- Owner / `settings.manage` can create, edit, activate/deactivate, and set the default. The default
  plan cannot be deactivated until another plan becomes default.
- New Booking / Walk-In shows Rate Plan (optional) and Meal Plan selectors; the meal plan defaults to
  `is_default`. `adults` is the only breakfast multiplier.
- `total_amount` never changes when the meal plan changes; `breakfast_allocation` is capped at the
  package total.
- Reservations snapshot `meal_plan_id`, `meal_plan_code`, `breakfast_pax`,
  `breakfast_rate_per_pax`, `breakfast_allocation` at booking time.
- Guest Folio shows exactly one room charge line, e.g. `Room charge 1 night(s) — RB (2 pax)`.
  Allocation and split cost must never appear on the folio, invoice, or WhatsApp receipt.
- Today shows a `RO` or `RB • X Pax` badge per card and a collapsible **Daftar Sarapan Hari Ini**
  panel for all `IN_HOUSE` reservations with `breakfast_pax > 0`, including the day's total pax.
- Reports → Revenue shows **Total Pendapatan Paket Kamar (Nett)**, **Alokasi Pendapatan Kamar
  (Nett)**, and **Alokasi Pendapatan Sarapan (Nett)**, and the CSV export includes
  `meal_plan_code`, `breakfast_pax`, `breakfast_allocation`.

### 4.5 VHP Reservation Modal & Today Per-Tab Filters (v1.2)

- **Modal layout** — desktop `>= 1024px` renders two columns with four numbered blocks (Informasi
  Tamu, Detail Menginap & Kamar, Tarif & Keuangan, Status & Catatan) and a sticky dual-action footer.
  Mobile `< 1024px` renders the same blocks in one stacked column inside a bottom sheet.
- **Block 1 (Informasi Tamu)** — `Title` (`Mr.`/`Mrs.`/`Ms.`), `Nama Lengkap`, `No. WA/Telepon`,
  `No. KTP/Paspor` (optional), `Kewarganegaraan` (default `INA`), `Segmen`
  (`Walk-In`/`Corporate`/`OTA/TA`/`VIP`).
- **Block 2 (Detail Menginap & Kamar)** — `Check-In`, `Check-Out`, auto-calculated `Nights`,
  `Kategori Kamar`, `Nomor Kamar` (optional, labelled **Belum Ditentukan / Unassigned**), `Dewasa`,
  `Rate Plan`, `Meal Plan` (`RO`/`RB`).
- **Block 3 (Tarif & Keuangan)** — overridable `Tarif / Malam`, `Nominal Deposit`, `Metode Bayar
  Deposit` (`Cash`, `QRIS`, `Transfer`, `EDC`), and a tax/meal-plan summary box.
- **Block 4 (Status & Catatan)** — `Status Jaminan` (`Guaranteed`, `6 PM Release`, `Tentative`) and
  `Catatan Khusus`.
- **Anti-overlap filter** — recomputed on every date/category change; `Fully Booked` blocks saving.
- **Dual action** — `Simpan Reservasi` (`CONFIRMED`, room optional) and `Simpan & Check-In ⚡`
  (today + `CLEAN` room only; `IN_HOUSE`, room charge, deposit, `OCCUPIED`, redirect to the folio).
- **Today tabs** — independent date filter per tab with `<` / `Hari Ini` / `>` and a date picker,
  plus the guest/booking-code search; Arrivals adds **Semua Mendatang**. Data for the selected date
  is fetched on the server.
- **Badges** — `Lewat 18:00` + `Rilis Kamar` (6 PM Release), `Belum Ada Kamar` (unassigned), and
  `KTP belum diisi` (in-house without ID number).

### 4.6 Night Audit & Business Date (v1.3)

- **Header badge** — every app screen shows `Buku: DD MMM YYYY` from
  `properties.current_business_date`. If the property-local wall-clock date is later, the badge turns
  amber and its tooltip tells staff to run Night Audit.
- **Posting stamps** — every new `folio_charges` and `payments` row stores
  `business_date = current_business_date`. Inserts with a missing value are stamped by trigger; inserts
  or edits into an earlier business date raise `POSTING_DATE_LOCKED`.
- **Booking and check-in** — no full-stay room charge is created. The optional deposit is written to
  `payments` with the current business date. The reservation keeps its rate, nights, tax, and VHP
  breakfast snapshot for later night-by-night posting.
- **Extend / early check-out** — `check_out` can be changed while the stay is active. The server
  recomputes `nights`, `room_total`, tax, and `breakfast_allocation`. Existing room-night charges are
  not touched; future nights follow the new date. A shorter stay simply stops posting after the new
  check-out date.
- **Same-day check-out** — if an `IN_HOUSE` guest has zero `is_room_night_charge` rows, the folio shows
  **Posting 1 Malam & Check-Out**. The action inserts one room-night charge for
  `current_business_date` (idempotent through the partial unique index) and only completes check-out
  when the remaining balance is zero. Otherwise it reports the outstanding balance and leaves the
  guest in-house.
- **Pre-Audit Checklist** — Finance → Night Audit renders four cards, each green when empty and red
  with a count when action is needed:
  1. **Pending Check-Out** — `IN_HOUSE` with `check_out <= current_business_date`; links to the folio.
  2. **Pending Arrival** — `CONFIRMED` with `check_in <= current_business_date`; 1-click **Check-In**
     or **Tandai No-Show**.
  3. **Tarif Rp 0** — `IN_HOUSE` with `rate_per_night = 0` and no compliment note.
  4. **Kamar Belum Ditentukan** — `CONFIRMED` arrivals on the business date with `room_id IS NULL`.
- **Execute Night Audit** — the button reads **Jalankan Night Audit — Tutup Buku [Tanggal]**. It is
  available only with `night_audit`, is blocked for a date already audited, and runs atomically:
  posts one room night per in-house stay, marks leftover arrivals no-show, writes the flash report,
  then advances the business date by one day.
- **Manager Flash Report** — shows Occupancy %, ARR, RevPAR, Room Revenue Nett, Breakfast Revenue
  Nett, and Cashier Summary (Cash / QRIS / Transfer / EDC), plus rooms posted and no-shows. The latest
  report and a history list stay on the tab.
- **Salin Ringkasan WA** — copies a plain WhatsApp-formatted summary (date, occupancy, ARR, RevPAR,
  room vs breakfast revenue, cashier breakdown) and confirms with a toast.
- **Export PDF** — opens the browser print dialog on a clean, print-only report (`@media print` hides
  the app chrome) so desktop and mobile staff can save a PDF.
- **Filters** — Today's per-tab default dates and the Walk-In / reservation modal `check_in` default
  to `current_business_date`, not the wall-clock date.

### 4.7 Expanded Segments, 6-Tab Settings, Segment Analytics & 7-Day Forecast (v1.4)

- **Seven segments** — `WALK_IN`, `INDIVIDUAL`, `CORPORATE`, `GOVERNMENT`, `OTA`, `TRAVEL_AGENT`,
  `VIP`, each with the label defined in the v1.4 roadmap table. The database keeps
  `reservations.segment` as `TEXT` guarded by `reservations_segment_check`; no enum migration.
- **Reservation Modal** — renders only `property.active_segments` and pre-selects
  `property.default_segment`. `OTA` shows a required **Nama OTA** field; other segments hide it.
  KTP (`id_number`) stays optional on both footer actions, and `room_id` stays optional
  (**Belum Ditentukan / Unassigned**) for advance bookings.
- **Settings — six tabs** — exactly six tabs in this order: **Profil & Channel Manager**,
  **Segmen Pasar**, **Set Meal Plan**, **Pajak (PB1) & Service**, **Peran & Hak Akses**,
  **Kamar & Kategori**. Mobile `< 1024px` renders horizontally scrollable pill tabs; desktop
  `>= 1024px` renders a sticky sidebar. Profil shows timezone and a read-only
  `current_business_date`; Segmen Pasar enforces at least one active segment and keeps the default
  active; Peran & Hak Akses keeps the permission checklist including `night_audit`.
- **Market segment analytics** — `/reports` renders **Ringkasan per Segmen Pasar** for the selected
  range with reservation count, room nights, revenue (Nett), and share (%). It is sorted by revenue
  descending and sums to 100% across segments.
- **CSV export** — reservation tables include `segment` and `ota_name`, and the export appends the
  Market Segment Summary block.
- **Forecast navigation** — `/rooms` → **Forecast (7 Hari)** always shows seven consecutive days
  starting from `current_business_date`, with `< 7 Hari`, **Hari Ini**, `7 Hari >`, and a date
  picker limited to today or later.
- **Weekend highlight** — Friday and Saturday columns use an accent background and a **Weekend**
  badge; Friday/Saturday are derived from the date in UTC, independent of the browser locale.
- **Availability grid** — sticky left room-type column on mobile horizontal scroll, full-width fit on
  desktop; each cell shows the bold available count (green `>= 3`, amber `1–2`, red `0 / Penuh`) and
  a `booked/sellable` subtitle; the **Total Hotel** row shows total available rooms and occupancy %
  per day.
- **Quick booking** — clicking a cell with `available > 0` opens the Reservation Modal pre-filled with
  `check_in = clickedDate`, `check_out = clickedDate + 1 day`, and `room_type_id = clickedRoomType`.
  Cells with zero availability are not clickable.

### 4.8 Upgraded Shift Handover (v1.5)

- **Buka Shift Kasir modal** — shows the active staff name and read-only `current_business_date`.
  Shift type is auto-selected from the property-local hour: `06:00–14:59` → `MORNING`,
  `15:00–22:59` → `AFTERNOON`, `23:00–05:59` → `NIGHT`. `LONG_SHIFT` is a manual override. The
  **Modal Kasir / Petty Cash Float (Rp)** input is saved as `cash_float` with the helper text
  *“Uang fisik kembalian di laci (TIDAK disetorkan ke Finance)”*.
- **Tutup Shift modal** — shift info header shows `Kasir`, `Shift Type`, and
  `Modal Kasir / Petty Cash`. Denomination rows exist for `100000`, `50000`, `20000`, `10000`,
  `5000`, `2000`, `1000`, and `500`, each showing `nominal × qty = subtotal`, plus one
  **Uang Koin / Receh Lainnya (Rp)** input.
- **Live calculation box** — `Total Fisik Uang di Laci` (`actual_cash`) is the sum of all
  denominations and coins. It subtracts `Modal Kasir (Petty Cash)` and displays
  `AMPLOP SETORAN KE FINANCE` (`cash_drop`). When `actual_cash < cash_float`, a red banner states
  that the cash drop is set to Rp 0 and the difference will be recorded.
- **Blind count** — the modal never renders `expected_cash` or `cash_sales` before submit. System
  totals are computed server-side from `public.payments` for the shift (`CASH`, `QRIS`, `TRANSFER`,
  `EDC`).
- **Shift card** — closed shifts show `Modal Laci`, `Fisik Laci`, `Setoran Finance`, and `Selisih
  Kas`, plus **Salin Ringkasan WA**.
- **WhatsApp summary** — copies property name, `Tanggal Buku`, `Shift`, `Kasir`, `Modal Laci (Petty
  Cash)`, `Total Fisik di Laci`, `AMPLOP SETORAN FINANCE`, `Penjualan Tunai Sistem`,
  `Status Selisih (Variance)`, `QRIS`, `Transfer`, `EDC`, `TOTAL REVENUE SHIFT`, and shift status.
- **Finance verification** — `PENDING_VERIFICATION` → `VERIFIED` remains the only path to a verified
  shift; verified shifts keep the Posting Date Lock.

---

## 5. Non-Functional Requirements

- **Responsive**: both mobile (`< 1024px`) and desktop (`>= 1024px`) layouts must remain clean and
  consistent with the existing design tokens.
- **Zero errors**: `npx tsc --noEmit`, `npm run lint`, and `npm run build` must pass.
- **Security**: all money and stock movements run through server actions with permission checks and
  Postgres RLS; the browser never holds the service role key.
- **Auditability**: force check-out, blacklist changes, split-bill moves, and locked postings retain
  actor, reason, and timestamps.
- **Demo mode**: without Supabase credentials the app runs on the seeded read-only dataset, including
  the v1.1, v1.1.x, v1.2, v1.3, v1.4, and v1.5 fields (titles, nationalities, guarantee types, all
  seven segments, property active/default segments, an unassigned advance booking, an overdue 6 PM
  release, business-date stamps, forecast blocks, a completed Night Audit history entry, shift types,
  petty cash floats, cash drops, non-cash shift totals, and denomination snapshots), so every screen
  can be reviewed without a backend.
- **Timezone correctness**: the 6 PM release badge and every "today" comparison use the property
  timezone (`properties.timezone`), never the browser clock or the server locale.

---

## 6. Data Model Touchpoints

| Table | v1.1 → v1.5 columns & behaviour |
| --- | --- |
| `properties` | v1.3 adds `current_business_date` (date, property-local today, not null). Advanced only by `run_night_audit()`. v1.4 adds `active_segments` (JSONB array, default all seven) and `default_segment` (`TEXT`, default `'WALK_IN'`, `properties_default_segment_check`). |
| `guests` | `is_blacklisted`, `blacklist_reason`, `notes`; indexes on name, phone, ID number, blacklist. v1.2 adds `title` (`'Mr.'`/`'Mrs.'`/`'Ms.'`) and `nationality` (alpha-3, default `'INA'`). |
| `folio_charges` | `folio_window` (`'A'`/`'B'`), posting-date lock trigger. v1.3 adds `business_date` (date) and `is_room_night_charge` (boolean, default false) with unique partial index `(reservation_id, business_date) WHERE is_room_night_charge = TRUE`. |
| `payments` | `folio_window` (`'A'`/`'B'`), posting-date lock trigger (also locks verified-shift rows). v1.3 adds `business_date` (date). |
| `night_audits` | v1.3 snapshot: `property_id`, `business_date`, `rooms_posted`, `no_shows_marked`, `total_available_rooms`, `occupied_rooms`, `occupancy_rate`, `room_revenue_nett`, `breakfast_revenue_nett`, `arr`, `revpar`, `cashier_summary` (JSONB), `created_by`, `created_at`; `UNIQUE (property_id, business_date)`; RLS select/insert guarded by `night_audit`. |
| `reservations` | `force_checkout_reason`, `force_checked_out_by`, `force_checked_out_at`; meal plan snapshot: `meal_plan_id`, `meal_plan_code`, `breakfast_pax`, `breakfast_rate_per_pax`, `breakfast_allocation`. v1.2 adds `guarantee_type`, `segment`, nullable `room_id`, and `reservations_room_window_idx (property_id, room_id, check_in, check_out)`. v1.4 widens `reservations_segment_check` to the seven segments and adds `reservations_forecast_idx (property_id, room_type_id, status, check_in, check_out)`. |
| `payments` (v1.2) | `method` accepts `EDC` in addition to `CASH`, `TRANSFER`, `QRIS`, `OTA_COLLECT`, `DEPOSIT`, `DEPOSIT_REFUND`. |
| `meal_plans` | `property_id`, `code`, `name`, `includes_breakfast`, `breakfast_rate_per_pax` (Nett), `is_default`, `is_active`; unique `(property_id, code)`, one default per property; RLS select/write. |
| `shifts` | Source of the verified-shift lock for payments. v1.5 adds `shift_type` (`TEXT`, default `'MORNING'`, `shifts_shift_type_check`), `business_date` (`DATE`, backfilled from `opened_at` in the property timezone), `cash_float` and `cash_drop` (`NUMERIC(12,2)`, `>= 0`), `expected_qris` / `expected_transfer` / `expected_edc` (`NUMERIC(12,2)`), and `denominations` (`JSONB`, default `'{}'`), plus `shifts_property_business_date_idx (property_id, business_date DESC)`. |
| `ota_receivables` | Unchanged; settled from Finance. |

---

## 7. Out of Scope for v1.5

- Automatic WhatsApp delivery through the WhatsApp Business API. v1.5 copies a formatted summary to
  the clipboard; the cashier still pastes and sends it.
- Coin-roll or bank-deposit reconciliation beyond the single **Uang Koin / Receh Lainnya** input.
- Multi-currency cash counting (IDR only).
- Group bookings and master bills.
- POS / NSG billing.
- Automatic 6 PM release (the release stays a manual, audited receptionist action).
- Scheduled / automatic Night Audit. v1.3 is a deliberate manual close-day action so staff can fix
  the Pre-Audit Checklist first.
- Multi-currency settlement (IDR only).
- Automatic yield management or rate recommendations derived from the segment analytics.
- Drag-and-drop room assignment or group blocks inside the 7-day forecast.
- Cross-property segment consolidation.
