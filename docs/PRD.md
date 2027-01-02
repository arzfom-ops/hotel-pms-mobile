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
| Cashier | Transparent Cash Shift Handover (`OPEN` → `PENDING_VERIFICATION` → `VERIFIED`) with a live system reference (petty cash, cash sales, expected drawer total). |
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
| 8 | **Today — Daftar Sarapan Hari Ini** | Today cards show a compact `RO` or `RB • X Pax` badge. A collapsible panel lists every guest entitled to breakfast this morning (`breakfast_pax > 0`, `status IN ('IN_HOUSE','CHECKED_OUT')`, `check_in < D <= check_out`) with room number, guest name, meal plan code, a status badge (**In-House** / **Departure** / **Checked-Out**), pax, and total breakfast pax today. Arrivals are excluded; checked-out departures stay listed until Night Audit. |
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
- `source` and `segment` are independent fields (v1.13.2): the **Sumber Booking** dropdown stores
  one of the eight standard sources (`WALK_IN` by default) and **Segmen Pasar** stores who the guest
  is. Choosing `OTA` in the source pre-selects the `OTA` segment and reveals the required
  **Nama OTA**; another source clears `ota_name`.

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
       unit_price    = reservation_night_rate(reservation, current_business_date)   -- v1.14.3
       share         = unit_price / coalesce(room_rate, room_total / nights)
       amount        = round((room_total / nights) × share, 2)
       tax_amount    = round(((service_charge + pb1) / nights) × share, 2)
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
| 31 | **Market segment revenue analytics** | `/reports` adds a **Ringkasan per Segmen Pasar** section with reservation count, room nights, total revenue (Nett), and share (%) for the selected date range. CSV exports include `segment` and `ota_name` columns plus the segment summary block. *(v1.10.4: commercial tabs only — Occupancy, Revenue, OTA Receivables, Tax; the Housekeeping tab is operational and hides it.)* |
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
- `source = 'OTA'` requires `ota_name`; every other source hides and clears it. The segment stays a
  free choice after the source is picked (v1.13.2 removed the old "segment drives source" rule).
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

### v1.5 — Upgraded Shift Handover (Previous Release)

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

- **Blind Count rule (v1.5 – v1.9.1, superseded by v1.9.2)**: the close-shift modal never rendered
  `expected_cash` or `cash_sales` before the cashier submitted. Release v1.9.2 replaces that rule
  with the transparent **Acuan Sistem Shift Ini** card; the money formulas above are unchanged.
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

### v1.6 — Guest Invoice, Payment/DP Receipt, WhatsApp Confirmation & Add-On Catalog (Previous Release)

Release v1.6 closes the front-desk paperwork loop: a property-scoped add-on price list feeds the
folio quick-pick, the folio can print a guest invoice per folio window (or combined) with an optional
Pro-Forma / SPPD full-stay estimate, every payment row can print a Kwitansi, and reception can copy a
polite WhatsApp booking confirmation in one click.

| # | Feature | Summary |
| --- | --- | --- |
| 38 | **Add-On / Extra Charge Catalog** | Settings gains a seventh tab, **Katalog Add-On**, with full CRUD for `public.addon_items`: `Nama Item`, `Kategori` (`EXTRA_BED`, `FNB`, `LAUNDRY`, `OTHER`), `Harga Satuan (Rp)`, `Aturan Pajak` (`NETT` — Harga Pas, default; `FOLLOW_PROPERTY` — Ikuti PB1 & Service Properti), and an `Aktif / Nonaktif` toggle. Names are unique per property. |
| 39 | **Folio Add-On Quick-Pick** | **+ Tambah Tagihan** on `/reservations/[id]` shows a dropdown of active catalog items before the manual fields. Selecting an item auto-fills description, a safe `folio_charges.category` mapping (`EXTRA_BED`→`EXTRA_BED`, `FNB`→`FNB`, `LAUNDRY`→`LAUNDRY`, `OTHER`→`OTHER`), unit price and tax behaviour. **Input Manual (Custom)** remains available for incidental charges. The insert is still a normal `folio_charges` insert with `business_date = properties.current_business_date`, so `enforce_posting_date_lock` and Night Audit auto-posting are unchanged. |
| 40 | **Guest Invoice (Folio A / B / A+B)** | **Cetak / PDF Invoice** opens a print-ready document with scope **Folio A (Utama / Perusahaan)**, **Folio B (Pribadi)** or **Gabungan (Folio A + B)**. It shows the hotel letterhead from `properties` (name, legal name, address, phone/email), auto invoice number `INV-[code]-A`, `-B` or `-ALL`, `Tanggal Cetak` = `current_business_date`, guest, segment/notes, room, check-in/check-out, a Business Date / Description / Qty / Unit Price / Subtotal table, Service Charge + PB1 breakdown, Total Tagihan, Total Dibayar, Sisa Tagihan, and Kasir + Tamu signature blocks. |
| 41 | **Pro-Forma / SPPD Estimate** | The invoice modal has **“Sertakan Estimasi Malam Belum Terposting (Pro-Forma / SPPD)”**. When checked, the printed document adds one dashed pro-forma row for each unposted room night, priced at `reservations.total_amount / nights`, and shows Total Estimasi Full Stay + Estimasi Sisa. It is document-only: no `folio_charges` rows are inserted, nothing is written to the ledger, and Night Audit keeps posting the real nights. Folio B invoices disable the option because room nights live in Folio A. |
| 42 | **Kwitansi Pembayaran / DP** | Every row in the Folio **Pembayaran** history gains a compact print button. It opens a clean **Kwitansi Terima Uang** (or **Kwitansi Deposit** for `method = 'DEPOSIT'`) with hotel letterhead, receipt number `KWT-[code]-NNN`, payment date (`business_date`), guest name, booking code, room/category, amount, payment method, reference/notes, and a Kasir signature block. |
| 43 | **1-Click WhatsApp Booking Confirmation** | **Salin Konfirmasi WA** is available on `/reservations/[id]` and in the post-booking success card shown after **Simpan Reservasi**. It copies a polite Indonesian message containing property name, booking code, guarantee status (`Terkonfirmasi (Guaranteed)`, or for `SIX_PM_RELEASE`: *“Kamar ditahan hingga pukul 18:00 pada hari kedatangan”*), guest name, check-in 14:00 / check-out 12:00, nights, room category, meal plan (`RO`/`RB`), Total Estimasi, Deposit Diterima, Sisa Pembayaran saat Check-In, hotel address, and contact phone. Clipboard feedback changes the button to **Tersalin!**. |

Schema additions shipped with v1.6 (`supabase/migrations/0009_addon_catalog_and_invoicing.sql`):

- `public.addon_items` (`id`, `property_id`, `name`, `category`, `unit_price`, `tax_behavior`,
  `is_active`, `created_at`, `updated_at`), `UNIQUE (property_id, name)`,
  `addon_items_category_check` (`EXTRA_BED` | `FNB` | `LAUNDRY` | `OTHER`),
  `addon_items_tax_behavior_check` (`NETT` | `FOLLOW_PROPERTY`), and `unit_price >= 0`.
- `addon_items_property_active_idx (property_id, is_active)`.
- RLS: `SELECT` for authenticated staff in `current_property_id()`; `INSERT`, `UPDATE`, and
  `DELETE` require `has_permission('settings.manage')`.
- Grants to `postgres`, `anon`, `authenticated`, and `service_role`, plus the standard
  `set_updated_at` trigger and a seed of five common items per existing property.

#### Invoice & pro-forma — exact calculation

```
scope_charges   = folio_charges WHERE folio_window = scope        (or all windows for ALL)
scope_payments  = payments      WHERE folio_window = scope        (or all windows for ALL)
subtotal        = Σ scope_charges.amount
tax_total       = Σ scope_charges.tax_amount
charges_total   = Σ (scope_charges.amount + scope_charges.tax_amount)
payments_total  = Σ payments.amount, with DEPOSIT_REFUND subtracted
balance_due     = max(0, charges_total - payments_total)

proforma_allowed = include_proforma AND scope <> 'B'
posted_nights    = distinct business_date WHERE is_room_night_charge = TRUE
proforma_night   = reservation.total_amount / reservation.nights
proforma_rows    = each stay night whose date is not in posted_nights
proforma_total   = Σ proforma_night for proforma_rows
estimate_total   = charges_total + proforma_total
estimate_balance = max(0, estimate_total - payments_total)
```

Rules:

- Pro-forma rows are rendered only in the printed/preview document. They never touch
  `folio_charges`, so `enforce_posting_date_lock` is not bypassed and Night Audit remains the only
  writer of real room-night revenue.
- `NETT` catalog items post `tax_amount = 0`; `FOLLOW_PROPERTY` items use the same
  `addOnTax()` service-charge + PB1 formula as manual charges.
- The catalog is the source of truth for category and tax behaviour when an `addonItemId` is sent.
  Price and description stay editable so reception can apply a negotiated rate.
- Invoice and receipt documents are client-rendered and print via `@media print` with
  `Print → Save as PDF`, on both mobile and desktop.

### v1.7 — Room Move, State-Aware Edit Reservation, Rate Override Log & Change History (Previous Release)

Release v1.7 gives the front desk two audited correction paths on `/reservations/[id]`: move an
in-house guest to another physical room, and edit a reservation with rules that change by status.
Every rate override requires a written reason, and both room moves and edits appear in one
chronological **Riwayat Pindah Kamar & Perubahan** timeline.

| # | Feature | Summary |
| --- | --- | --- |
| 44 | **Pindah Kamar (Room Move)** | A **Pindah Kamar** button/modal is shown for `IN_HOUSE` reservations to staff with `fo.actions`. The target room list contains only `public.rooms.status = 'CLEAN'` (Vacant Clean) rooms with no overlapping `CONFIRMED` / `IN_HOUSE` reservation from `properties.current_business_date` through `reservations.check_out`. The old room's new status is chosen explicitly: **Vacant Dirty** (`DIRTY`, default), **Out of Order** (`OUT_OF_ORDER`, e.g. AC/plumbing) or **Vacant Clean** (`CLEAN`, guest moved without using the room). |
| 45 | **Rate Handling on Move** | When the target room type differs (or FO wants to adjust), the modal offers three actions: **Pertahankan Tarif Lama** (`KEEP_OLD` — free upgrade / compensation), **Gunakan Tarif Kamar Baru** (`USE_NEW` — target room type `base_rate`, paid upgrade/downgrade), **Tarif Custom (Override)** (`CUSTOM` — manual per-night rate). Any rate change recalculates `room_rate`, `room_total`, `service_charge`, `pb1`, `total_amount` and `breakfast_allocation` for unposted nights only; already-posted `folio_charges` are never updated. **Alasan Pindah Kamar** is mandatory. |
| 46 | **State-Aware Edit Reservation** | **Edit Reservasi** adapts to status. `CONFIRMED`: dates, room type, room (or Unassigned), meal plan & breakfast pax, rate, segment & conditional OTA name, guarantee, adults/children, notes, and quick guest profile edit. `IN_HOUSE`: check-out (extend / early check-out), rate for unposted nights, meal plan & pax, segment & OTA, adults/children, notes, and guest profile edit; `check_in` and `room_id` are read-only with a shortcut to **Pindah Kamar**. `CHECKED_OUT` / `CANCELLED` / `NO_SHOW`: schedule and money read-only, only `notes` editable. |
| 47 | **Rate Override Reason & Change History** | Any `room_rate` change requires **Alasan Perubahan Tarif** and is logged as `RATE_OVERRIDE`; other edits log as `EDIT_RESERVATION`. Each save stores a `{ field: { old, new } }` JSONB diff in `public.reservation_change_logs`. `/reservations/[id]` renders a compact **Riwayat Pindah Kamar & Perubahan** timeline from `room_moves` + `reservation_change_logs` with staff name, action badge, old → new values, reason, business date, and timestamp. |

Schema additions shipped with v1.7 (`supabase/migrations/0010_room_moves_and_edit_log.sql`):

- `public.room_moves`: `id`, `property_id`, `reservation_id`, `from_room_id`, `to_room_id`,
  `from_room_type_id`, `to_room_type_id`, `old_room_status` (`CLEAN` | `DIRTY` | `OUT_OF_ORDER`),
  `rate_action` (`KEEP_OLD` | `USE_NEW` | `CUSTOM`), `old_rate`, `new_rate`, `reason`,
  `business_date`, `moved_by`, `created_at`.
- `public.reservation_change_logs`: `id`, `property_id`, `reservation_id`, `action_type`
  (`EDIT_RESERVATION` | `RATE_OVERRIDE` | `ROOM_MOVE` | `GUEST_UPDATE`), `changes` JSONB,
  `reason`, `business_date`, `changed_by`, `created_at`.
- Both tables are append-only: RLS enables `SELECT` for `current_property_id()` and `INSERT`
  guarded by `has_permission('fo.actions')`; no `UPDATE` / `DELETE` policies exist.
  Grants: `SELECT, INSERT` to `postgres`, `anon`, `authenticated`, `service_role`.
- Indexes `(reservation_id, created_at DESC)` on both tables, plus property/date lookup indexes.
- `public.move_room(...)` RPC performs the reservation update, both room status changes, the
  `room_moves` row and the `reservation_change_logs` row in one transaction.

#### Room Move — exact rules

```
move_targets =
      rooms.status = 'CLEAN'
  and rooms.id <> reservation.room_id
  and not exists reservation r
        where r.room_id = rooms.id
          and r.id <> reservation.id
          and r.status in ('CONFIRMED', 'IN_HOUSE')
          and r.check_in < reservation.check_out
          and r.check_out > properties.current_business_date

new_rate =
      KEEP_OLD  -> reservation.room_rate
    | USE_NEW   -> room_types.base_rate of the target room
    | CUSTOM    -> FO input (must be > 0)

breakdown      = computeCharges(new_rate, reservation.nights, property tax config)
breakfast_alloc= min(breakdown.total, breakfast_rate_per_pax * breakfast_pax * nights)
```

- The move updates `reservations.room_id`, `room_type_id`, and the financial columns only. It does
  **not** insert, update, or delete `folio_charges`. Night Audit continues to post remaining nights
  from the reservation totals, so a rate change only affects nights that are not yet posted.
- New room becomes `OCCUPIED`; old room becomes the selected `DIRTY`, `OUT_OF_ORDER` (with
  `ooo_reason = reason`) or `CLEAN`. The RPC stamps `business_date = current_business_date` and
  `moved_by = auth.uid()`.

#### State-aware edit — field matrix

| Status | Editable | Locked |
| --- | --- | --- |
| `CONFIRMED` | `check_in`, `check_out`, `room_type_id`, `room_id` (or Unassigned), `meal_plan_code`, `breakfast_pax`, `room_rate`, `segment`, `ota_name` (when OTA), `guarantee_type`, `adults`, `children`, `notes`, guest `full_name` / `phone` / `id_number` / `nationality` | — |
| `IN_HOUSE` | `check_out` (extend / early), `room_rate` (unposted nights), `meal_plan_code`, `breakfast_pax`, `segment`, `ota_name`, `adults`, `children`, `notes`, guest profile | `check_in`, `room_id` (read-only, use **Pindah Kamar**) |
| `CHECKED_OUT` / `CANCELLED` / `NO_SHOW` | `notes` only | All schedule and financial fields |

#### Anti-overbooking & extend validation

```
availability(room_type, new_check_in, new_check_out) =
      count(rooms WHERE room_type_id = room_type AND status <> 'OUT_OF_ORDER')
  >   count(reservations
          WHERE room_type_id = room_type
            AND status in ('CONFIRMED', 'IN_HOUSE')
            AND id <> reservation.id
            AND check_in < new_check_out
            AND check_out > new_check_in)
```

- The current `reservation.id` is always excluded from the overlap count, so editing dates or a room
  type does not count the reservation against itself.
- A chosen physical room must belong to the selected room type and have no other
  `CONFIRMED` / `IN_HOUSE` overlap for the new date window.
- When an `IN_HOUSE` stay is extended, the assigned room is checked against the added dates
  (`check_in < new_check_out AND check_out > old_check_out`). A conflict blocks the save with an
  Indonesian warning that tells FO to use **Pindah Kamar** first.
- If `room_rate` changes, **Alasan Perubahan Tarif** is required (client `required` + server check).
  Non-rate edits may save without a reason. A rate change on an `IN_HOUSE` stay is rejected when all
  nights are already posted.

#### Change log diff format

```json
{
  "room_rate": { "old": 350000, "new": 400000 },
  "total_amount": { "old": 1212750, "new": 1386000 },
  "guest.id_number": { "old": null, "new": "3404123456780001" }
}
```

`action_type = 'RATE_OVERRIDE'` when `room_rate` changed, otherwise `'EDIT_RESERVATION'`.
`ROOM_MOVE` is written by the room-move RPC. Logs are append-only: there is no update or delete path.

### v1.8 — e-KTP Scanner, Local OCR Auto-Fill & Compressed Private KTP Storage (Previous Release)

Release v1.8 turns the front-desk camera into a data-entry device. Reception scans an Indonesian
e-KTP (or a passport) with a phone camera, a desktop webcam, or a photo from the gallery — including
KTP photos guests send over WhatsApp — and a **100% client-side OCR** pass (`tesseract.js`) fills
`id_number`, `full_name`, and `nationality`. Every photo is compressed in the browser before it is
stored in a **private**, property-scoped Supabase Storage bucket.

| # | Feature | Summary |
| --- | --- | --- |
| 48 | **KTP Scanner (Mobile + Desktop)** | **Mobile (`< 1024px`)**: the **Scan KTP** button opens a compact source sheet with **Kamera Belakang** (`<input type="file" accept="image/*" capture="environment">`) and **Galeri / Foto WhatsApp**. **Desktop (`>= 1024px`)**: the same button opens a modal with a live `getUserMedia` webcam preview, an e-KTP aspect-ratio guide frame (85.6 × 54 mm), an **Ambil Foto** button, and an **Upload Foto KTP** fallback. Camera tracks are stopped on close and on unmount. |
| 49 | **Local OCR Auto-Fill** | `extractKtpFromImage()` in `src/lib/ktp-ocr.ts` runs `tesseract.js` **in the browser** (worker language `ind`, `eng` fallback) over a grayscale + contrast-boosted copy of the capture and returns `{ id_number, full_name, nationality }`. There is **no OCR API route and no external AI API** — the JPEG never leaves the device during scanning. NIK is normalised to 16 digits (common OCR confusions `O→0`, `I`/`l→1`, `S→5`, `B→8`, `G→6`), `full_name` is read after the `Nama` label (tolerating `Narna` / `Naina` / `Nam.`), and `nationality` defaults to `INA` when `WNI`, `NIK`, or `PROVINSI` is present. Every auto-filled field stays editable, and the banner shows live progress (**Membaca KTP secara lokal… 45%**). |
| 50 | **Compressed Private KTP Storage** | The browser resizes the capture to max **1000 px** wide and re-encodes it as **JPEG q0.7** (~60–120 KB) via `<canvas>` before it leaves the device. On save the server uploads it to the private `guest-ids` bucket at `{property_id}/{guest_id}.jpg` (`upsert: true`) and records the object path in `guests.id_card_path`. The bucket enforces `public = false`, a 500 KB cap, and `image/jpeg` / `image/webp` only. |
| 51 | **Lihat KTP (Signed URL)** | On `/reservations/[id]`, a compact **Lihat KTP** button appears next to the guest's ID number when `guest.id_card_path` exists and the viewer has `fo.actions`. It requests a 300-second signed URL through a Server Action and shows the photo in a clean preview modal — no public URL is ever exposed. |
| 52 | **GCF from the Scan** | When the scanned NIK already belongs to a guest in the property, the reservation modal surfaces that existing profile (name, phone, stay count, blacklist state) and reuses its `guest_id` instead of creating a duplicate. The edit sheet warns when a scanned NIK is already registered to a different guest. All fields remain editable after the match. |

Schema additions shipped with v1.8 (`supabase/migrations/0012_guest_id_scan.sql`):

- `public.guests.id_card_path` (`TEXT`, nullable) — object path inside the private `guest-ids` bucket.
- `storage.buckets` row `guest-ids`: `public = false`, `file_size_limit = 524288` (500 KB),
  `allowed_mime_types = ARRAY['image/jpeg', 'image/webp']`.
- Storage RLS on `storage.objects` for `bucket_id = 'guest-ids'`: `SELECT` / `INSERT` / `UPDATE` /
  `DELETE` allowed only when `(storage.foldername(name))[1] = public.current_property_id()::text`
  and the caller has `public.has_permission('fo.actions')` or `public.has_permission('today')`.
- Every statement is idempotent (`add column if not exists`, `on conflict (id) do nothing`,
  `drop policy if exists`), so the migration can be re-run safely.

#### KTP capture → auto-fill → storage — exact flow

```
capture (camera | gallery | webcam)
  -> <canvas> resize to max width 1000px, JPEG quality 0.7        (~60–120 KB)
  -> extractKtpFromImage(jpegBlob)                                 (100% in-browser, no network)
       -> offscreen <canvas>: grayscale + contrast boost (OCR copy only)
       -> tesseract.js worker (lang "ind", fallback "eng"), logger -> 0–100% progress
       -> worker.terminate() in finally (no leaked workers)
       -> regex parser: NIK (16 digits), Nama, nationality
  -> { id_number, full_name, nationality }
  -> staff review / edit -> submit reservation or edit reservation
       -> storage.from('guest-ids').upload('{property_id}/{guest_id}.jpg', jpeg, { upsert: true })
       -> guests.id_card_path = '{property_id}/{guest_id}.jpg'
```

Rules:

- Compression happens in the browser only; the raw camera file never reaches the server.
- OCR happens in the browser only. There is no OCR API route, no `GEMINI_API_KEY`, and no request to
  any AI provider — the image is uploaded to Supabase Storage **only** when the reservation is saved.
- The grayscale + contrast canvas is a throw-away OCR input; the preview and the stored object always
  stay the compressed **colour** JPEG.
- `id_number`: digit-ish tokens are joined (so `3404 1234 5678 0001` still parses), common OCR
  confusions are repaired (`O`→`0`, `I`/`l`→`1`, `S`→`5`, `B`→`8`, `G`→`6`), and a 16-digit run is
  accepted when it sits next to the `NIK` label or on a standalone line.
- `full_name`: the text after `Nama` (also `Narna`, `Naina`, `Nam.`) on the same line, else the next
  line, stripped of stray punctuation and title-cased.
- `nationality`: `INA` when `WNI`, `NIK`, or `PROVINSI` is detected; the value is still mapped onto
  the alpha-3 code stored in `guests.nationality` (`INA`, `SGP`, …).
- When OCR returns nothing (blurry photo, unsupported browser) the compressed photo is still attached
  and uploaded; reception finishes the fields manually and the banner says
  **Sebagian data belum terbaca otomatis. Silakan lengkapi manual dari foto KTP di atas.**
- The KTP is stored under the **property** folder, so a tenant can never read another tenant's
  identity documents, and the bucket is never public. Viewing requires a fresh 5-minute signed URL.
- Guest de-duplication from a scan uses the same `searchGuests()` path as manual GCF search.

---

### v1.8.3 — Simplified Cashier Shift UX & Header Quick Access (Previous Release)

Release v1.8.3 removes the ceremony from the two daily cashier actions. Opening a shift now needs only
the physical petty-cash count; closing a shift accepts one large **Total Uang Fisik di Laci** number,
with the denomination calculator demoted to an optional accordion. The shift state is also reachable
from every screen through a status pill in the mobile header and the desktop topbar. There is **no
database migration**: the `shifts` schema, the Blind Count rule, the `OPEN` → `PENDING_VERIFICATION` →
`VERIFIED` verification flow, the Posting Date Lock, and the v1.7.1 QRIS / Transfer / EDC
reconciliation are unchanged.

| # | Feature | Summary |
| --- | --- | --- |
| 53 | **Manual Petty Cash on Open Shift** | **Buka Shift Kasir** keeps one required field, **Modal Kasir / Petty Cash Float**, always empty when the sheet opens so the incoming cashier must count the drawer (never pre-filled from the previous shift). The shift type is still auto-detected from the property timezone (`MORNING` 06:00–14:59, `AFTERNOON` 15:00–22:59, `NIGHT` 23:00–05:59, with a `LONG_SHIFT` override), and a single tap on **Mulai Shift** opens the shift. |
| 54 | **One-Field Close Shift (Fast Mode)** | **Tutup Shift & Serah Terima Kas** opens in fast mode: a single large, focused numeric field **Total Uang Fisik di Laci** accepting `1.250.000` style input. Staff type the counted total, answer nothing else, and submit in seconds. |
| 55 | **Optional Denomination Calculator** | The eight note rows (100000…500) plus **Uang Koin / Receh Lainnya** now live behind the collapsed **Hitung per Pecahan** toggle. When it holds values, its sum auto-fills the total field (`Otomatis dari kalkulator pecahan di bawah`) and the `denominations` JSONB snapshot is written; when it stays collapsed, the typed total posts alone with `denominations = { total }`. |
| 56 | **3-Number Handover Summary** | Immediately above the submit button: **Uang Fisik di Laci** (`actual_cash`), **Tinggal di Laci (Modal)** (`cash_float`), **Masuk Amplop Setoran** (`cash_drop = max(0, actual_cash - cash_float)`). Blind Count still hides `expected_cash` and cash sales until submission, the red warning replaces the envelope with Rp 0 when counted cash is below the float, and **Salin Ringkasan WA** is unchanged. |
| 57 | **Shift Badge in Header & Desktop Topbar** | Staff with `fo.actions` or `finance` see a compact status pill — green **Shift Pagi / Shift Sore / Shift Malam** when a shift is `OPEN`, red **Belum Buka Shift** when none is. Tapping it opens **Tutup Shift** or **Buka Shift** directly, from Today, Rooms, or Folio, and the pill refreshes as soon as the action succeeds. |

#### Close shift payload — exact rules

```
fast mode (calculator collapsed)
  actual_cash   = typed Total Uang Fisik di Laci
  denominations = { total: actual_cash }

count mode (calculator expanded with values)
  actual_cash   = Σ(nominal × qty) for 100000…500 + Uang Koin / Receh Lainnya
                  (mirrored into the Total Uang Fisik di Laci field)
  denominations = { counts: { "100000": 20, "50000": 12, … }, coins, total: actual_cash }

cash_drop       = max(0, actual_cash - cash_float)
expected_cash   = cash_float + Σ payments.amount WHERE method = 'CASH'   (server-side, after submit)
variance        = actual_cash - expected_cash
expected_qris / expected_transfer / expected_edc                          (unchanged)
```

- Both modes are valid submissions: the denomination fields are optional and are never required to
  close a shift.
- The calculator's sum is authoritative while it holds values; emptying every denomination returns the
  total field to direct typing.

### v1.9 — Guest Address & Paperless Hybrid Check-In Signature (Previous Release)

Release v1.9 closes the registration-card loop: the e-KTP address is captured and stored, and every
check-in now requires a guest signature. The signature is **paperless and hybrid** — the guest signs on
the receptionist tablet, or scans a 15-minute QR code and signs on their own phone. The server refuses
`IN_HOUSE` until `reservations.signature_path` exists, so no stay can be checked in without a signature
record, while the signature PNG stays in a private bucket scoped to the property folder.

| # | Feature | Summary |
| --- | --- | --- |
| 58 | **Guest Address + e-KTP Address Auto-Fill** | `guests.address` is added and shown in **Reservation Baru**, **Edit Reservasi**, the folio **Profil Tamu**, and the printed invoice. The local OCR parser extracts **Alamat**, **RT/RW**, **Kel/Desa**, and **Kecamatan**, composes one editable address, and never blocks a save when OCR is partial. |
| 59 | **Registration Card Summary** | `CheckInSignatureModal` shows the property name, guest name, room number + type, check-in/check-out dates, nights, total rate, and concise terms (check-out 12:00, non-smoking, damage responsibility) before any signature is captured. |
| 60 | **Hybrid Tab 1 — TTD di Layar Ini** | Default on mobile/tablet. A smooth HTML5 `<canvas>` pad accepts touch, pen, and mouse strokes, with **Ulangi** (clear) and **Setuju & Check-In**. The pad exports a downscaled white-background PNG (~10–25 KB), uploads it to `guest-signatures/{property_id}/{reservation_id}.png`, stamps `signature_path` + `signed_at`, then calls the normal check-in action. |
| 61 | **Hybrid Tab 2 — Scan QR di HP Tamu** | Default on desktop `>= 1024px`. A server action creates a 15-minute `signature_token`; the modal renders a scannable QR pointing at `${origin}/sign/{token}` plus **Salin Link**. It polls every 3 seconds until `signed_at` appears, then completes check-in and closes automatically. |
| 62 | **Public Guest Signing Page** | `/sign/[token]` is standalone (no app chrome, no login). It shows the same registration-card summary, terms, and a full-width touch canvas. **Setuju & Kirim Tanda Tangan** posts the PNG to `/api/sign/[token]`, which validates the token, uploads with the service role, calls `complete_guest_signature`, and shows **Terima kasih, tanda tangan berhasil disimpan. Silakan kembalikan ke resepsionis.** |
| 63 | **Mandatory Check-In Gate, Signature View & Print** | `checkIn()` returns `SIGNATURE_REQUIRED: Tanda tangan tamu wajib diisi sebelum Check-In.` when `signature_path` is null. Today's `StayCard` and the folio open the signature modal instead of checking in directly. The folio and invoice show a **TTD Tamu ✓** badge with timestamp and render the signature through a 5-minute signed URL. **Simpan & Check-In ⚡** saves the booking as `CONFIRMED` first, then opens the signature gate on the folio. |

Schema additions shipped with v1.9 (`supabase/migrations/0013_address_and_signature.sql`):

- `guests.address` (`TEXT`, nullable).
- `reservations.signature_path` (`TEXT`), `signed_at` (`TIMESTAMPTZ`), `signature_token` (`UUID`),
  `signature_token_expires_at` (`TIMESTAMPTZ`), and partial index
  `reservations_signature_token_idx (signature_token) WHERE signature_token IS NOT NULL`.
- Private `guest-signatures` bucket: `public = false`, `file_size_limit = 204800`, and
  `allowed_mime_types = ARRAY['image/png']`.
- Storage policies `guest_signatures_select` / `_insert` / `_update` for `authenticated`, gated by
  `(storage.foldername(name))[1] = public.current_property_id()::text` and
  `has_permission('fo.actions') OR has_permission('today')`.
- `get_signature_request(p_token UUID)` and `complete_guest_signature(p_token UUID, p_signature_path
  TEXT)`, both `SECURITY DEFINER`, with execute granted to `anon` and `authenticated`.

#### Signature token lifecycle — exact rules

```
createSignatureToken(reservationId)
  requires status = 'CONFIRMED' and property_id = current_property_id()
  signature_token              = crypto.randomUUID()
  signature_token_expires_at   = now() + 15 minutes
  (re-requesting rotates the token and invalidates the previous QR)

get_signature_request(p_token)
  returns NULL unless token matches, expires_at > now(), and status = 'CONFIRMED'
  returns property_name, guest_name, room_number, room_type, check_in, check_out,
          nights, total_amount, already_signed

complete_guest_signature(p_token, p_signature_path)
  rejects an expired/used token (SIGNATURE_TOKEN_INVALID)
  rejects a path outside `{property_id}/{reservation_id}.png` (SIGNATURE_PATH_INVALID)
  sets signature_path + signed_at = now(), clears signature_token + expires_at

checkIn(reservationId)
  status must be CONFIRMED and check_in <= current business date
  signature_path must be non-null, otherwise
    SIGNATURE_REQUIRED: Tanda tangan tamu wajib diisi sebelum Check-In.
  then sets status = IN_HOUSE, checked_in_at = now(), room status = OCCUPIED
```

- The public page never reads the `reservations` table directly: it only sees the non-sensitive RPC
  payload. The upload route runs server-side with the service role and re-validates the token, status,
  expiry, PNG magic bytes, and the 200 KB cap before writing.
- The QR token is single-use: a successful signature burns both `signature_token` and
  `signature_token_expires_at`, so the link cannot be replayed.

### v1.9.2 — Transparent Cashier Shift Reconciliation (Previous Release)

Release v1.9.2 replaces the cashier **Blind Count** screen with a transparent reconciliation sheet.
The cashier now sees the system reference for the shift — petty-cash float, cash sales recorded in
`public.payments` for this shift, the drawer total that should be there, and the deposit envelope
target — while the physical drawer total stays a manual count. Typing the counted total produces an
instant variance verdict before submit. There is **no database migration**: the `shifts` schema, the
`OPEN` → `PENDING_VERIFICATION` → `VERIFIED` supervisor flow, the Posting Date Lock, the manual petty
cash input on **Buka Shift**, the optional denomination calculator, the header quick-access shift
badge, and the **Salin Ringkasan WA** copy are unchanged.

| # | Feature | Summary |
| --- | --- | --- |
| 64 | **Live Shift Cash Reference** | `getShiftCashReference(viewer, shiftId)` derives `system_cash_sales` from `public.payments` (`shift_id = activeShift.id`, `method = 'CASH'`), then `expected_drawer_total = cash_float + system_cash_sales` and `target_deposit = system_cash_sales`, plus the compact `QRIS` / `TRANSFER` / `EDC` totals for the same shift. The builder (`buildShiftCashReference()` in `src/lib/shift.ts`) is shared with `closeShift()`, so the on-screen figure is exactly the `expected_cash` persisted at submit. |
| 65 | **Acuan Sistem Shift Ini Card** | The old *"Blind count aktif. Penjualan tunai sistem tidak ditampilkan…"* banner is gone. The sheet subtitle reads *"Cocokkan seluruh uang fisik di laci (modal + pemasukan tunai) sebelum setor."* and a scannable card above **Total Uang Fisik di Laci** lists **Modal Kasir (Petty Cash)**, **Pemasukan Tunai Shift Ini**, **Total Seharusnya di Laci** (highlighted) and **Target Amplop Setoran**, with a one-line non-cash summary when QRIS / Transfer / EDC exist. |
| 66 | **Live Variance Indicator** | `variance = actual_cash - expected_drawer_total` recalculates on every keystroke. `0` renders the green pill **✓ Pas dengan catatan sistem (Selisih Rp 0)**; any other value renders a red banner with the signed difference, e.g. **Selisih -Rp 1.215.000 — pastikan uang penjualan tunai ikut dihitung bersama modal laci.** |
| 67 | **Transparent Active Shift Card on /finance** | The mobile and desktop Active Shift cards replace *"Prosedur Blind Count Kasir"* / *"Mode Blind Count Aktif"* with **Rekonsiliasi Kas Transparan** guidance and show **Pemasukan Tunai Shift Ini** and **Total Seharusnya di Laci** next to **Modal Kasir**. `FinanceData.activeShiftCashReference` carries the same numbers, so the sheet opened from `/finance` never refetches. |
| 68 | **Same Reference from the Header Badge** | When `CloseShiftSheet` opens from the `ShiftStatusPill` (mobile header or `DesktopTopbar`) the `/finance` payload is not loaded, so the sheet calls the lightweight `getShiftCashReferenceAction(shiftId)` Server Action on open and shows a **Memuat acuan sistem shift ini…** placeholder until it resolves. Access is gated to the system owner, `fo.actions`, or `finance`. |

#### Live reference — exact rules

```
system_cash_sales     = Σ payments.amount WHERE shift_id = activeShift.id AND method = 'CASH'
expected_drawer_total = cash_float + system_cash_sales
target_deposit        = system_cash_sales
non_cash              = QRIS / TRANSFER / EDC totals for the same shift_id   (display only)

actual_cash           = typed Total Uang Fisik di Laci (manual, never pre-filled)
                      | the denomination calculator sum while it holds values
variance              = actual_cash - expected_drawer_total
cash_drop             = max(0, actual_cash - cash_float)
```

- The reference is display-only: it never auto-fills **Total Uang Fisik di Laci**, so staff still
  physically count the drawer before typing the total.
- The **Hitung per Pecahan** calculator still mirrors its sum into the total field, and the
  3-number summary card (**Uang Fisik di Laci**, **Tinggal di Laci (Modal)**,
  **Masuk Amplop Setoran**) plus **Tutup Shift & Setor ke Finance** are unchanged.
- The below-float warning remains as the fallback for the rare case where the live reference cannot
  be loaded, so an envelope of `Rp 0` is still explained.

### v1.9.3 — Folio Utama & Folio Kedua Dynamic UX + Move Charges & Payments (Previous Release)

Release v1.9.3 keeps the split-bill engine exactly as it is — the database still stores
`folio_window = 'A'` and `'B'`, so Night Audit, reports, and existing rows stay 100% compatible — and
fixes the cashier experience around it. The stored values `'A'` and `'B'` are now labelled **Folio
Utama** and **Folio Kedua** everywhere. **Folio Kedua is created on demand**: a reservation without
any `'B'` charge or payment shows only **Folio Utama** plus a compact **+ Folio Kedua** button, and a
subtle **×** closes Folio Kedua again once it is empty. Both **tagihan** (`folio_charges`) and
**pembayaran** (`payments`) can be moved between the two folios with one click, which needed a
migration that separates the verified-shift lock from the posting-date lock.

| # | Feature | Summary |
| --- | --- | --- |
| 69 | **Folio Utama / Folio Kedua labels** | `FOLIO_WINDOW_LABEL` (`'A'` → *Folio Utama*, `'B'` → *Folio Kedua*) lives in `src/app/actions/bookings.ts` and `WINDOW_NAME` in `folio-client.tsx`. The folio tab strip, KPI cards, `AddOnSheet`, `PaymentSheet`, `PaymentReceiptSheet`, the invoice scope picker (`SCOPE_LABEL`: *Folio Utama* / *Folio Kedua* / *Gabungan (Utama + Kedua)*), and the printed document header all use the same two names. |
| 70 | **Dynamic Folio Kedua visibility** | `showFolioB = folioBChargeCount + folioBPaymentCount > 0 || revealed`. While hidden, the KPI row renders **Folio Utama** + a dashed **+ Folio Kedua** button and the tab strip renders **Folio Utama** + a dashed **+ Folio Kedua / Opsional** button. Clicking either one sets local state, switches the active window to *Folio Kedua*, and instantly enables the *Folio Kedua* target inside **Tambah Tagihan** and **Catat Bayar**. A reservation that already has any `'B'` row always shows the tab. |
| 71 | **Close Folio Kedua (×)** | The *Folio Kedua* tab carries a **×** button. It is enabled only when Folio Kedua holds 0 charges and 0 payments; clicking it hides the folio and returns focus to *Folio Utama*. With any item inside, the button is disabled and its tooltip reads *Pindahkan semua item ke Folio Utama terlebih dahulu*. If the last item is moved out, an effect drops the active window back to *Folio Utama*. |
| 72 | **Move charges & payments both ways** | `moveFolioCharge(chargeId, targetWindow)` and the new `moveFolioPayment(paymentId, targetWindow)` in `src/app/actions/bookings.ts` both require `fo.actions`, verify `property_id = current_property_id()`, and refuse a `CHECKED_OUT` reservation with *Reservasi sudah check-out, item folio tidak bisa dipindah.* `moveFolioPayment` rejects `OTA_COLLECT` with *Pembayaran OTA Collect terkunci di Folio Utama.* Every charge row and every movable payment row renders a compact `↔ Pindah ke Folio Kedua` / `↔ Pindah ke Folio Utama` button; `OTA_COLLECT` rows show a locked **OTA** chip instead, and all move buttons disappear for `CHECKED_OUT`. |
| 73 | **Per-folio balances & invoices** | Totals stay per window (`Total Tagihan`, `Total Bayar`, `Sisa Tagihan` for Utama and Kedua) with **Total Sisa** = Utama + Kedua. The invoice scope picker only offers *Folio Kedua* once the folio exists (`showSecondWindow`), and a `'B'` invoice prints `INV-…-B` with only the `'B'` lines. |

Schema changes shipped with v1.9.3 (`supabase/migrations/0014_folio_window_move_and_lock_fix.sql`):

- `public.enforce_verified_shift_lock()` becomes its own trigger function, attached to `public.payments`
  only, so `folio_charges` never references `new.shift_id` / `old.shift_id`.
  `public.enforce_posting_date_lock()` stays on both `folio_charges` and `payments`.
- `public.payments.folio_window` is added idempotently as `TEXT NOT NULL DEFAULT 'A'` with
  `CHECK (folio_window IN ('A', 'B'))` plus `payments_window_idx (reservation_id, folio_window)`.
- The migration ends with `NOTIFY pgrst, 'reload schema';`.

#### Folio-window-only move exemption — exact rules

```
UPDATE folio_charges
  if property_id, reservation_id, category, description, quantity, unit_price, amount,
     tax_amount, business_date, is_room_night_charge are all IS NOT DISTINCT FROM OLD
     (i.e. only folio_window changed)
    and parent reservation.status <> 'CHECKED_OUT'
  then allow, even when business_date < current_business_date

UPDATE payments
  if property_id, reservation_id, method, amount, shift_id, business_date, reference
     are all IS NOT DISTINCT FROM OLD (i.e. only folio_window changed)
    and old.method <> 'OTA_COLLECT'
    and parent reservation.status <> 'CHECKED_OUT'
  then allow, even when business_date < current_business_date or the shift is 'VERIFIED'
```

- Any other edit to a locked row still returns `POSTING_DATE_LOCKED`, which the server actions map to
  the Indonesian message shown in the UI.
- `OTA_COLLECT` rows are therefore locked to Folio Utama at both layers (action message + trigger).
- The checked-out reservation guard is enforced twice: the server action returns an Indonesian error
  and the UI removes the move buttons entirely.

### v1.10 — Rate Plan vs Meal Plan vs Market Segment Alignment + Feature Guide (Previous Release)

Release v1.10 turns the **Rate Plan** from a write-only dropdown into a working commercial engine and
keeps three concepts strictly separate: **Rate Plan** sets the room price, **Meal Plan** sets
breakfast, and **Market Segment** classifies the booking. Rate Plans get full CRUD in Settings,
ReservationModal recalculates `Tarif / Malam` from `base_rate` + modifier, Edit Reservation can change
the plan with an audited rate override, and `rate_plan_code` becomes a snapshot that Folio, Invoice,
Receipt, and Reports can actually display. The release also ships the long-form Indonesian
`docs/FEATURE_GUIDE.md` covering all five operational pillars.

| # | Feature | Summary |
| --- | --- | --- |
| 74 | **Shared rate modifier helper** | `src/lib/rates.ts` exposes `applyRatePlanModifier(baseRate, plan)` (`PERCENT` = relative, `AMOUNT` = fixed delta, floored at `>= 0`), `ratePlanAppliesTo()`, `eligibleRatePlans()`, and `ratePlanSegment()`. The same pure function drives ReservationModal, EditReservationSheet, and the server-side snapshot, so the preview and the saved rate never diverge. |
| 75 | **Rate Plan engine in New Reservation** | The Rate Plan dropdown only lists **active** plans where `room_type_id IS NULL OR room_type_id = selectedRoomTypeId`. Selecting a plan recalculates `Tarif / Malam` from `room_types.base_rate` and auto-selects its `default_segment` (still editable). The rate input stays manually overridable for negotiation. `ratePlanId` and `mealPlanId` are reset every time the modal reopens, and Meal Plan only controls the `breakfast_pax` / `breakfast_allocation` preview — independent of Rate Plan. |
| 76 | **Edit Reservation rate plan + meal plan parity** | `EditReservationSheet` gains a Rate Plan selector (active plans for the room type, plus the reservation's historical plan marked `(nonaktif)`). Changing the plan **offers** a recalculated rate while keeping the manual override path and mandatory reason. Meal Plan lookup follows the New Reservation rule (`is_active` aware) but gracefully keeps an already-assigned inactive plan. `breakfast_pax` is clamped to `>= 0` and a non-blocking warning appears when it exceeds the room type capacity. |
| 77 | **Settings full CRUD** | Rate Plans move from Create-only to **Tambah / Edit / Aktifkan-Nonaktifkan** with `code`, `name`, `modifier_type`, `modifier_value`, optional `room_type_id`, and optional `default_segment`. Duplicate codes return *"Kode rate plan CORP sudah dipakai. Gunakan kode lain atau edit rate plan yang sudah ada."* Tests are covered by the zero-error build; the section shows Active/Inactive badges and the bound room type/segment. |
| 78 | **Rate plan visibility (no longer write-only)** | `RESERVATION_COLUMNS` now selects `rate_plan_id` and `rate_plan_code`. The Folio header shows a **Rate Plan** chip beside **Paket** and **Segmen**; Invoice, WhatsApp receipt, and booking confirmation print the rate plan; Revenue reports add a **Revenue by rate plan** table plus a **Rate Plan** column in the VHP Inclusive Split and reservation detail. |
| 79 | **`docs/FEATURE_GUIDE.md`** | New official Indonesian operational + architectural reference covering **Pricing & Paket**, **Reservasi & Paperless Check-In**, **Folio Utama & Folio Kedua**, **Shift Kasir & Rekonsiliasi Transparan**, and **Night Audit & Posting Date Lock**. Every module uses the same five subsections: *Arti & Definisi*, *Kegunaan*, *Alur UX*, *Relasi Data*, *Pengaruh ke Sistem & Laporan*. Linked from `README.md`. |

Schema changes shipped with v1.10 (`supabase/migrations/0015_rate_plan_alignment.sql`):

- `public.rate_plans.default_segment` (`TEXT`, nullable) plus `rate_plans_default_segment_check`
  restricted to the seven uppercase market segments.
- `public.reservations.rate_plan_code` (`TEXT`, nullable) backfilled from `rate_plans.code` where
  `rate_plan_id` is already set, plus partial index `reservations_rate_plan_idx (property_id,
  rate_plan_code) WHERE rate_plan_code IS NOT NULL`.
- Default commercial Rate Plans seeded with `ON CONFLICT (property_id, code) DO NOTHING` for every
  existing property: `BAR` (`PERCENT 0`), `CORP` (`PERCENT -10`, `default_segment = 'CORPORATE'`),
  `PROMO` (`PERCENT -15`). `bootstrap_property()` seeds the same three for new properties; `RO` /
  `RB` remain meal plans only.
- `cm_ingest_booking()` accepts optional `rate_plan_code`, `meal_plan_code`, and `breakfast_pax`
  from the OTA payload. Unknown meal plan codes fall back to the property default instead of
  hardcoding `RO` / `0` when breakfast is included.
- The migration ends with `NOTIFY pgrst, 'reload schema';`.

**Non-goals for v1.10**: rate plans are still a single `modifier_type` / `modifier_value` pair with
no per-date rate calendar, no LOS/occupancy restrictions, no approval workflow for overrides (the
actor and mandatory reason are still recorded), and no automatic channel-manager rate push.

### v1.10.1 — Today Occupancy & Breakfast List Logic Alignment (Previous Release)

Release v1.10.1 aligns the Today dashboard with hotel-standard night accounting. **Occupancy Hari
Ini** now counts stays that actually occupy the night of the business date, and **Daftar Sarapan Hari
Ini** now lists guests who stayed the previous night (in-house plus departures, including checked-out
guests). No schema migration is required and all v1.0–v1.10 features are unchanged.

| # | Feature | Summary |
| --- | --- | --- |
| 80 | **Occupancy Hari Ini** | Counts only reservations occupying night `D`: `status IN ('CONFIRMED','IN_HOUSE')` and `check_in <= D < check_out`. Departures (`check_out = D`) are excluded even before Check-Out is clicked. The denominator is sellable rooms (total rooms − `OUT_OF_ORDER`), the exact formula used by **Rooms → Forecast Ketersediaan / Hari**, so Today Occupancy and the forecast agree for the same date. |
| 81 | **Daftar Sarapan Hari Ini** | Lists guests entitled to breakfast on morning `D`: `breakfast_pax > 0`, `status IN ('IN_HOUSE','CHECKED_OUT')`, and `check_in < D <= check_out`. Arrivals (`check_in = D`) are excluded because their entitlement starts on `D + 1`; `CANCELLED` / `NO_SHOW` / `CONFIRMED` are excluded. Checked-out departures stay in the total and the expandable list until Night Audit advances the business date, so guests who check out first can still eat. |
| 82 | **Breakfast status badges** | Every row in **Daftar Sarapan Hari Ini** (mobile and desktop) shows a compact pill: **In-House** (`check_out > D`, `IN_HOUSE`), **Departure** (`check_out = D`, `IN_HOUSE`), or **Checked-Out** (`check_out = D`, `CHECKED_OUT`). |

Implementation lives in `src/lib/selectors.ts` (`buildDashboard`) and
`src/app/(app)/dashboard/dashboard-client.tsx`; `BreakfastRow` gains a derived `status` field.

**Non-goals for v1.10.1**: no new tables, no breakfast redemption tracking, no automatic
posting of breakfast charges, and no change to Night Audit's own occupancy snapshot.

### v1.10.2 — Auto-Redirect to Departures on Check-Out + Quick Folio/Invoice Toast (Previous Release)

Release v1.10.2 shortens the gap between "guest checked out" and "invoice in the guest's hand". A
successful Check-Out now lands the cashier on **Today → Departures** with a success toast that carries
a **Buka Folio / Invoice** shortcut, so a printed invoice or a WhatsApp receipt can be produced while
the guest is still at the desk. No schema migration is required and every v1.0–v1.10.1 behaviour is
unchanged.

| # | Feature | Summary |
| --- | --- | --- |
| 83 | **`?tab=` deep link on Today** | `DashboardClient` reads the `tab` search param (`arrivals`, `inHouse`, `departures`, `dirty`) on mount and whenever search params change, and activates the matching tab in both layouts (mobile `< 1024px`, desktop `>= 1024px`), because the mobile chip strip and the desktop filter strip share one `filter` state. |
| 84 | **Auto-redirect after Check-Out (Folio)** | A successful `checkOut` (and the same-day **Posting 1 Malam & Check-Out** variant) on `/reservations/[id]` navigates to `/dashboard?tab=departures&checkedOutId=<reservationId>&checkedOutRoom=<roomNumber>` instead of leaving the cashier on the closed folio. |
| 85 | **Auto-redirect after Check-Out (Today)** | Checking out from a **Departures** `StayCard` keeps the Departures tab active and refreshes the list; checking out from an **In-House** `StayCard` switches the active tab to **Departures**, refreshes, and shows the same toast. The In-House shortcut only renders when the folio is already settled (balance `0` or `OTA_COLLECT`) and asks for confirmation, because the guest leaves before the planned `check_out` date. |
| 86 | **Success toast with Quick Folio / Invoice action** | A non-blocking toast for ~7 seconds: `Kamar 103 berhasil Check-Out` (falls back to the guest name when the room number is missing) with an **Buka Folio / Invoice** button linking to `/reservations/<id>` for an immediate print or WhatsApp receipt. `checkedOutId` / `checkedOutRoom` are one-shot: they are consumed on mount and stripped with `router.replace`, so a refresh never replays the toast. |

Implementation lives in `src/app/(app)/dashboard/page.tsx`, `src/app/(app)/dashboard/dashboard-client.tsx`,
`src/app/(app)/reservations/[id]/folio-client.tsx`, and the new shared `src/components/ui/toast.tsx`.

**Non-goals for v1.10.2**: no new tables or migrations, no server-side PDF/WhatsApp delivery (the
invoice is still the browser's Print → Save as PDF and WhatsApp is still a copied message), no toast
history/notification centre, no automatic toast on Force Check-Out (that path moves the balance to
Finance → Tagihan Gantung and stays on the folio), and no change to the check-out lock or Night Audit.

### v1.10.3 — Manual Signature on Folio Print Bill + Printable Guest Registration Card (Previous Release)

Release v1.10.3 separates the two printed documents of a stay. The **Folio Print Bill / Invoice** is a
financial document and no longer carries the guest's digital check-in signature image; it keeps a clean
manual (wet-ink) signature block for **Tamu / Guest** and **Kasir / Front Office**. The digital signature
moves to a new, legally oriented **Guest Registration Card** that the front desk can print on A4/A5. No
schema migration is required and every v1.0–v1.10.2 behaviour is unchanged.

| # | Feature | Summary |
| --- | --- | --- |
| 87 | **No digital signature on the print bill** | `InvoiceDocument` no longer receives a `signatureUrl` prop and never renders an `<img>` of `reservations.signature_path`; `folio-client.tsx` dropped the `invoiceSignatureUrl` state and the effect that resolved a signed URL when the invoice opened. The invoice footer is a two-column manual block — **Tamu / Guest** with the guest name printed under the line, **Kasir / Front Office** with a blank staff line — plus a caption stating the document is signed by hand on hand-over. |
| 88 | **Cetak Reg. Card action** | A secondary button **Cetak Reg. Card** (`IdCard` icon) sits in the Folio header right beside **Cetak / PDF Invoice** and opens the new `RegistrationCardSheet`. The sheet is a bottom sheet on `< 1024px` and a centred dialog (`max-w-4xl`) on `>= 1024px`, matching the invoice and receipt sheets. |
| 89 | **Guest Registration Card document** | `registration-card-sheet.tsx` renders a print-ready card: property header (name, legal name, address, phone/email) with the title **GUEST REGISTRATION CARD** + booking code; **Data Tamu** (full name with title, ID/KTP/Passport number, nationality, phone, email, full address); **Detail Menginap** (room number & category, check-in 14:00, check-out 12:00, nights, adults/children, rate plan, meal plan, market segment, room rate, total stay, booking source, guarantee); the property's resolved **Ketentuan Menginap** house rules (Settings → Profil Properti, six built-in hospitality defaults when `properties.house_rules` is null, v1.14.2); and the signature block. The **Tamu / Guest** side prints the digital check-in signature through a 5-minute signed URL plus `signed_at`, or a blank signature line when `signature_path` is empty (pre-printing for `CONFIRMED` arrivals); the **Front Office / Resepsionis** side always stays blank. |
| 90 | **Print isolation** | **Cetak Registration Card** calls `window.print()`; `@media print` in `src/app/globals.css` now whitelists `#registration-card-print`, so only the card prints on A4/A5 without app chrome. The modal shows a non-printing notice when the guest has not signed yet or when the signed URL cannot be resolved. |

Implementation lives in `src/app/(app)/reservations/[id]/invoice-sheet.tsx`,
`src/app/(app)/reservations/[id]/registration-card-sheet.tsx`,
`src/app/(app)/reservations/[id]/folio-client.tsx`, and `src/app/globals.css`.

**Non-goals for v1.10.3**: no schema migration, no new storage bucket or change to the
`guest-signatures` policies, no server-side PDF generation (still browser Print → Save as PDF), no
signature re-capture or deletion after check-in, no multi-guest signature rows, and no change to the
check-in signature gate, folio math, shift reconciliation, or Night Audit.

### v1.10.4 — Housekeeping Performance Report Revamp (Previous Release)

Release v1.10.4 turns **Reports → Housekeeping Performance** into a pure operations report. The
**Ringkasan per Segmen Pasar** block is removed from that tab (market segment and Nett revenue are
commercial reporting and stay untouched on Occupancy, Revenue, OTA Receivables, and Tax), and three
purpose-built blocks replace the generic table treatment: **staff productivity**, **room readiness per
floor or per room category**, and an adaptive **Out of Order / incident** card. No schema migration is
required and every v1.0–v1.10.3 behaviour is unchanged.

| # | Feature | Summary |
| --- | --- | --- |
| 91 | **Segment summary removed from Housekeeping** | `buildReport()` no longer returns `segmentSummary` for `module === "housekeeping"`, so the segment card, its print section, and the CSV segment block disappear from that tab only. The Revenue/occupancy/receivables/tax branches keep `buildSegmentSummary(...)` unchanged. |
| 92 | **Produktivitas per Staf Housekeeping** | `buildHousekeepingSummary()` groups the period's `housekeeping_logs` per `staff_id`: **Staf** (full name), **Kamar Dibersihkan** (completed logs, i.e. the room transitioned back to `CLEAN`), **Kamar Diinspeksi** (`0` — the schema stores no separate inspection action, stated in a footnote), and **Porsi Beban Kerja (%)** with a compact horizontal progress bar. Sorted descending by rooms handled, with a **Total** footer row and an empty state when the range has no cleaning logs. |
| 93 | **Kesiapan Kamar per Lantai / Tipe** | One card with a segmented **`Per Lantai`** / **`Per Tipe`** toggle in the header. Columns: **Lantai/Kategori**, **Total Kamar**, **Clean** (`CLEAN`), **Dirty** (`DIRTY` + `CLEANING`), **OOO**, and **% Siap Jual** = `clean / (total − OOO)` with a tone-aware progress bar (≥ 80% green, 50–79% primary, < 50% red). **Total** footer row included so bottlenecks are visible at a glance. |
| 94 | **Ringkasan Kamar Out of Order (OOO)** | Lists rooms currently `OUT_OF_ORDER` plus rooms whose period logs mention `OOO` / `out of order`: **Kamar** (number + room type), **Status Saat Ini** (`OOO` badge vs `Sudah Kembali Aktif`), **Alasan / Catatan Kendala** (latest OOO log note → `rooms.ooo_reason` → `rooms.notes`), and **Frekuensi OOO** (incidents in the selected period). When there is nothing to report the whole card collapses into one compact green banner: `✓ Tidak ada kamar Out of Order pada periode ini`. |
| 95 | **Parity across screen, print, and CSV** | The three blocks render on mobile (`< 1024px`) and desktop (`>= 1024px`), print through `PrintTable` sections in the print-only report, and export through the `Housekeeping Staff Productivity`, `Housekeeping Room Readiness by Floor/Type`, and `Housekeeping Out of Order & Incidents` CSV blocks. `Cleaning log` and the retitled `Room notes` detail tables stay below the cards. |

Implementation lives in `src/lib/selectors.ts` (`buildHousekeepingSummary`, housekeeping branch of
`buildReport`), `src/lib/types.ts` (`HousekeepingSummary`), `src/lib/csv.ts` (housekeeping CSV blocks),
and `src/app/(app)/reports/reports-client.tsx` (`StaffProductivityCard`, `RoomReadinessCard`,
`OutOfOrderCard`, `PrintTable`).

**Non-goals for v1.10.4**: no schema migration, no new `INSPECTED` housekeeping action (the inspected
column stays `0` until one exists), no OOO incident history table (incidents are derived from
`housekeeping_logs.notes`), no per-staff target/quota configuration, no change to room status
transitions, and no change to Revenue, Occupancy, Receivables, Tax, or the Night Audit.

### v1.10.5 — UI Copy Cleanup + Cashier Shift Report for Income Audit (Previous Release)

Release v1.10.5 gives Finance a document it can audit, print, and archive per shift. A new **Cashier
Shift Report — Income Audit** sheet lists the shift metadata, the cash reconciliation, a payment
method recap, and every payment taken during that shift, and it can be printed (A4/A5) or exported to
CSV/Excel with a UTF-8 BOM. The same release removes three leftover copy artefacts: the green **VHP**
badge in **Reservasi Baru**, the **Anti-overlap otomatis** subtitle under **Detail Menginap & Kamar**,
and the **VHP Inclusive Split** heading in the Revenue report. No schema migration is required and
every v1.0–v1.10.4 behaviour is unchanged.

| # | Feature | Summary |
| --- | --- | --- |
| 96 | **UI copy cleanup** | `reservation-modal.tsx` drops the green **VHP** badge beside **Reservasi Baru** and the **Anti-overlap otomatis** subtitle under **Detail Menginap & Kamar** (the block header keeps only its number and title). The Revenue report table previously titled **VHP Inclusive Split** is now **Room Revenue Breakdown** — the same columns (`meal_plan_code`, `breakfast_pax`, `breakfast_allocation`, room allocation, total package) and the same Nett math, with no change to Occupancy, Receivables, Tax, or the CSV column layout. |
| 97 | **`getShiftReport(shiftId)` data loader** | `src/lib/data.ts` builds one `ShiftReport` for a single shift: **shift metadata** (`shiftId`, cashier full name, shift label, `business_date`, `opened_at`, `closed_at`, `status`, cashier notes + audit notes), **cash reconciliation** (`cash_float` Modal Laci, `system_cash_sales` Pemasukan Tunai, `expected_drawer_total` Total Seharusnya di Laci, `actual_cash` Uang Fisik, `target_deposit` Setoran Finance, `variance` Selisih Kas), **payment method recap** (subtotal + transaction count per method — `CASH`, `QRIS`, `TRANSFER`, `EDC` always present, any other active method appended), and **itemized transactions** (`payments` with `shift_id = shift.id`, chronological, each resolved to booking code, room number, guest name, method label, reference/notes, amount). Closed shifts read the persisted drawer expectation (`expected_cash`) so the report matches what was verified; open shifts derive cash sales from the shift's `CASH` payments. |
| 98 | **`getShiftReportAction(shiftId)` server action** | Gated to system owner, `fo.actions`, or `finance` (demo mode allowed), mirroring `getShiftCashReferenceAction`. Unauthorised or unknown shifts return `null`, and the sheet shows a permission/not-found state instead of an empty document. |
| 99 | **`ShiftReportSheet` (preview, print, export)** | A reusable sheet in `src/components/finance/shift-report-sheet.tsx` renders the report document: property header + **CASHIER SHIFT REPORT — INCOME AUDIT** + shift metadata and status badge, **Ringkasan Rekonsiliasi Kas Tunai**, **Rekap per Metode Pembayaran**, **Tabel Rincian Transaksi Shift Ini** (Jam, Kode Booking & Kamar, Tamu, Metode, Referensi/Catatan, Nominal) with a clean empty state at 0 transactions, and a print-ready two-column **Kasir / Front Office** + **Income Audit / Supervisor** signature block. **Cetak / Simpan PDF** calls `window.print()` while `@media print` whitelists `#shift-report-print`, so only the report prints on A4/A5. **Export CSV / Excel** downloads `shift-report-<business_date>-<cashier>.csv` prefixed with a UTF-8 BOM, containing the shift summary header rows, the cash reconciliation, the payment method recap, the itemized transaction table, and the signature row. |
| 100 | **Entry points** | **Tutup Shift** gains a compact **Lihat Rincian Transaksi / Report Shift** button above the drawer total, so the cashier can inspect (and print/export) every transaction of the active shift before submitting. On `/finance`, the `PENDING_VERIFICATION` and `VERIFIED` shift cards gain a **Report Shift** button and the receipt icon button now opens the same sheet, giving Income Audit one place to review, print, and export a closed shift. |

Implementation lives in `src/lib/data.ts` (`getShiftReport`), `src/lib/shift.ts`
(`buildShiftReport`, `paymentMethodLabel`, `shiftStatusLabel`), `src/lib/types.ts` (`ShiftReport`,
`ShiftReportTransaction`, `ShiftReportMethodTotal`, `ShiftReportReconciliation`),
`src/lib/shift-report-csv.ts` (`shiftReportToCsv`, `shiftReportFileName`),
`src/app/actions/finance.ts` (`getShiftReportAction`),
`src/components/finance/shift-report-sheet.tsx`, `src/components/finance/close-shift-sheet.tsx`,
`src/app/(app)/finance/finance-client.tsx`, `src/components/reservations/reservation-modal.tsx`,
`src/lib/selectors.ts`, and `src/app/globals.css`.

**Non-goals for v1.10.5**: no schema migration and no new tables (the report is a read-only projection
of `shifts` + `payments`), no server-side PDF generation or archived PDF storage (still browser
Print → Save as PDF), no automatic email/WhatsApp delivery of the report, no cross-shift or
multi-property consolidation, no shift edit/void from the report, and no change to shift close,
verification, posting date lock, or Night Audit.

### v1.11.0 — Partner Login & Self-Registration (14-Day Trial), Tiered Subscription Billing, Room Quota, Platform Owner Console

Release v1.11.0 turns the product into a sellable SaaS platform. Hotels now register themselves at
`/register`, immediately receive a **14-day free trial**, and see exactly what they will pay
afterwards. Pricing is a shared pure engine (`src/lib/billing.ts`) — five plans plus a
**Rp 15.000 per extra room per month** add-on — with a smart recommendation that always picks the
cheapest combination for the hotel's room count. Room quota is enforced on the server, an expired or
suspended subscription swaps the partner workspace for a polite Indonesian billing screen, and the
system owner gets a separate dark **`/admin/login`** door plus a **`/admin`** console with MRR KPIs
and one-click renew / suspend. Partner staff can no longer change billing columns: a database trigger
rejects it. Every v1.0–v1.10.5 behaviour, including **Demo Mode**, is unchanged.

| # | Feature | Summary |
| --- | --- | --- |
| 101 | **Shared pricing engine** | `src/lib/billing.ts` is a pure module (no Supabase, no React) used by the registration form, server actions, Settings, the suspended screen, and the admin console. `PLAN_CATALOG` holds `STARTER` (5 rooms / Rp 50.000), `BASIC` (10 / Rp 100.000), `GROWTH` (15 / Rp 125.000), `STANDARD` (20 / Rp 150.000), `PRO` (50 / Rp 200.000); `EXTRA_ROOM_PRICE = 15_000`; `maxRoomsFor()` = `baseRooms + extraRooms`; `monthlyPriceFor()` = `basePrice + extraRooms × 15.000`. |
| 102 | **`recommendPlanForRooms(roomCount)`** | Enumerates every plan with `extraRooms = max(0, roomCount − baseRooms)` and returns the cheapest `(plan, extraRooms)` pair, breaking ties by fewer extra rooms. 11 rooms → `BASIC` + 1 (Rp 115.000, beats `GROWTH` Rp 125.000); 12 rooms → `GROWTH` + 0 (Rp 125.000, beats `BASIC` + 2 Rp 130.000); 55 rooms → `PRO` + 5 (Rp 275.000, beats `STANDARD` + 35 Rp 675.000). |
| 103 | **Partner login `/login`** | Clean email + password screen with one footer link: **Daftar Hotel Baru — Gratis Trial 14 Hari** → `/register`. `/login` deliberately does **not** link `/admin/login`. |
| 104 | **Self-registration `/register`** | Fields **Nama Hotel**, **Kota**, **Nama Owner**, **Email**, **Password**, **Perkiraan Jumlah Kamar**. A live **Rekomendasi paket** card shows the recommended plan, extra rooms (if any), quota, the price after trial, and a **Gratis Trial 14 Hari** badge, plus a collapsible list of all five plans. On submit the server recomputes the quote (`recommendPlanForRooms`) and calls `bootstrap_property(p_name, p_full_name, p_email, p_city, p_plan, p_extra_rooms)`; with email confirmation enabled the user gets a "confirm then sign in" message and the property is created on first sign-in from the stored metadata. Successful signup redirects to `/dashboard`. |
| 105 | **Subscription access gate** | `(app)/layout.tsx` evaluates the property subscription for every non-demo viewer. `SUSPENDED`, `TRIAL` past `trial_ends_at`, or `ACTIVE` past `subscription_ends_at` renders `SubscriptionBlockedScreen` (hotel name, plan, monthly amount, due date, **Hubungi Admin via WhatsApp**, **Logout**) instead of the modules. Data is never deleted. **Demo Mode bypasses the gate entirely.** |
| 106 | **Room quota enforcement** | Settings → Kamar & Kategori shows `8 / 10 kamar • Paket Basic` (red + hint when full). `createRoom` counts `rooms` first and returns *"Kuota kamar paket Anda sudah penuh. Hubungi admin untuk tambah kamar (+Rp 15.000/kamar) atau upgrade paket."* when `count >= maxRooms`. |
| 107 | **Separate platform owner login `/admin/login`** | Dark, executive console door (not `AuthShell`). After `signInWithPassword`, the server calls `is_platform_admin()`; a `false` result signs the session out and returns **"Akses ditolak — khusus Pemilik Sistem."** |
| 108 | **Platform owner dashboard `/admin`** | Guarded by middleware (no session → `/admin/login`) **and** by `requirePlatformAdmin()`. Four KPI cards: **Total Hotel Partner** (active/trial/suspended breakdown), **Total Kamar Dikelola**, **Estimasi MRR (Bulanan)** (sum of `monthlyPrice` over `ACTIVE` only), **Segera Jatuh Tempo (≤ 7 Hari)**. Partner table with search + status filter and columns Hotel & Kota, Kuota Kamar (`used / max`), Paket & Add-On, Tagihan/Bln, Status, Jatuh Tempo, Tanggal Buku. Quick actions: **Ubah Paket / Kamar** (sheet with plan, extra rooms, status, expiry date and live `Rp` total), **Perpanjang +30 Hari**, **Suspend / Aktifkan**. |
| 109 | **Database migration `0016_saas_platform_admin.sql`** | `platform_admins` + RLS (own row only) + `is_platform_admin()` (`security definer`, `set search_path = public`); subscription columns on `properties` with CHECK constraints; safe backfill of live properties to `ACTIVE` + 30 days; `bootstrap_property()` gains `p_city`, `p_plan`, `p_extra_rooms` (old 3-arg signature dropped so named-argument calls stay unambiguous, defaults keep old callers working) and starts new properties on `TRIAL` with `trial_ends_at = now() + interval '14 days'`; `admin_list_properties()` and `admin_update_property_subscription(...)` guarded by `if not public.is_platform_admin() then raise exception 'FORBIDDEN'; end if;`; ends with `notify pgrst, 'reload schema';`. |
| 110 | **Billing integrity for partners** | `public.guard_property_subscription()` trigger: a non-admin `INSERT` is forced to `TRIAL` with `trial_ends_at` capped at 14 days from now, and a non-admin `UPDATE` that touches `subscription_plan`, `extra_rooms`, `subscription_status`, `trial_ends_at`, or `subscription_ends_at` raises `FORBIDDEN: subscription fields are managed by the platform owner`. Owners keep editing name, tax config, address, and the channel-manager key. |

Implementation lives in `src/lib/billing.ts`, `src/app/login/page.tsx`,
`src/app/register/page.tsx`, `src/components/auth/register-form.tsx`, `src/app/actions/auth.ts`,
`src/components/billing/subscription-gate.tsx`, `src/app/(app)/layout.tsx`,
`src/app/(app)/settings/settings-client.tsx`, `src/app/actions/settings.ts` (`createRoom`),
`src/app/admin/login/page.tsx`, `src/components/admin/admin-login-form.tsx`, `src/app/admin/page.tsx`,
`src/app/admin/admin-client.tsx`, `src/app/actions/platform.ts`, `src/lib/platform-admin.ts`,
`src/lib/supabase/middleware.ts`, `src/lib/types.ts` (`Property`, `PlatformProperty`),
`src/lib/demo-data.ts`, and `supabase/migrations/0016_saas_platform_admin.sql`.

**Non-goals for v1.11.0**: no automatic payment gateway or invoice generation (the platform owner
confirms transfers manually and presses **Perpanjang +30 Hari**), no prorating or mid-cycle plan
changes, no per-property add-on pricing (the Rp 15.000 add-on is global), no self-service downgrade,
no email/WhatsApp reminder automation (the console only counts hotels due within 7 days), no
multi-property grouping per owner account, and no change to folio, shift, Night Audit, or reporting
math. The WhatsApp number is configuration (`NEXT_PUBLIC_SUPPORT_WHATSAPP`), not a messaging
integration.

### v1.12.0 — Multi-Property Switcher, Platform Assisted Onboarding, Owner Staff Account Management (Previous Release)

Release v1.12.0 makes one login able to run **several hotel branches**. A new membership table links an
account to many properties, the header gains a **Property Switcher**, the platform owner can open a
hotel (or a 2nd/3rd branch) from `/admin` with **+ Tambah Hotel Partner**, and the hotel Owner creates,
re-roles and deactivates staff accounts from Settings instead of the Supabase dashboard. Everything is
one migration (`0017_multi_property_and_staff_management.sql`), the legacy `staff` row is kept in sync
so every v1.0–v1.11 query keeps working, and **Demo Mode** is untouched.

| # | Feature | Summary |
| --- | --- | --- |
| 111 | **`property_memberships`** | `id`, `user_id` (→ `auth.users`, cascade), `property_id` (→ `properties`, cascade), `role_id` (→ `roles`), `full_name`, `email`, `is_active` (default true), `created_at`, `UNIQUE (user_id, property_id)`. RLS `SELECT` for the caller's own rows **and** rows of `current_property_id()` so an Owner can read the branch team. |
| 112 | **`user_active_property`** | `user_id` (PK → `auth.users`, cascade), `property_id` (→ `properties`, cascade), `updated_at`. RLS `SELECT` / `UPDATE` limited to `user_id = auth.uid()`. |
| 113 | **Zero-breakage backfill** | Every existing `staff` row is copied into `property_memberships` (`ON CONFLICT (user_id, property_id) DO NOTHING`) and `user_active_property` (`ON CONFLICT (user_id) DO NOTHING`), so no deployment loses access on upgrade. |
| 114 | **`current_property_id()` (v1.12)** | Resolves `user_active_property` **verified against an active membership**, then the first active `property_memberships.property_id` (ordered by `created_at`), then `staff.property_id`. A suspended/deactivated branch can never trap a user. |
| 115 | **`list_my_properties()`** | `SECURITY DEFINER`, `SET search_path = public`. Returns `property_id`, `name`, `city`, `role_name`, `subscription_status`, `is_current` for every **active** membership of `auth.uid()`, ordered by hotel name. |
| 116 | **`switch_active_property(p_property_id)`** | Verifies an active membership, upserts `user_active_property`, and syncs `staff.property_id` / `staff.role_id` (inserting the row when the user had none) so every legacy query and RLS policy follows the selected branch. Raises `FORBIDDEN` for a branch the caller does not belong to. |
| 117 | **Property Switcher UI** | `src/lib/properties.ts` (`getMyProperties`, cached per request) feeds `PropertySwitcher` in the mobile header and the desktop sidebar/topbar. It renders **only when the account has 2+ active memberships**, shows name, city, role, an **Aktif** badge and a warning for a branch whose subscription is not active. Selecting a branch calls `switchActiveProperty` then `router.refresh()`, so Today, Rooms, Finance, Reports and Settings all switch without logging out. |
| 118 | **Subscription gate + branches** | The gate still evaluates the **currently active** property, and the blocked screen now offers the switcher when another active branch exists — a suspended hotel no longer locks the whole account. |
| 119 | **`+ Tambah Hotel Partner` (`/admin`)** | Sheet with Nama Hotel, Kota, Nama Owner, Email Owner, Password Awal (optional), Paket (`STARTER`–`PRO`), Extra Rooms with a live `Rp` monthly preview from `src/lib/billing.ts`, and Status Awal (`TRIAL` 14 days / `ACTIVE` 30 days). The password field is annotated *"Kosongkan jika ingin menambahkan cabang baru ke akun Owner yang sudah terdaftar"*. |
| 120 | **`adminProvisionProperty` action** | Guarded by `getPlatformAdmin()`; uses `supabaseAdmin` (`SUPABASE_SERVICE_ROLE_KEY`, server-only in `src/lib/supabase/admin.ts`) to find the auth user by email or create a confirmed one (`email_confirm: true`), calls `admin_provision_property(...)`, revalidates `/admin`, and returns a success toast with the login details. A missing service-role key returns a clear Indonesian message instead of a 500. |
| 121 | **`admin_provision_property(...)` RPC** | Guarded by `is_platform_admin()` **or** service role (`auth.uid()` null). Creates the property with the requested subscription, seeds Meal Plans `RO`/`RB`, Rate Plans `BAR`/`CORP`/`PROMO`, Roles `Owner`/`Front Office`/`Housekeeping`/`Finance`, links `p_owner_user_id` as Owner in `property_memberships`, upserts `staff` only when absent, and sets `user_active_property` only when the user has no active branch — so a 2nd/3rd branch never hijacks the branch in use. |
| 122 | **`bootstrap_property(...)` (v1.12)** | Still self-registers a brand-new hotel (now also writing `property_memberships` + `user_active_property`), but an account that already holds an active membership **joins that branch** instead of opening a second hotel — the invited-staff first login path. |
| 123 | **Owner staff management (`/settings`)** | **Tim / Staf** lists the active property's memberships (name, email, role, `Aktif` / `Nonaktif`, `Anda` badge). **+ Tambah Staf** (Nama Lengkap, Email, Password Awal ≥ 6 chars, Role of this property) creates or reuses the auth account through the service role and links it with `owner_upsert_membership(...)`. Each row offers **Ubah Role** and **Nonaktifkan / Aktifkan**. |
| 124 | **`owner_upsert_membership(...)` RPC** | `SECURITY DEFINER`; requires `has_permission('settings.manage')` on `current_property_id()` and a role that belongs to that property (`ROLE_NOT_FOUND` otherwise). Keeps `staff` / `user_active_property` consistent when a membership is added, re-roled or deactivated, and refuses `CANNOT_DEACTIVATE_SELF` / `CANNOT_DEMOTE_SELF`. |

Implementation lives in `supabase/migrations/0017_multi_property_and_staff_management.sql`,
`src/lib/properties.ts`, `src/lib/team.ts`, `src/lib/supabase/admin.ts` (`requireSupabaseAdminClient`,
`findAuthUserByEmail`, `ensureAuthAccount`, `SERVICE_ROLE_MISSING_MESSAGE`),
`src/app/actions/property.ts`, `src/app/actions/settings.ts` (`createStaffMember`, `updateStaffRole`,
`setStaffActive`), `src/app/actions/platform.ts` (`adminProvisionProperty`),
`src/components/shell/property-switcher.tsx`, `src/components/shell/app-header.tsx`,
`src/components/shell/desktop-shell.tsx`, `src/components/billing/subscription-gate.tsx`,
`src/app/(app)/layout.tsx`, `src/app/(app)/settings/page.tsx`,
`src/app/(app)/settings/settings-client.tsx` (`TeamSection`), and `src/app/admin/admin-client.tsx`
(`ProvisionPartnerForm`).

**Non-goals for v1.12.0**: no cross-property consolidated reporting or MRR roll-up per owner group
(each branch keeps its own reports), no shared guest database across branches, no per-property billing
invoice grouping, no role inheritance between branches (each property keeps its own `roles`), no staff
invitation email (the Owner shares the credentials), no bulk staff import, no branch deletion or transfer
of ownership from the app, and no change to folio, shift, Night Audit, subscription pricing, or
reporting math.

### v1.12.1 — Full Room CRUD in Settings & Multi-Branch Staff Assignment for Owners (Previous Release)

Release v1.12.1 closes the two remaining gaps of the v1.12 line. **Settings → Kamar & Kategori** grows
from create-only into a full **Create / Read / Update / Delete** screen, and an Owner who runs **2+
branches** can assign one staff account to several branches from a single modal. One small migration
(`0018_multi_branch_staff_assign.sql`) adds a branch-scoped permission helper, the branch picker RPC and
a branch-scoped staff upsert. Room quota enforcement, Demo Mode, and every v1.0–v1.12.0 behaviour stay
untouched.

| # | Feature | Summary |
| --- | --- | --- |
| 125 | **`has_property_permission(p_property_id, p_permission)`** | `STABLE`, `SECURITY DEFINER`, `SET search_path = public`. Answers "does `auth.uid()` hold `p_permission` on **this** branch?" by reading an **active** `property_memberships` row joined to `roles` (`roles.permissions ? p_permission` or `roles.is_system_owner`). Unlike `has_permission()`, it never depends on the active branch. |
| 126 | **`list_manageable_properties()`** | `SECURITY DEFINER`, `SET search_path = public`. Returns `property_id`, `name`, `city`, `is_current` and a `roles` jsonb array of `{ id, name, is_system_owner }` for every branch where the caller holds `settings.manage`, ordered by name. Feeds the branch checkboxes **and** the role-name matching, without leaking other branches' data. |
| 127 | **`owner_upsert_branch_membership(p_property_id, p_user_id, p_role_id, p_full_name, p_email, p_is_active default true)`** | `SECURITY DEFINER`, `SET search_path = public`. Raises `PROPERTY_REQUIRED` / `FORBIDDEN` when `has_property_permission(p_property_id, 'settings.manage')` is false, `USER_NOT_FOUND`, `ROLE_NOT_FOUND` when the role belongs to another property, and `CANNOT_DEACTIVATE_SELF` / `CANNOT_DEMOTE_SELF` for the caller's own membership. Upserts `property_memberships` and keeps `staff` + `user_active_property` consistent with the same fallback logic as `owner_upsert_membership` in 0017. Ends with `NOTIFY pgrst, 'reload schema'`. |
| 128 | **Edit Kamar (`updateRoom`)** | Settings → Kamar card gains a pencil button that opens an edit sheet for **Nomor Kamar**, **Lantai**, and **Kategori / Tipe Kamar**. Server action validates a non-empty `room_number`, rejects duplicates inside the same `property_id` with *"Nomor kamar sudah digunakan di properti ini."*, and verifies `room_type_id` belongs to `current_property_id()`. Gated by `settings.manage`. |
| 129 | **Hapus Kamar (`deleteRoom`)** | Trash button opens a confirmation dialog. `CONFIRMED` / `IN_HOUSE` reservations block the delete (*"Kamar tidak dapat dihapus karena masih memiliki reservasi aktif."*); any historical reservation (`CHECKED_OUT` / `CANCELLED` / `NO_SHOW`) or `room_moves` entry blocks permanent deletion (*"Kamar sudah memiliki riwayat transaksi dan tidak dapat dihapus permanen. Ubah nomor/tipe atau set Out of Order jika sedang renovasi."*); a room with **0** reservations is deleted permanently after cleaning up orphan `housekeeping_logs`, so the subscription room quota frees up by 1 immediately. |
| 130 | **`rooms_update_settings` policy** | The v1.0 `rooms_update` policy only accepts the `rooms` permission while the Settings screen is gated by `settings.manage`; the additive policy lets either permission edit a room, so the app gate and RLS agree. |
| 131 | **Assign Cabang (Staff modal)** | With **1** manageable property the **+ Tambah Staf** form is unchanged. With **2+** branches an **Assign Cabang** section lists every manageable branch as a checkbox (active branch pre-checked and badged **Aktif**); the primary **Role** is matched by **name** to each checked branch, and a per-branch role dropdown appears only when that branch has no role with the same name. |
| 132 | **`createStaffMember` (multi-branch)** | Creates or reuses the auth user **once** through `SUPABASE_SERVICE_ROLE_KEY`, then calls `owner_upsert_branch_membership(...)` for every checked branch. A single branch keeps the v1.12.0 code path (`owner_upsert_membership`), so a database without 0018 still works. Success toast: *"Staf berhasil ditambahkan ke 2 cabang."* |
| 133 | **Edit Staf & Cabang (`saveStaffBranches`)** | Row action shown only for multi-branch Owners. Opens a sheet with the staff name, the active branch role picker and the branch checkboxes; the action updates the active membership through `owner_upsert_membership(...)` and adds the extra branches through `owner_upsert_branch_membership(...)`. Unticking a branch never revokes access — deactivation stays an explicit per-branch action. |

Implementation lives in `supabase/migrations/0018_multi_branch_staff_assign.sql`,
`src/lib/properties.ts` (`getManageableProperties`, `ManageableProperty`, `BranchRole`),
`src/app/actions/settings.ts` (`updateRoom`, `deleteRoom`, `createStaffMember`, `saveStaffBranches`,
`readBranchAssignments`, `upsertBranchMembership`), `src/app/(app)/settings/page.tsx`, and
`src/app/(app)/settings/settings-client.tsx` (`RoomSection`, `BranchAssignmentFields`, `AddStaffFields`,
`TeamSection`, the edit/delete room sheets and the edit staff sheet).

**Non-goals for v1.12.1**: no soft-delete or archive column for rooms (a used room is edited or set Out of
Order instead of deleted), no bulk room import/rename, no room-number renumbering cascade into historical
reservations, no deleting a room that has any transaction history, no revoking a membership by unticking
a branch checkbox, no cross-branch role inheritance (each property keeps its own `roles`), no invitation
email for the new staff account, and no change to folio, shift, Night Audit, subscription pricing, room
quota math, or reporting.

### v1.12.2 — Top-Right Avatar Profile Menu: Edit Full Name, Change Password & Sign Out (Previous Release)

Release v1.12.2 makes the initials avatar in the **top-right header** the account menu. One tap opens a
popover with the signed-in identity (name, email, role badge of the active branch), **Edit Profil**,
**Ubah Password**, and a red **Sign Out / Keluar** action. Staff can fix their own display name and rotate
their own password without `settings.manage` and without opening Settings → Tim. One small migration
(`0019_user_profile_update.sql`) adds the self-service rename RPC; the password never leaves Supabase
Auth. Multi-Property Switcher, Demo Mode, and every v1.0–v1.12.1 behaviour stay untouched.

| # | Feature | Summary |
| --- | --- | --- |
| 134 | **`update_my_profile(p_full_name text)`** | `SECURITY DEFINER`, `SET search_path = public`, granted to `authenticated` only. Raises `AUTH_REQUIRED` when `auth.uid()` is null and `FULL_NAME_REQUIRED` when `btrim(coalesce(p_full_name, '')) = ''`. Writes the trimmed name to `public.staff` (`where id = auth.uid()`) **and** every `public.property_memberships` row of the caller (`where user_id = auth.uid()`), so the name is identical in all branches. Returns `{ user_id, full_name }`. Ends with `NOTIFY pgrst, 'reload schema'`. |
| 135 | **Avatar profile popover (mobile & desktop)** | The circular initials button in the mobile header and the identity block in the desktop topbar are now buttons (`aria-haspopup="menu"`, `aria-expanded`). The popover shows **Nama Lengkap**, **Email**, and a **Role** badge for the active property, closes on outside click or `Escape`, and is capped to `max-w-[calc(100vw-2rem)]` so it never overflows a 390px screen. |
| 136 | **Edit Profil modal** | **Nama Lengkap** (required, trimmed) plus a disabled **Email** field with the note *"Email login tidak dapat diubah di sini."* Submit runs `updateMyProfile`, which calls the RPC, then `supabase.auth.updateUser({ data: { full_name } })`, then `router.refresh()` so the header initials and name update immediately. Success toast: *"Nama lengkap berhasil diperbarui."* |
| 137 | **Ubah Password modal** | Three fields with an eye show/hide toggle each: **Password Saat Ini**, **Password Baru** (minimum 6 characters), **Konfirmasi Password Baru**. `changeMyPassword` re-authenticates with `signInWithPassword({ email, password: currentPassword })` **before** writing; a mismatch returns *"Password saat ini tidak sesuai."* and changes nothing. A verified submit calls `supabase.auth.updateUser({ password })`, shows *"Password berhasil diperbarui."*, and closes the modal. |
| 138 | **Sign Out / Keluar** | Red action at the bottom of the popover, separated by a divider, submits the existing `signOut` server action: Supabase Auth `signOut()` followed by a clean `redirect("/login")`. |
| 139 | **Demo Mode** | The popover opens normally with the seeded identity and a **Mode Demo** badge, but both modals render only a polite notice — *"Perubahan profil tidak tersedia di Mode Demo."* / *"Ubah password tidak tersedia di Mode Demo."* — instead of a form, so the seeded workspace stays read-only and never crashes. |

Implementation lives in `supabase/migrations/0019_user_profile_update.sql`,
`src/app/actions/profile.ts` (`updateMyProfile`, `changeMyPassword`),
`src/components/shell/profile-menu.tsx` (`ProfileMenu`, `PasswordField`), with the wiring in
`src/components/shell/app-header.tsx`, `src/components/shell/desktop-shell.tsx` (`DesktopTopbar`) and
`src/app/(app)/layout.tsx`.

**Non-goals for v1.12.2**: no email change or email-verification flow from the app, no password reset by
email, no two-factor authentication, no avatar photo upload (initials stay generated from the name), no
editing another staff member's profile from this menu (Owner-side staff editing stays in Settings → Tim),
no per-branch display names (one name for all branches), no password history, strength meter, or forced
rotation, and no change to roles, permissions, `current_property_id()`, folio, shift, Night Audit,
subscription, or reporting.

### v1.13.0 — Reservation Confirmation PDF, `Kirim Bill (WA)` Rename, Per-Night Rate Override & OTA Rate Confidentiality (Previous Release)

Release v1.13.0 fixes three front-desk frictions in one drop. A stay can now be **priced per night**
(weekday vs weekend, a discounted mid-week night, a corporate slab) without splitting the reservation;
the `Salin Konfirmasi WA` button becomes a print-ready **`Konfirmasi Reservasi`** letter with
**`Cetak / Simpan PDF`**, while the WhatsApp action is renamed **`Kirim Bill (WA)`** so nobody confuses
a confirmation with a bill; and **OTA room rates stop leaking** onto every document the guest can see —
they print `OTA` instead of Rupiah while extra charges stay fully visible. One small migration
(`0020_nightly_rates.sql`), no change to internal Finance/Income Audit revenue, and **Demo Mode** stays
read-only but ships a mixed-price sample stay.

| # | Feature | Summary |
| --- | --- | --- |
| 140 | **`reservations.nightly_rates` (jsonb, nullable)** | Ordered array `{ "date": "YYYY-MM-DD", "rate": number }`, one entry per night, written only when the nights actually differ. `null` keeps the v1.0–v1.12.2 behaviour (one flat `room_rate` × nights). A check constraint `nightly_rates is null or jsonb_typeof(nightly_rates) = 'array'` rejects a malformed payload, and the migration ends with `notify pgrst, 'reload schema';`. |
| 141 | **`Atur Harga per Malam` (New & Edit Reservation)** | For stays of **2+ nights** the rate block gains a collapsible **`Atur Harga per Malam`** toggle; a 1-night stay keeps the compact single rate field. Expanded, it lists every night (`Malam 1 • 11 Des`, `Malam 2 • 12 Des`, …) pre-filled with the computed nightly rate, plus a **`Samakan semua malam`** reset and a live **`Total Harga Kamar`** equal to the sum of the nights. |
| 142 | **Nightly pricing engine (`src/lib/nightly.ts`)** | Pure helpers shared by the form, the server actions, the demo seed, and every printed document: `stayDates`, `nightlyBreakdown`, `hasVaryingNightlyRates`, `sumNightlyRates`, `averageNightlyRate`, `normaliseNightlyRates`, `parseNightlyRatesPayload`, `alignNightlyRates`, `nightlyRatesSignature`, and `resolveNightlyPricing`. `alignNightlyRates` maps a submitted payload onto the stay's own window (unknown dates dropped, missing nights fall back to the base rate), so a stale or tampered list can never move money between nights. |
| 143 | **`resolveNightlyPricing` contract** | Collapses the aligned list into what the row stores: `nightly_rates` (only when the nights differ), `room_rate` = **average** night, `room_total` = **sum of nights**. Service charge, PB1, and `total_amount` keep flowing through the existing `src/lib/charges.ts` math, so no report formula changes. |
| 144 | **Persisted by every write path** | `createBooking`, `extendStay`/`updateCheckOut` (extension keeps the priced nights and appends new ones) and `updateReservation` (state-aware edit) all read, align and persist `nightly_rates`, and log the change in `reservation_change_logs` like every other money edit. |
| 145 | **Per-night breakdown on guest bills** | When the nights differ, the Print Bill / Folio tamu and the Konfirmasi Reservasi print a clean **per-night table** (Malam, Tanggal, Tarif) and one aggregated room line; when every night costs the same, the documents keep the standard single summary line. |
| 146 | **`Konfirmasi Reservasi` (PDF) replaces `Salin Konfirmasi WA`** | The folio header action opens **`ReservationConfirmationSheet`** — an A4/A5 print-preview with **`Cetak / Simpan PDF`** (`window.print()`). Content: property header (name, legal name, city/address, phone/email), title **`KONFIRMASI RESERVASI`**, Booking Code, status badge, guest name, phone, ID/KTP/Passport, nationality, guarantee, segment/source, Check-In `14:00` & Check-Out `12:00`, duration, adults/children, room category, room number (or *"Ditentukan saat check-in"*), meal plan, rate plan, special notes, and a **Ringkasan Tarif & Pembayaran** block with signature lines for guest and front office. |
| 147 | **Dedicated print CSS** | `#reservation-confirmation-print` in `src/app/globals.css` hides the app shell (header, sidebar, buttons, overlay) in `@media print`, so only the letter reaches the paper — no clipped tables, no stray `Rp 0`, no dark overlay bleeding onto A4. |
| 148 | **`Kirim WA` renamed to `Kirim Bill (WA)`** | Same `wa.me` link, same `buildReceiptText` message, clearer label: front office immediately knows the WhatsApp action sends the **bill summary**, not the booking confirmation. |
| 149 | **`isOtaReservation()` + `OTA_RATE_LABEL` (`src/lib/ota.ts`)** | One shared definition of "this stay is sold by a channel": `segment === 'OTA'`, `source === 'OTA'`, or a non-empty `ota_name`. `OTA_RATE_LABEL = "OTA"` is the only string guest documents may show in place of the room rate. |
| 150 | **OTA masking on all four guest documents** | Konfirmasi Reservasi, Registration Card (screen + print, including the public `/sign/[token]` page), Print Bill / Folio tamu, and the **Kirim Bill (WA)** text print **`OTA`** for the room rate and room subtotal — never Rupiah, never `Rp 0`. Extra charges (F&B, laundry, extra bed, …) stay in full Rupiah, with a subtotal/balance for what the guest actually pays at the hotel. |
| 151 | **Internal views untouched** | Reservation form inputs, internal Folio/Cashier totals, Finance, Income Audit, and every revenue report keep reading the real `room_rate`, `room_total`, and `nightly_rates` — the actual net OTA room revenue is unchanged. |
| 152 | **`get_signature_request()` returns `ota`** | The RPC now also exposes the channel flag so the public signing page applies the same masking rule; the token exchange, expiry and signature upload logic are untouched. |
| 153 | **Demo Mode** | The seeded dataset gains a 3-night stay with weekday + weekend prices (`nightly_rates` filled, `room_rate` = average), so the per-night editor, the confirmation sheet, and the OTA masking can be tried without Supabase. Demo stays read-only. |

Implementation lives in `supabase/migrations/0020_nightly_rates.sql`, `src/lib/nightly.ts`,
`src/lib/ota.ts`, `src/lib/types.ts` (`NightlyRate`, `Reservation.nightly_rates`, `SignatureSummary.ota`),
`src/lib/data.ts`, `src/lib/demo-data.ts`, `src/app/actions/bookings.ts` (`createBooking`,
`updateCheckOut`), `src/app/actions/reservation-admin.ts` (`updateReservation`),
`src/components/reservations/nightly-rate-editor.tsx`,
`src/components/reservations/reservation-modal.tsx`,
`src/components/reservations/edit-reservation-sheet.tsx`, `src/lib/receipt.ts` (`buildReceiptText`),
`src/app/(app)/reservations/[id]/reservation-confirmation-sheet.tsx`,
`src/app/(app)/reservations/[id]/invoice-sheet.tsx`,
`src/app/(app)/reservations/[id]/registration-card-sheet.tsx`,
`src/app/(app)/reservations/[id]/folio-client.tsx`,
`src/components/signatures/registration-card-summary.tsx`, `src/app/sign/[token]/page.tsx`, and
`src/app/globals.css`.

**Non-goals for v1.13.0**: no splitting a reservation into multiple bookings, no seasonal or
date-range rate calendar (only the nights of one stay are priced), no automatic weekend surcharge
(staff still types each night), no change to `run_night_audit()` — Night Audit keeps posting one room
charge per night from `room_total` — no server-side PDF generation or archived PDF storage (still
browser Print → Save as PDF), no email/WhatsApp API integration (still a `wa.me` deep link), no OTA
rate import from the channel manager, no hiding of extra charges on OTA stays (the guest must see what
they pay at the hotel), and no change to folio windows, split bill, shift, subscription, or reporting
math.

### v1.13.1 — Manual vs Auto Night Audit Mode + Indonesian Timezone Selector (WIB/WITA/WIT) (Previous Release)

Release v1.13.1 removes the one task that still required a human at midnight. A property can now run
Night Audit in **two modes**: **`MANUAL`** (unchanged v1.0–v1.13.0 behaviour, staff presses
`Jalankan Night Audit`) or **`AUTO`**, where the business date rolls itself forward right after
**00:00 in the hotel's own timezone** — without closing an open cashier shift and without marking
un-checked-in `CONFIRMED` arrivals as no-shows, so the morning team still finds both where they left
them. In the same drop, every property is created with one of Indonesia's three real timezones
(**WIB / WITA / WIT**) instead of a hardcoded Jakarta clock. One migration
(`0021_auto_night_audit_and_timezone.sql`), no change to the manual audit math, revenue reporting, or
**Demo Mode** (which stays `MANUAL` and read-only).

| # | Feature | Summary |
| --- | --- | --- |
| 154 | **`properties.night_audit_mode`** | `text not null default 'MANUAL'` plus check constraint `night_audit_mode in ('MANUAL', 'AUTO')`. Existing properties keep the historical manual behaviour on upgrade. |
| 155 | **`properties.timezone` for Indonesia** | Default `'Asia/Jakarta'`; the three supported zones are `Asia/Jakarta` (WIB), `Asia/Makassar` (WITA) and `Asia/Jayapura` (WIT). A `properties_timezone_check` constraint is installed **only when** every existing row is already inside that set, so a legacy zone can never break the migration. |
| 156 | **`night_audits.run_by_label`** | `text not null default 'Manual'`; automated rows store **`Auto System`**, so the history list and any export can tell a system rollover from a staff audit. `run_night_audit()` is untouched and keeps writing the default. |
| 157 | **RPC `run_auto_night_audit_for_property(p_property_id uuid)`** | `security definer`, `set search_path = public`. Runs only when `night_audit_mode = 'AUTO'` **and** `subscription_status in ('TRIAL','ACTIVE')`, takes `pg_advisory_xact_lock()` on the property hash **and** locks the `properties` row, then loops `while current_business_date < (now() at time zone timezone)::date` — one day per iteration (max 60 days per call as a runaway guard). Each iteration posts the room nights, snapshots the Manager Flash Report values and advances `current_business_date + 1`. |
| 158 | **Auto rollover never blocks on the morning** | Open cashier shifts are neither closed nor waited for, and `CONFIRMED` arrivals for the closed day are **left as `CONFIRMED`** (the manual audit marks them `NO_SHOW`) so Front Office decides check-in vs no-show with the guest in front of them. |
| 159 | **RPC `run_due_auto_night_audits()`** | `security definer`; sweeps every `AUTO` property where `(now() at time zone timezone)::date > current_business_date` and calls the per-property RPC. Each property runs in its own sub-block, so one failure never aborts the sweep. |
| 160 | **RPC `ensure_auto_night_audit()`** | `security definer`, granted to `authenticated`; resolves `current_property_id()` and calls the per-property RPC. This is the **auto-catch-up** used by the partner app, so a hotel whose cron never fired still starts the day correctly the moment staff open the app. |
| 161 | **Guarded `pg_cron` schedule** | `'5 * * * *'` (every hour at minute 05) covers WIT, WITA and WIB midnights within one hour. The whole block sits in `do $$ … exception when others then … end $$;`, so the migration succeeds on a Supabase project where `pg_cron` is not enabled. Migration ends with `notify pgrst, 'reload schema';`. |
| 162 | **Onboarding + `/admin` pick the schedule** | Self-registration (`/register`) and **`/admin` → `+ Tambah Hotel Partner`** gain **Zona Waktu** (`WIB — Waktu Indonesia Barat (Asia/Jakarta)` default, `WITA — Waktu Indonesia Tengah (Asia/Makassar)`, `WIT — Waktu Indonesia Timur (Asia/Jayapura)`) and **Mode Night Audit** (`Manual` / `Otomatis (00:00 Lokal)`), each with a one-line helper explaining that open shifts and un-checked-in guests are left for the morning team. |
| 163 | **`bootstrap_property(…, p_timezone, p_night_audit_mode)` and `admin_provision_property(…, p_timezone, p_night_audit_mode)`** | Both default to `'Asia/Jakarta'` / `'MANUAL'`, so every existing caller keeps working. Values are validated (`INVALID_TIMEZONE`, `INVALID_NIGHT_AUDIT_MODE`) and `current_business_date` is initialised as `(now() at time zone v_timezone)::date`. Old signatures are dropped first, exactly like `0016`, so named-argument PostgREST calls stay unambiguous. |
| 164 | **Settings → Profil properti** | Owners (`settings.manage`) can now view **and** update **Zona waktu** and **Mode Night Audit**, with the helper note about `AUTO`. Only a changed value is written, and `current_business_date` stays read-only behind `protect_business_date()`. |
| 165 | **Auto-catch-up in the app loader** | `src/app/(app)/layout.tsx` calls `ensureAutoNightAudit(viewer)` before any business-date-dependent data is read, only when **not** in Demo Mode and the active property is `AUTO`. The RPC result patches the per-request viewer, so the header badge and every page render the synced date; an RPC error (pre-0021 database) is ignored and never blocks the app. |
| 166 | **Night Audit screen indicator** | The Night Audit tab shows a subtle badge `Night Audit: Otomatis (WIB)` / `Night Audit: Manual` (zone from the property timezone) and the history list renders `Auto System` vs `Manual` instead of a generic "Selesai". |
| 167 | **Demo Mode intact** | The seeded workspace stays `MANUAL`, read-only, with `run_by_label: "Manual"`; the AUTO badge and `Auto System` rows can be previewed by switching the property mode, but demo data never calls the RPC. |

Implementation lives in `supabase/migrations/0021_auto_night_audit_and_timezone.sql`,
`src/lib/timezones.ts` (`TIMEZONE_OPTIONS`, `NIGHT_AUDIT_MODE_OPTIONS`, `isIndonesianTimezone`,
`isNightAuditMode`, `nightAuditModeOf`, `nightAuditModeLabel`), `src/lib/night-audit.ts`
(`ensureAutoNightAudit`), `src/lib/types.ts` (`NightAuditMode`, `IndonesianTimezone`,
`Property.night_audit_mode`, `FinanceData.nightAuditMode`, `NightAudit.run_by_label`),
`src/lib/auth.ts`, `src/lib/selectors.ts` (`buildFinance`), `src/lib/demo-data.ts`,
`src/app/(app)/layout.tsx`, `src/app/(app)/finance/night-audit-panel.tsx`,
`src/app/(app)/settings/settings-client.tsx`, `src/app/actions/settings.ts` (`updatePropertyProfile`),
`src/app/actions/auth.ts` (`signUp`), `src/app/actions/platform.ts` (`adminProvisionProperty`),
`src/components/auth/register-form.tsx`, `src/app/admin/admin-client.tsx`.

**Non-goals for v1.13.1**: no arbitrary IANA timezone input (Indonesia's three zones only, enforced
by RPC validation and a data-safe constraint), no per-branch different timezone within one property,
no forced shift close before the automatic rollover (open shifts simply stay open), no automatic
no-show marking in `AUTO` mode (deliberate: it is a Front Office decision), no retroactive rewrite of
historical `night_audits` rows (`run_by_label` defaults to `Manual` for all existing rows), no change
to `run_night_audit()`, `enforce_posting_date_lock()`, `protect_business_date()`, folio, split bill,
tax math, subscription billing, or reporting formulas, no channel-manager or API surface change, and no
change to Demo Mode behaviour.

### v1.13.2 — Standardised Hotel Booking Sources (Previous Release)

Release v1.13.2 gives the front desk one vocabulary for **where a booking came from**. Before it,
`reservations.source` was a three-value enum (`WALK_IN`, `DIRECT_WA`, `OTA`), the arrival card printed a
hardcoded `Walk-in Lobby` badge, and the **Komposisi Sumber Tamu** report listed raw keys next to OTA
channel names. Now there are **eight standard hospitality sources**, one shared formatter, and the same
clean label in the modal, the Today cards, the reservation detail, every guest document, and the report.
**Market Segment stays independent**: it answers *who the guest is*, the source answers *which door the
booking came through*. One migration (`0022_booking_sources.sql`), no change to pricing, folio, shift,
Night Audit, or the v1.13.0 OTA rate confidentiality rules.

| # | Feature | Summary |
| --- | --- | --- |
| 168 | **`reservations.source` → 8 values** | `WALK_IN`, `PHONE_WA`, `EMAIL`, `WEBSITE`, `SOCIAL_MEDIA`, `SALES`, `TRAVEL_AGENT`, `OTA`. The column leaves the `public.booking_source` enum and becomes `text not null default 'WALK_IN'` guarded by `reservations_source_check`, so the vocabulary can grow without an enum migration. |
| 169 | **Legacy keys normalised** | `DIRECT_WA` (the v1.0–v1.13.1 WhatsApp/phone key) becomes `PHONE_WA`; stray aliases (`WA`, `WHATSAPP`, `PHONE`, `CHANNEL`, `AGENT`, `SOCIAL`, `WEB`, `DIRECT`, …) are mapped onto the closest new source, and values are upper-cased/trimmed. Existing `WALK_IN` and `OTA` rows stay 100% valid. |
| 170 | **Idempotent, data-safe migration** | `0022` drops any previous `reservations_source_check`, converts the column to `text` only when it is still an enum, normalises legacy rows, then installs the constraint. Installation is skipped with a `raise notice` if an unknown source value survives — the same guard pattern as `0021` — so one odd legacy row can never fail the migration. Re-runnable, ends with `notify pgrst, 'reload schema';`. |
| 171 | **`src/lib/booking-sources.ts`** | Single source of truth: `BOOKING_SOURCES` (key + label + hint), `ALL_BOOKING_SOURCES`, `DEFAULT_BOOKING_SOURCE`, `OTA_PRESETS` (`Tiket.com`, `Traveloka`, `Agoda`, `Booking.com`, `Airbnb`, `Expedia`, `Trip.com`, `Pegipegi`), `isBookingSource()`, and `formatBookingSource(source, otaName)`. `OTA` renders the channel name (falling back to `OTA`); every other key renders its label, so `WALK_IN` / `PHONE_WA` never reach the UI. |
| 172 | **Sumber Booking in the reservation modal** | New dropdown with all eight options, default `Walk-In`, placed under **Segmen Pasar**. Selecting `OTA` reveals **Nama OTA** (required, with quick-pick suggestions) and auto-switches the segment to `OTA`; the segment stays editable, and switching to any other source clears the OTA name. `createBooking` validates with `isBookingSource()` and persists `source` + `ota_name`. |
| 173 | **Sumber Booking in Edit Reservasi** | The same selector loads the stored value, is persisted by `updateReservation`, and `source` / `ota_name` diffs are written to `reservation_change_logs`. OTA validation now follows the **source** (not the segment), mirroring the modal. |
| 174 | **Today cards & reservation detail** | `SourceBadge` renders `formatBookingSource()`, so arrivals show `Walk-In`, `Phone / WA`, `Direct Website`, `Sales`, `Travel Agent`, or the channel name. The hardcoded `Walk-in Lobby` badge is removed and the Today channel legend counts the three busiest sources of the day. |
| 175 | **Guest documents** | Registration Card, Reservation Confirmation (PDF) and the folio's **Informasi Reservasi** block print the same label instead of `source.replaceAll("_", " ")`. OTA rate masking (v1.13.0) is untouched. |
| 176 | **Reports → Komposisi Sumber Tamu** | `buildReport("occupancy")` groups by formatted label — OTA split per channel, other sources grouped per label — with columns **Sumber Booking • Reservasi • Room nights • Revenue**, sorted by revenue. The occupancy *Reservation detail* and revenue *Room Revenue Breakdown* tables use the same column vocabulary. |
| 177 | **Demo Mode intact** | Demo data seeds all eight sources (including a `Sales`, a `Travel Agent`, a `Direct Website`, a `Social Media` and an `Email` booking) and stays read-only; no RPC, server action, or Supabase write runs in demo. |
| 178 | **Channel manager unchanged** | `cm_ingest_booking()` still writes `source = 'OTA'` with `ota_name` from the webhook payload, so ingested OTA bookings immediately show the correct channel label. |

Implementation lives in `supabase/migrations/0022_booking_sources.sql`, `src/lib/booking-sources.ts`,
`src/lib/types.ts` (`BookingSource`), `src/lib/selectors.ts` (`buildReport`), `src/lib/demo-data.ts`,
`src/components/ui/badge.tsx` (`SourceBadge`), `src/components/reservations/reservation-modal.tsx`,
`src/components/reservations/edit-reservation-sheet.tsx`, `src/app/actions/bookings.ts`
(`createBooking`), `src/app/actions/reservation-admin.ts` (`updateReservation`),
`src/app/(app)/dashboard/dashboard-client.tsx`, `src/app/(app)/reservations/[id]/folio-client.tsx`,
`src/app/(app)/reservations/[id]/registration-card-sheet.tsx`,
`src/app/(app)/reservations/[id]/reservation-confirmation-sheet.tsx`.

**Non-goals for v1.13.2**: no per-property custom source list (the eight are fixed by the check
constraint), no source-level revenue sharing or commission tracking, no automatic source detection from
the channel-manager payload (`cm_ingest_booking()` keeps writing `OTA`), no renaming or merging of
`market segment`, no rewriting of historic `ota_name` values, and no change to `run_night_audit()`,
Night Audit modes, folio windows, shift handover, subscription, or reporting math.

### v1.15.0 — Hospitality Front Office Cashier & Shift SOP (Mid-Shift Cash Drop, City Ledger, Refund, Close-Shift Checklist, per-Shift Sales/Cashier Summary, EOD Bundle) + Guest Invoice Void Fix (Current Release)

Release v1.15.0 makes the cashier drawer behave like a real hotel cash office instead of a single
start-to-finish counter. Until now cash could only leave the drawer in one place — when the shift was
closed — so a long or busy shift had no way to move cash into the safe, and a settlement that was
billed to a company (City Ledger) or a deposit returned to a guest (refund) had no home in the payment
vocabulary: `CITY_LEDGER` did not exist, `payments.is_refund` did not exist, and the close-shift modal
subtracted the float from the counted cash with no written trail and no mandatory checks. v1.15.0
adds **mid-shift cash drops** (`Setor Brankas`) stored in `public.shift_cash_drops` with envelope
number and witness name, **`CITY_LEDGER`** as a first-class payment channel, **refunds** tracked
separately through `payments.is_refund` with a mandatory reason, and a **close-shift SOP** that
separates the **Modal Awal** kept in the drawer from the **Uang Setoran** sealed in the envelope,
requires a written **Alasan Selisih** whenever the counted cash is over or short, and blocks the
**Tutup Shift** button until all five SOP checks are ticked (enforced again server-side). Two printable
documents ship with it — **Sales Summary per Shift** (non-void charges per category plus an internal
void/rebate line) and **Cashier Summary per Shift** (inflows and refunds per method, cash float, drops,
remittance, variance and three signature blocks) — and Night Audit gains an **EOD Bundle** that
consolidates every shift of one business date into a single accounting-ready PDF. The release also
fixes a customer-facing accounting bug: the **Guest Invoice / PDF Invoice now hides voided charges**
(`is_voided = true`) from lines, subtotal, tax and grand total, while **Rebate** rows stay visible as
negative line items and the internal Folio keeps showing voided rows with strikethrough + **VOID**.

| # | Feature | Summary |
| --- | --- | --- |
| 236 | **`public.shift_cash_drops`** | New table: `id`, `property_id` (FK, cascade), `shift_id` (FK `shift` cascade), `amount numeric(14,2) check (amount > 0)`, `envelope_number`, `notes`, `dropped_by`, `witness_name`, `created_at`. Indexed by `(shift_id, created_at)` and `(property_id, created_at desc)`; RLS `property_id = public.current_property_id()` for `select/insert/update` (needs `fo.actions` \| `finance` \| `settings.manage`) and `delete` (needs `finance` \| `settings.manage`). |
| 237 | **`payments.method` accepts `CITY_LEDGER`** | The legacy `public.payment_method` enum column is converted to `text` guarded by `payments_method_check` (same pattern as `reservations.source` in 0022) listing `CASH`, `TRANSFER`, `QRIS`, `EDC`, `CITY_LEDGER`, `OTA_COLLECT`, `DEPOSIT`, `DEPOSIT_REFUND`; the enum itself also gains `CITY_LEDGER` for partner integrations. Legacy rows never violate the constraint (the check is only installed when every stored value fits). |
| 238 | **`payments.is_refund` + guaranteed `shift_id`** | `is_refund boolean not null default false` marks money paid back to the guest, and `shift_id` is added when missing with FK `references public.shifts (id) on delete set null`, plus an index on `(shift_id, is_refund)`, so every payment or refund is attributable to a drawer shift. |
| 239 | **Shift close audit columns** | `public.shifts` gains `cash_float_retained`, `remittance_amount`, `cash_drop_total`, `variance_amount` (`numeric(14,2) not null default 0`), `variance_note text` and `closing_checklist jsonb`; closed legacy shifts are backfilled from `cash_drop` / `cash_float` / `opening_cash` / `variance` without touching the verification workflow. |
| 240 | **Night Audit cashier summary** | `run_night_audit()` and `run_auto_night_audit_for_property(uuid)` are re-created with the v1.14.3 body plus `cashier_summary` keys `CITY_LEDGER` (gross inflow, refunds excluded) and `REFUND` (gross refunds of the business date). `CASH`, `QRIS`, `TRANSFER` and `EDC` keep their names and now exclude refunds, so history stays readable and Manager Flash Reports gain two chips. |
| 241 | **Mid-Shift Cash Drop UI** | Active-shift panel (`/finance`, desktop + mobile) shows a **Mid-Shift Cash Drop** card with the running total, the drop history (envelope, witness, time) and a **Cash Drop** button opening a compact modal: `Nominal Drop`, `No. Amplop (opsional)`, `Nama Saksi/Supervisor`, `Catatan`, with live `Modal Awal (Float)` / `Ekspektasi di Laci` context. `recordCashDrop` refuses non-positive amounts, closed shifts, and amounts above the expected drawer, then refreshes `shifts.cash_drop_total`. |
| 242 | **City Ledger in the payment modal** | `CITY_LEDGER` sits next to Cash / Transfer / QRIS / EDC with a note that it is billed to the company and collected through Finance AR, not drawer cash. `recordPayment` validates it against the shared method list. |
| 243 | **Catat Refund** | A **Catat Refund (uang kembali ke tamu)** toggle restricts the method list to `CASH`, `TRANSFER`, `QRIS`, `EDC`, requires a non-empty `refundReason`, stores `is_refund = true` with `notes = "Refund: <reason>"`, renders red minus rows in the folio payment list, and deducts the refund from the expected drawer / remittance when paid in cash. |
| 244 | **Close Shift — Modal vs Setoran** | The close-shift sheet shows the live system reference (cash in, cash refunds, mid-shift drops, **Ekspektasi Tunai di Laci** = float + cash in − refunds − drops, **Ekspektasi Uang Setoran** = cash in − refunds − drops, plus non-cash per method), an editable **Modal Awal yang Ditinggal di Laci**, and a summary **Uang Fisik → Modal Awal tetap di laci → Uang Setoran (Amplop)** where `remittance = max(0, actual − retained float)`. |
| 245 | **Mandatory variance note** | When the counted cash differs from the expectation, the sheet shows an Over/Short banner and a required **Alasan Selisih (Over/Short)** textarea; `closeShift` recomputes the variance from the database (payments + drops) and rejects the submission with *"Selisih … wajib diberi Alasan Selisih"* when the note is missing. |
| 246 | **5-point SOP closing checklist** | `SHIFT_CLOSING_CHECKLIST` (sales posting vs Sales Summary, EDC settlement vs Cashier Summary, physical cash vs cash float, sealed remittance envelope in the drop box, ready to close and log out) is required in full: the **Tutup Shift** button stays disabled until every box is ticked **and** `closeShift` re-validates the payload, storing `closing_checklist = { items, all_checked, submitted_at }`. |
| 247 | **Sales Summary per Shift** | Printable/PDF document: non-void `folio_charges` posted during the shift grouped by category (`ROOM`, `FNB`, `LAUNDRY`, `EXTRA`, …) with nett / service + PB1 / total per category and a compact internal **Void** and **Rebate** line for audit transparency. |
| 248 | **Cashier Summary per Shift** | Printable/PDF document: cash float, cash in, cash refunds, mid-shift drops, expected drawer, counted cash, remittance, variance + note, inflow/refund/net per method (`CASH`, `EDC`, `QRIS`, `TRANSFER`, `CITY_LEDGER`, …), the drop table, the transaction listing and the **5-point checklist**, closed by three signature blocks — **Diserahkan Oleh — Kasir Shift**, **Diperiksa Oleh — Supervisor / Shift Berikutnya**, **Diterima Oleh — Night Audit / Accounting**. |
| 249 | **EOD Bundle (Night Audit)** | A **Cetak / PDF Laporan Gabungan Harian (EOD Bundle)** card on the Night Audit tab takes a `business_date` and renders one accounting-ready document: consolidated Sales Summary (with void/rebate line), consolidated Cashier Summary per method, daily cash reconciliation, per-shift breakdown (cashier, status, cash, refunds, drops, remittance, variance) with the written variance notes, and signature blocks. Uncounted shifts render `—`, never Rp 0. |
| 250 | **Guest Invoice hides voided charges** | `invoiceTotals()` in `invoice-sheet.tsx` filters `is_voided = true` before computing lines, subtotal, service charge, PB1 and grand total, and no longer treats a voided room-night row as an already posted night for the pro-forma. **Rebate** rows (`is_rebate = true`) stay visible as negative lines. The internal Folio keeps voided rows with strikethrough + **VOID**. |
| 251 | **Shift report CSV** | The CSV/Excel export gains refund columns per method, cash float / refunds / drops / remittance / variance note, the non-void sales summary with void + rebate lines, the cash-drop table and the checklist status per point. |
| 252 | **Demo Mode intact** | The demo dataset seeds one mid-shift drop (ENV-001), one `CITY_LEDGER` payment, one cash refund, and a closed shift carrying `cash_float_retained`, `remittance_amount`, `variance_amount`, `variance_note` and a completed checklist, so every new screen and report is demonstrable without Supabase. Writes still return the read-only demo message. |

Implementation lives in `supabase/migrations/0026_cashier_shift_sop.sql`,
`src/app/actions/finance.ts` (`recordCashDrop`, `closeShift`, `getEodBundleAction`),
`src/app/actions/bookings.ts` (`recordPayment`), `src/lib/shift.ts` (`shiftCashFloat`,
`buildShiftCashReference`, `buildShiftReport`, `buildShiftSalesSummary`, `buildEodBundle`,
`SHIFT_CLOSING_CHECKLIST`), `src/lib/folio.ts` (`PaymentLike`, `creditTotals`), `src/lib/data.ts`
(`getShiftReport`, `getEodBundle`, cash-drop loading), `src/components/finance/cash-drop-sheet.tsx`,
`src/components/finance/close-shift-sheet.tsx`, `src/components/finance/shift-report-sheet.tsx`,
`src/components/finance/eod-bundle-sheet.tsx`, `src/app/(app)/finance/finance-client.tsx`,
`src/app/(app)/finance/night-audit-panel.tsx`, `src/app/(app)/reservations/[id]/folio-client.tsx`,
`src/app/(app)/reservations/[id]/invoice-sheet.tsx`, `src/lib/shift-report-csv.ts`, and the print rule
`#eod-bundle-print` in `src/app/globals.css`.

**Non-goals for v1.15.0**: no city-ledger invoice generator or AR statement (a `CITY_LEDGER` payment
credits the folio and is reported per shift; collection stays in Finance → Piutang), no automatic
receivable row per City Ledger payment, no partial-refund workflow against a specific payment row, no
editing or deleting a cash drop after it is sealed (only `finance` / `settings.manage` can delete),
no cash-denomination OCR, no re-posting or reclassification of historic `cashier_summary` rows, and no
change to tax math, folio windows, per-night pricing, Night Audit posting, OTA rate confidentiality,
subscription gating, or the Manager Flash Report formulas.

### v1.14.3 — Exact Per-Night Rate Posting in Night Audit, Locked Past/Posted Nights in Edit Reservation & In-House Per-Night UI Sync (Previous Release)

Release v1.14.3 closes the gap between what the guest is charged per night and what Night Audit posts.
Until now both Night Audit writers posted the **stay average**: `room_total / nights` for the net room
charge and `(service_charge + pb1) / nights` for the tax, so a stay sold at Rp 350.000 for the first
night and Rp 250.000 for the second produced two identical Rp 300.000 nights. Daily revenue, ARR and
RevPAR per night could never match the guest's bill. Each night is now priced from the stored
per-night breakdown (`reservations.nightly_rates`) — ISO date match first, night index
`business_date - check_in` second, and a clean fallback to
`coalesce(room_rate, round(room_total / greatest(nights, 1), 2))` for flat-rate stays or an overstay
past the end of the breakdown — and both `amount` and `tax_amount` are scaled proportionally to that
night's rate. The same drop locks what Night Audit already owns: in Edit Reservation, every night
before `properties.current_business_date` or already carrying an active `is_room_night_charge` folio
row renders read-only with a **Terkunci • Sudah di-posting** badge, **Samakan semua malam** only
touches the unlocked nights, and `updateReservation` enforces the same rule server-side, rebuilding
`room_total`, service charge, PB1 and `total_amount` from the combined locked + edited nights. Finally,
the flat **Tarif per Malam (Rp)** input is hidden behind a read-only **Tarif Kustom per Malam** pill
whenever the per-night list is open or the nights differ — including on `IN_HOUSE` and `CONFIRMED`
reservations — so two conflicting rate inputs can no longer appear in the same modal.

| # | Feature | Summary |
| --- | --- | --- |
| 223 | **`public.reservation_night_rate(reservation, business_date)`** | `IMMUTABLE` SQL helper returning the net room price of one hotel night: exact ISO date match inside `reservations.nightly_rates`, then the positional night index `(business_date - check_in) + 1` (also covers arrays of bare numbers), then `coalesce(room_rate, round(room_total / greatest(nights, 1), 2))`. Non-array payloads and non-numeric rates are ignored instead of raising, so a malformed row can never block a rollover. `EXECUTE` granted to `authenticated, service_role`. |
| 224 | **`run_night_audit()` v1.14.3** | The daily `ROOM` line is now built from `reservation_night_rate()`: `unit_price` = the night's own rate, `amount = round((room_total / nights) × share, 2)`, `tax_amount = round(((service_charge + pb1) / nights) × share, 2)` with `share = night_rate / coalesce(room_rate, room_total / nights)`. Flat stays keep `share = 1`, so v1.14.2 numbers are reproduced exactly; the sum over all nights still equals `reservations.total_amount`. |
| 225 | **`run_auto_night_audit_for_property(uuid)` v1.14.3** | The AUTO loop uses the same pricing expression per closed business date, so a multi-day catch-up posts each night at its own rate instead of the stay average. Contract, advisory lock, 60-day cap and `zero_rate_nights` return value are unchanged. |
| 226 | **Rp 0 nights preserved** | A complimentary / house-use night resolves to `rate = 0`, hence `share = 0`, `amount = 0`, `tax_amount = 0`, and keeps being counted by `zero_rate_nights`. |
| 227 | **Manager Flash Report unchanged** | `room_revenue_nett` (`amount + tax_amount − daily breakfast allocation`), `breakfast_revenue_nett`, `arr`, `revpar`, `occupied_rooms` and `occupancy_rate` keep the exact same queries — only the per-night amounts feeding them are now correct. |
| 228 | **Locked-night rule** | `src/lib/nightly.ts` exports `lockedNightDates()`, `lockedNightSet()` and `mergeLockedNightRates()`: a night is locked when `nightDate < properties.current_business_date` **or** an active (`is_voided = false`) `is_room_night_charge` folio row exists for that `reservation_id` + `business_date`. One rule shared by the UI and the server action. |
| 229 | **Edit Reservation — locked rows** | `nightly-rate-editor.tsx` accepts `lockedDates`: locked rows render `disabled` with a **Terkunci • Sudah di-posting** badge, the panel header shows an **N terkunci** pill, and the sheet shows a lock banner counting the frozen nights. Only the current business date (when unposted) and future nights stay editable. |
| 230 | **"Samakan semua malam" is safe** | The reset action writes the base rate only for unlocked nights and keeps the stored price of every locked night; it is disabled when nothing is editable. |
| 231 | **Check-out cannot cut posted nights** | The check-out input uses `min` = last locked night + 1 day, and `updateReservation` rejects any payload that would drop a locked night (*"Malam … sudah diposting atau masuk tanggal buku yang ditutup, jadi tidak dapat dihapus."*). |
| 232 | **`updateReservation` server guard** | Reads the posted room-night dates from `folio_charges` itself (never from the form), merges the stored rate back onto every locked night, then recalculates `room_total`, `service_charge`, `pb1`, `total_amount` and `room_rate` (average) from the combined list. A stale or tampered payload can no longer re-price a closed night; a rate change that touches nothing but locked nights is still refused with the v1.14.2 message. |
| 233 | **Single flat-rate input** | When **Atur Harga per Malam** is expanded or the typed nights differ, the flat **Tarif per Malam (Rp)** field is replaced by a read-only pill **Tarif Kustom per Malam • Rata-rata Rp X/malam • N malam** (hidden `roomRate` keeps the average). When every night is locked, a **Tarif Terkunci** pill replaces the input. This now applies to `IN_HOUSE` and `CONFIRMED` edits, matching the v1.14.0 New Reservation behaviour. |
| 234 | **`resolveNightlyPricing()` is authoritative** | The aligned night list now always drives `roomGross` and `roomRate` (sum and average), so a night list that differs from the old average but is uniform across nights (e.g. Rp 350.000 × 2 instead of a Rp 300.000 `room_rate`) no longer collapses back to the stale average. Flat stays keep `room_total = rate × nights`. |
| 235 | **Demo Mode intact** | `postedNightDates` is derived from the folio rows the demo dataset already renders, so the lock badges are demonstrable; every write still returns `DEMO_MESSAGE`. No v1.0–v1.14.2 behaviour — OTA rate confidentiality, Rp 0 segments, Void/Rebate, house rules, mobile navigation — changes. |

Implementation lives in `supabase/migrations/0025_nightly_rate_posting.sql` (`reservation_night_rate()`,
`run_night_audit()`, `run_auto_night_audit_for_property()`), `src/lib/nightly.ts`,
`src/components/reservations/nightly-rate-editor.tsx`,
`src/components/reservations/edit-reservation-sheet.tsx`, `src/app/actions/reservation-admin.ts`
(`updateReservation`) and `src/app/(app)/reservations/[id]/folio-client.tsx` (`postedNightDates`).

**Non-goals for v1.14.3**: no schema change (the migration only replaces functions), no re-posting or
backfill of nights already posted by v1.14.2 (correct them with Void / Rebate), no change to tax
percentages, INCLUSIVE/EXCLUSIVE math, breakfast allocation, shift handover, folio windows,
subscriptions, or the Manager Flash Report formulas, and no automatic reconciliation between a posted
night and a later rate edit — that stays a controlled Void / Rebate decision.

### v1.14.2 — Customisable House Rules per Property with Default Fallback & Guest Document Sync + Desktop Top Bar Cleanup (Previous Release)

Release v1.14.2 turns the six hardcoded **Ketentuan Menginap** bullets into per-property master data.
Until now the same six Indonesian hospitality terms were baked into the registration card, while the
check-in signature box printed a shorter, different summary — so a hotel with a 13:00 check-out, a pet
policy, or a mandatory deposit had no way to say it. The Owner now edits one ordered list in
**Settings → Profil Properti → Ketentuan Menginap (House Rules)**: edit each point inline, add a point,
delete a point, reorder with Up/Down, or press **Reset ke Default**. `properties.house_rules` is nullable
and **null means the six built-in defaults**, so every existing property and every newly provisioned
partner keeps working with no backfill and no seed script. One switch, **Tampilkan juga di Konfirmasi
Reservasi (PDF)**, decides whether the confirmation letter carries a compact house-rules block —
default `false`, so confirmation letters stay exactly as they were in v1.14.1. The same resolved list now
feeds the **Guest Registration Card**, the **check-in signature modal** and the **public QR signing page**
(through `get_signature_request()`), so the guest reviews and signs the hotel's actual rules. A cosmetic
front-desk annoyance is fixed in the same drop: the desktop top bar no longer shows the duplicate
**`+ Booking / Walk-in`** button next to the shift status pill; the working **`+ Walk-in / Booking`**
button on the Today header stays, and no mobile layout or mobile booking trigger is touched.

| # | Feature | Summary |
| --- | --- | --- |
| 211 | **`properties.house_rules`** | `JSONB`, nullable, plus `properties_house_rules_array_check` (`house_rules IS NULL OR jsonb_typeof(house_rules) = 'array'`). `null` = the six built-in hospitality defaults, so no backfill is required for existing or newly provisioned properties. |
| 212 | **`properties.show_house_rules_on_confirmation`** | `BOOLEAN NOT NULL DEFAULT false`. Opt-in compact block on the Reservation Confirmation PDF; `false` keeps the v1.14.1 letter byte-for-byte. |
| 213 | **Shared default list** | `src/lib/house-rules.ts` exports `DEFAULT_HOUSE_RULES` — the six Indonesian hospitality rules: 14:00 check-in / 12:00 check-out, late check-out charge, responsibility for room, service charge, PB1 and facilities, inventory damage or loss, smoking / prohibited items / unregistered occupants, and valuables not deposited at the front office or safe deposit box. |
| 214 | **`resolveHouseRules()` / `sanitizeHouseRules()`** | Sanitisation trims every entry and drops blanks or non-strings; `resolveHouseRules(rules)` returns the sanitised non-empty custom array when present, otherwise a copy of `DEFAULT_HOUSE_RULES`. One answer for every guest-facing document. |
| 215 | **Settings → Profil Properti editor** | New **Ketentuan Menginap (House Rules)** card initialised from `resolveHouseRules(property.house_rules)`: numbered inline textareas, **+ Tambah Poin**, per-rule Up/Down reorder, delete (the last rule is protected), **Reset ke Default**, and the **Tampilkan juga di Konfirmasi Reservasi (PDF)** checkbox. Guarded by `settings.manage`; other roles see a read-only fieldset. |
| 216 | **`updateHouseRules()`** | New server action in `src/app/actions/settings.ts`: permission check, at least one rule, max 20 rules and 500 characters per rule, writes `house_rules` + `show_house_rules_on_confirmation`, then revalidates Settings, Today, Rooms, Finance and Reports. A database without migration 0024 answers *"Migrasi 0024_custom_house_rules.sql belum dijalankan pada database ini."* |
| 217 | **Registration Card sync** | The hardcoded `HOUSE_RULES` constant is gone: **KETENTUAN MENGINAP (HOUSE RULES)** prints `resolveHouseRules(property.house_rules)` as a numbered list on screen, on paper and in the print-only `#registration-card-print` copy. |
| 218 | **Signature modal + public QR page sync** | `RegistrationCardSummary` renders the resolved list inside a scrollable **Ketentuan Menginap** box, and `SignatureSummary.houseRules` carries it from Today, from Folio and from the public page, so the receptionist and the guest see the same terms. |
| 219 | **`get_signature_request()` v1.14.2** | Same contract as v1.13.0 plus `'house_rules', p.house_rules`; `SECURITY DEFINER`, `SET search_path = public`, `GRANT EXECUTE` to `anon, authenticated, service_role`, so an anonymous guest scanning the QR sees the real terms without a session. |
| 220 | **Confirmation PDF opt-in** | `reservation-confirmation-sheet.tsx` renders a compact **Ketentuan Menginap** numbered list at the bottom of the letter only when `show_house_rules_on_confirmation === true`; otherwise the confirmation stays clean and unchanged. |
| 221 | **Desktop top bar cleanup** | The duplicate `+ Booking / Walk-in` link (and its `canBook` prop, `Plus` import and layout wiring) is removed from `DesktopTopbar`, so the search field, property switcher, business date, shift pill, bell and profile menu stay uncluttered. The working `+ Walk-in / Booking` button on the Today header and every mobile booking trigger are untouched. |
| 222 | **Demo Mode intact** | The demo property keeps `house_rules = null`, so the six defaults render on every document; the editor is fully explorable but read-only (`DEMO_MESSAGE`), and no v1.0–v1.14.1 behaviour — OTA rate confidentiality, repeater signature reuse, mobile navigation, booking buttons — changes. |

Implementation lives in `supabase/migrations/0024_custom_house_rules.sql`,
`src/lib/house-rules.ts` (`DEFAULT_HOUSE_RULES`, `sanitizeHouseRules`, `resolveHouseRules`),
`src/app/actions/settings.ts` (`updateHouseRules`), `src/app/(app)/settings/settings-client.tsx`
(`HouseRulesSection`), `src/app/(app)/reservations/[id]/registration-card-sheet.tsx`,
`src/components/signatures/registration-card-summary.tsx`, `src/app/sign/[token]/page.tsx`,
`src/app/(app)/reservations/[id]/reservation-confirmation-sheet.tsx`, and
`src/components/shell/desktop-shell.tsx`.

**Non-goals for v1.14.2**: no rich text, images or per-rule translations (plain text only), no separate
house rules per room type or rate plan, no versioned acceptance history or per-guest signature audit
beyond `signed_at`, no house rules on the invoice or the WhatsApp receipt, no automatic translation, no
change to tax math, Night Audit, shift handover, folio windows, subscriptions, or any v1.0–v1.14.1
behaviour.

### v1.14.1 — AI KTP / Passport Scan via OpenRouter Multi-Model `:free` with Automatic Local OCR Fallback (Previous Release)

Release v1.14.1 makes the front desk faster at the one moment that always has a queue behind it:
reading an identity document. Since v1.8 the scan was **local only** (`tesseract.js` in the browser),
which is private but slow on a cheap lobby phone and could not infer a salutation or a passport number.
Now a compressed copy of the photo is sent to **OpenRouter** from an authenticated server route, which
walks a queue of `:free` vision models until one returns usable JSON. The browser fills **Title**,
**Kewarganegaraan**, **Nama Lengkap** and **No. KTP / Paspor** in seconds, and shows a subtle provenance
note. Nothing is removed: when the key is absent, every model is rate-limited, a call times out, or the
answer is unparseable, the client silently runs the **existing local OCR** — the front office never sees
an error and never has to press a second button. The photo is processed **strictly in memory**: it is
never written to Storage, a temp file, or a log line. No database migration ships with this release.

| # | Feature | Summary |
| --- | --- | --- |
| 197 | **`POST /api/ocr/ktp`** | Authenticated server route (`getViewer()`); unauthenticated callers — including Demo Mode, which has no session — get `401 { ok: false, fallback: true, reason: 'UNAUTHENTICATED' }`. Body contract: `{ imageDataUrl: string }`. |
| 198 | **Missing key is not an error** | When `OPENROUTER_API_KEY` is empty the route answers HTTP `200` with `{ ok: false, fallback: true, reason: 'NO_API_KEY' }`, so a deployment without AI simply keeps local OCR and the FO sees no toast. |
| 199 | **Payload guard** | `imageDataUrl` must match `data:image/(png|jpeg|webp);base64,…` and stay `<= 2 MB`; the JSON body is capped at ~2 MB + 64 KB. Oversized or malformed payloads answer `PAYLOAD_TOO_LARGE` (413) / `INVALID_PAYLOAD` (400), both with `fallback: true`. |
| 200 | **Multi-model `:free` queue** | Ordered fallback: `google/gemma-3-27b-it:free` → `qwen/qwen2.5-vl-72b-instruct:free` → `meta-llama/llama-3.2-11b-vision-instruct:free` → `openrouter/free`. `OPENROUTER_KTP_MODELS` (comma separated) overrides the list at runtime, so a retired `:free` model is swapped in the Vercel dashboard without a redeploy. |
| 201 | **Strict timeouts** | `AbortController` with **7 s per model** and a **20 s total budget** (`min(7 s, remaining)`, loop stops below 1.2 s), comfortably inside the Vercel Hobby limit; `maxDuration = 30` documents the ceiling. |
| 202 | **Skip on 429 / 5xx / timeout / bad JSON** | A non-`ok` response, an abort, or an unparseable answer immediately continues with the next model. Only a parseable answer with at least a name or a document number is accepted. |
| 203 | **Structured extraction prompt** | System prompt demands **strict JSON only** (no fences, no prose) with `nik`, `full_name`, `nationality`, `title`; `HTTP-Referer` and `X-Title` headers identify the app to OpenRouter. |
| 204 | **Sanitisation** | Markdown fences and surrounding prose are stripped, the first `{…}` object is parsed, then fields are normalised: `nik` keeps a 16-digit NIK or an alphanumeric passport number (spaces/dots removed, `""` when unreadable), `full_name` drops labels like `Nama:` and is title-cased when the model shouts, `nationality` becomes a 3-letter code via `toNationalityCode()` with `INA` as default, `title` maps `LAKI-LAKI`/`M` → `"Mr."`, `PEREMPUAN`/`F` → `"Mrs."`, otherwise `""`. |
| 205 | **Success payload** | `{ ok: true, engine: 'openrouter', model, data: { nik, full_name, nationality, title } }` with `Cache-Control: no-store`. If the whole queue fails: `{ ok: false, fallback: true, reason: 'ALL_MODELS_FAILED' }` (HTTP 200). |
| 206 | **Client compression** | Before the request the browser re-encodes the capture on an offscreen `<canvas>` at **max width 1024 px / JPEG 0.75** (`compressForAiScan()`), so a lobby phone on weak Wi-Fi uploads ~100–180 KB. The 1000 px / 0.7 copy used for Storage is untouched. |
| 207 | **AI-first scan flow** | Tapping **Scan KTP** shows *"Memindai KTP…"*, posts to `/api/ocr/ktp`, and on `ok: true` fills **Title** (only when detected), **Kewarganegaraan**, **Nama Lengkap** and **No. KTP / Paspor** in `reservation-modal.tsx` (and the Edit Reservasi guest profile) with the note *"Dipindai via AI — periksa & koreksi sebelum menyimpan."* |
| 208 | **Seamless local fallback** | `fallback: true`, `401`, a timeout, or any network failure switches to the unchanged v1.8 `tesseract.js` path and the note becomes *"Dipindai via OCR lokal — periksa & koreksi sebelum menyimpan."* No error banner, no second tap, no lost photo. |
| 209 | **Privacy unchanged** | The image travels in the request body only; the route never writes it to disk, Supabase Storage, or logs, and the client keeps it in React state until the form is saved. Passports are supported for the first time (`nik` = passport number, `nationality` = ISO-3, `title` from passport sex). |
| 210 | **Demo Mode intact** | Demo has no session, so the route answers `401` and the scanner goes straight to local OCR; every v1.0–v1.14.0 feature, the `:free` key being optional, and the existing tesseract.js fallback keep working with no database and no key. |

Implementation lives in `src/app/api/ocr/ktp/route.ts`, `src/lib/ktp-ai.ts` (`DEFAULT_KTP_MODELS`,
`ktpModelQueue`, `KTP_AI_PROMPT`, `parseKtpAiContent`, `normalizeKtpAiData`),
`src/lib/ktp-ai-client.ts` (`compressForAiScan`, `requestAiKtpScan`),
`src/components/reservations/ktp-scanner.tsx` (AI-first flow, `KtpScanEngine`, `title`),
`src/components/reservations/reservation-modal.tsx`, `src/components/reservations/edit-reservation-sheet.tsx`,
and `.env.example` (`OPENROUTER_API_KEY`, `OPENROUTER_KTP_MODELS`).

**Non-goals for v1.14.1**: no schema change or migration, no image persistence of any kind (no bucket,
no temp file, no log), no paid models and no automatic paid upgrade when the free queue is exhausted, no
streaming or partial results, no address extraction from the AI pass (local OCR still fills `Alamat`),
no confidence score or per-field manual review gate, no change to `extractKtpFromImage()` parsing rules,
no change to GCF duplicate detection, registration cards, folio, tax math, Night Audit, Shift Handover,
subscription guards, or any v1.0–v1.14.0 behaviour.

### v1.14.0 — Repeater Guest Signature Reuse, Per-Night Rate UI Sync, Full Market Segment CRUD & Hospitality Folio Void/Rebate (Previous Release)

Release v1.14.0 closes four gaps that a real front desk hits every week. A **returning (repeater)
guest** no longer signs twice: the signature already on file is reused, and no second PNG is uploaded
to Storage. The **per-night rate** editor stops competing with the flat rate input, so the desk sees
one source of truth. **Segmen Pasar** becomes real master data the Owner can create, edit and delete —
including the seven defaults — with an `Izinkan Tarif Rp 0` flag for complimentary / house use.
And **Folio** gains the two hospitality-standard corrections: **Void** for a mistake made today and
**Rebate** for a charge already locked by Night Audit. One idempotent migration
(`0023_repeater_sig_segments_void_rebate.sql`) carries the schema, the RPCs and the guards. Pricing
math, OTA rate confidentiality, Shift Handover, Auto Night Audit, and Demo Mode are untouched.

| # | Feature | Summary |
| --- | --- | --- |
| 179 | **`reservations.signature_reused_from`** (`UUID` → `reservations.id`, `ON DELETE SET NULL`) | Points at the earlier reservation whose `signature_path` this check-in reused. `NULL` means the guest signed normally. Indexed with `reservations_signature_reused_idx` so the audit trail stays cheap. |
| 180 | **`reservations.signature_verified_by`** (`UUID`, nullable) | The staff member who verified the guest's physical KTP/ID before accepting the stored signature. `NULL` for a fresh signature (the actor is already in the signature row's own path). |
| 181 | **`get_guest_latest_signature(p_guest_id)`** | `SECURITY DEFINER`, `SET search_path = public`, `GRANT EXECUTE` to `authenticated`. Returns the newest `{ reservation_id, signature_path, signed_at }` of that guest **inside `current_property_id()`**, or `null`. Guards: `AUTH_REQUIRED`, `FORBIDDEN` (needs `fo.actions` or `today`). |
| 182 | **Repeater card in `Tanda Tangan Check-In`** | When a prior signature exists, a card sits above the `TTD di Layar Ini` / `Scan QR di HP Tamu` tabs: **Gunakan TTD Tersimpan (Tamu Repeater)** + a mandatory checkbox *"Saya sudah verifikasi KTP/ID fisik — tamu yang hadir benar [Nama Tamu]."* The confirm button stays disabled until it is ticked. |
| 183 | **`reuseCheckInSignature()`** | Copies the stored `signature_path` onto the new reservation (no Storage upload), stamps `signed_at`, `signature_reused_from`, `signature_verified_by`, clears the QR token, then runs the normal check-in finalisation. The original reservation's signature is never overwritten. |
| 184 | **Representative check-in stays safe** | If a colleague / representative arrives instead of the guest, the desk ignores the repeater card and captures a fresh signature via canvas or QR; that writes a new `signature_path` only for the current reservation. |
| 185 | **`public.market_segments`** | Per-property segment master data: `id`, `property_id`, `code` (`^[A-Z][A-Z0-9_]{1,31}$`), `label`, `hint`, `allow_zero_rate` (default `false`), `is_active` (default `true`), `is_default`, `sort_order`, timestamps. `UNIQUE (property_id, code)`; RLS select for the property, writes guarded by `settings.manage`. Seeded once per property with the seven v1.4 defaults, honouring `properties.active_segments` / `default_segment`. |
| 186 | **Full segment CRUD** | `createMarketSegment` / `updateMarketSegment` / `deleteMarketSegment` (Owner, `settings.manage`). Every mutation mirrors the active codes back onto `properties.active_segments` / `default_segment`, so the reservation modal, rate plans and reports keep one source of truth. Deleting the last active segment is rejected. |
| 187 | **`SEGMENT_IN_USE`** | `protect_market_segment_delete()` trigger + a pre-flight count in the action refuse to delete a segment still referenced by `reservations.segment`, so historical reports can never lose their label. The toast tells the Owner to deactivate it instead. |
| 188 | **`allow_zero_rate` / `Izinkan Tarif Rp 0`** | Toggle per segment in Settings → Segmen Pasar. `createBooking` only accepts a Rp 0 (or empty → 0) room rate when the selected segment carries the flag; `VIP`, `COMPLIMENTARY` and `HOUSE_USE` are `true` by default, everything else stays `false`. The modal shows a subtle `Complimentary / Rp 0` badge once the rate is zero. |
| 189 | **Segment vocabulary opened up** | `reservations_segment_check`, `properties_default_segment_check` and `rate_plans_default_segment_check` become uppercase-slug checks instead of closed lists (installed only when existing data already fits, same guard pattern as `0021`/`0022`). `GuestSegment` in TypeScript widens to a validated `string`. |
| 190 | **Night Audit accepts Rp 0** | `run_night_audit()` and `run_auto_night_audit_for_property()` post the room-night row with `coalesce(room_rate, 0)` and report `zero_rate_nights`, so a complimentary stay closes the business date like any other. `folio_charges.amount` has no positivity constraint, so nothing rejects the Rp 0 line. |
| 191 | **Per-night rate UI sync** | While **Atur Harga per Malam** is expanded — or when the nights already differ — the editable flat `Tarif per Malam (Rp)` input is replaced by a read-only pill (**Tarif Kustom per Malam • Rata-rata Rp X/malam • N malam**). The per-night list stays the single source of truth; a hidden `roomRate` field carries the average so the server contract is unchanged. **Samakan semua malam** clears the list and collapses back to the flat input. |
| 192 | **`folio_charges` void/rebate audit columns** | `is_voided` (default `false`), `voided_at`, `voided_by`, `void_reason`, `rebate_of_charge_id` (`UUID` → `folio_charges.id`, `ON DELETE SET NULL`), `is_rebate` (default `false`). Partial indexes `folio_charges_void_idx` and `folio_charges_rebate_idx`. Charges are never hard-deleted. |
| 193 | **`void_folio_charge(p_charge_id, p_reason)`** | `SECURITY DEFINER`, `SET search_path = public`, `GRANT EXECUTE` to `authenticated`. Requires `finance.verify` or `settings.manage` and an active property. Errors: `REASON_REQUIRED`, `CHARGE_NOT_FOUND`, `ALREADY_VOIDED`, `POSTING_DATE_LOCKED_USE_REBATE` (a charge whose `business_date` is not `current_business_date` can only be rebated). Marks `is_voided`, `voided_at`, `voided_by = auth.uid()`, `void_reason = btrim(p_reason)`. |
| 194 | **`rebate_folio_charge(p_charge_id, p_amount, p_reason)`** | `SECURITY DEFINER`, same guards. Requires a reason and `0 < p_amount <= remaining_rebatable_amount`. Inserts a **negative** `folio_charges` row stamped with `properties.current_business_date` (so the posting-date lock is respected), `is_rebate = true`, `rebate_of_charge_id`, proportional negative `tax_amount`, description `Rebate: <original> — <reason>`, `posted_by = auth.uid()`. Errors: `REASON_REQUIRED`, `INVALID_REBATE_AMOUNT`, `CHARGE_VOIDED`, `REBATE_NOT_REBATABLE`, `NOTHING_TO_REBATE`, `ALREADY_FULLY_REBATED`, `REBATE_EXCEEDS_REMAINING`. |
| 195 | **Folio UI: Void & Rebate** | Users with `finance.verify` or Owner see **Void** on active charges dated `current_business_date` (compact modal, mandatory **Alasan Void**) and **Rebate** on any other active charge (modal with **Nominal Rebate** defaulting to the full amount, editable for a partial allowance, plus mandatory **Alasan Rebate**). Voided rows render struck-through with a `VOID` badge and a reason tooltip; rebate rows render in red with a `REBATE` badge. Both are excluded from / deducted from the folio balance, so check-out stays correct. |
| 196 | **Demo Mode intact** | `createDemoDataset()` ships `marketSegments` (seven defaults, VIP zero-rate) and void/rebate fields on charges, so the new UI is fully explorable without a database. Every RPC and server action stays blocked in demo. |

Implementation lives in `supabase/migrations/0023_repeater_sig_segments_void_rebate.sql`,
`src/lib/types.ts` (`MarketSegment`, `GuestSegment`, void/rebate and repeater fields),
`src/lib/segments.ts` (`fallbackMarketSegments`, `resolveMarketSegments`, `activeMarketSegments`,
`allowsZeroRate`, `segmentLabel`), `src/lib/data.ts`, `src/lib/selectors.ts` (`buildFolio` excludes
voided rows from every total), `src/lib/folio.ts` (`chargesTotalOfRows`), `src/lib/demo-data.ts`,
`src/app/actions/signature.ts` (`getRepeaterSignature`, `reuseCheckInSignature`),
`src/app/actions/bookings.ts` (`segmentAllowsZeroRate`, `voidFolioCharge`, `rebateFolioCharge`),
`src/app/actions/settings.ts` (`createMarketSegment`, `updateMarketSegment`, `deleteMarketSegment`),
`src/components/reservations/checkin-signature-modal.tsx`,
`src/components/reservations/nightly-rate-editor.tsx`,
`src/components/reservations/reservation-modal.tsx`, `src/app/(app)/settings/settings-client.tsx`,
`src/app/(app)/reservations/[id]/folio-client.tsx`.

**Non-goals for v1.14.0**: no automatic guest-recognition / returning-guest matching beyond the stored
`guest_id` (the desk still confirms the physical ID), no signature capture for accompanying guests, no
per-segment rate calendars or yield rules, no hard delete of a folio charge, no void of a charge from a
closed business date (that is exactly what Rebate is for), no second-approver workflow for
void/rebate (the actor and reason are recorded), no automatic rebate suggestion from complaints, and
no change to `enforce_posting_date_lock()`, OTA rate masking, Shift Handover, subscription guards, or
the Auto Night Audit rollover contract.

---

## 2. Roles & Permissions

| Role | Default modules | Key actions |
| --- | --- | --- |
| **Owner** (`is_system_owner`) | today, rooms, finance, reports, settings | Everything, including Force Check-Out, blacklist, settings.manage (market segment CRUD + `Izinkan Tarif Rp 0`), finance.verify (folio **Void** / **Rebate**), night_audit. |
| **Front Office** | today, rooms, finance, reports | Check-in/out (including the repeater **Pakai TTD Tersimpan** path), folio cashiering, add-on posting, split-bill move, booking (Rp 0 only for a zero-rate segment), room move, state-aware reservation edit, rate override with reason, night_audit. |
| **Housekeeping** | today, rooms | Start/finish cleaning, report OOO. |
| **Finance** | finance, reports | Shift verification, OTA settlement, Tagihan Gantung settlement, folio **Void** (today) and **Rebate** (locked dates), night_audit. |
| **Custom roles** | configurable | Permission checklist (`fo.actions`, `hk.actions`, `finance.verify`, `settings.manage`, `reports.export`, `night_audit`). |
| **Platform Owner** (v1.11, `is_platform_admin()`) | `/admin` only — no hotel module | Read every property's subscription (`admin_list_properties`), change plan / extra rooms / status / expiry (`admin_update_property_subscription`), renew or suspend a partner. This is a separate platform identity from the hotel **Owner**, lives in `public.platform_admins`, and signs in at `/admin/login`. |

The hotel **Owner** (or any role holding `settings.manage`) can also create staff accounts, change a
staff member's role, and deactivate a membership — always scoped to `current_property_id()` through
`owner_upsert_membership(...)`, and never for their own account. Since v1.12.1 an Owner who manages 2+
branches can assign the same account to several branches in one submit: `createStaffMember` /
`saveStaffBranches` verify `has_property_permission(branch, 'settings.manage')` through
`owner_upsert_branch_membership(...)`, so a branch the caller cannot manage is rejected with `FORBIDDEN`.
The **Platform Owner** provisions whole hotels and extra branches through `admin_provision_property(...)`.

Force Check-Out and blacklist management require `is_system_owner` **or** `settings.manage`.
Subscription columns on `properties` require a **Platform Owner**: the trigger
`guard_property_subscription` rejects any non-admin change to `subscription_plan`, `extra_rooms`,
`subscription_status`, `trial_ends_at`, or `subscription_ends_at`. Hotel staff can read their own
plan to render the quota and the billing screen, but they cannot upgrade themselves.

Every signed-in account (any role) can change **its own** display name and password from the top-right
avatar menu: `update_my_profile(...)` targets `auth.uid()` only and the password path goes through Supabase
Auth, so no `settings.manage` is involved and no one can edit another staff member's profile from there.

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

1. A booking creates the `ROOM` charge in **Folio Utama** (`folio_window = 'A'`) and an optional
   deposit payment.
2. Add-on charges default to **Folio Kedua** (`'B'`) and can be posted to either window.
3. Payments are recorded against a chosen window. Folio Kedua only appears once it is needed (any
   `'B'` charge or payment, or an explicit **+ Folio Kedua** click).
4. Each window computes its own subtotal, credits, and remaining balance; the folio header shows
   `Sisa Folio Utama`, `Sisa Folio Kedua`, and `Total Sisa = Utama + Kedua`.
5. Any charge **or payment** can be moved between windows with `Pindah ke Folio Kedua` /
   `Pindah ke Folio Utama` until Check-Out — including rows whose business date is already locked,
   except `OTA_COLLECT` payments.

### 3.3 Check-out lock → Tagihan Gantung → housekeeping

1. Standard check-out calculates `total = Sisa Folio Utama + Sisa Folio Kedua`.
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

With **`night_audit_mode = 'AUTO'`** (v1.13.1) steps 2–4 happen without staff: the cron tick (or the
first app open after midnight, via `ensure_auto_night_audit()`) posts the room nights, snapshots the
report and advances the date at the hotel's local midnight, stamping `night_audits.run_by_label =
'Auto System'`. Pending arrivals stay `CONFIRMED` and open shifts stay open for the morning team.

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

### 3.10 KTP scan → local OCR auto-fill → private storage → folio view

1. Reception presses **Scan KTP** in **Informasi Tamu** (new booking) or **Profil Tamu** (edit
   reservation). Mobile opens the rear camera or gallery; desktop opens the webcam modal.
2. The browser compresses the capture to max 1000 px / JPEG 70%, then runs **`tesseract.js` locally**
   via `extractKtpFromImage()`. The banner shows **Membaca KTP secara lokal… 45%** while the worker
   reports progress; no image is sent anywhere.
3. `id_number`, `full_name`, `nationality`, and `address` are written into the form as editable
   defaults. The v1.9 parser reads the **Alamat**, **RT/RW**, **Kel/Desa**, and **Kecamatan** lines and
   composes one address string, e.g. `Jl. Kaliurang Km. 5, RT/RW 002/005, Kel/Desa Sukoharjo,
   Kec. Ngaglik`. A green banner (**Data KTP berhasil dibaca. Periksa & koreksi sebelum
   menyimpan.**) appears only when both NIK and name were found; otherwise a neutral amber banner
   asks staff to complete the fields manually. When the NIK already exists in the property, the GCF
   banner offers the existing guest profile and the booking reuses that `guest_id`.
4. On save the compressed JPEG is uploaded to `guest-ids/{property_id}/{guest_id}.jpg` and
   `guests.id_card_path` is set. A failure blocks the save with an Indonesian message; a failed OCR
   does not — the photo is stored and the fields stay manual.
5. On `/reservations/[id]`, **Lihat KTP** requests a 5-minute signed URL and shows the photo in a
   preview modal. No public object URL exists at any point.

### 3.11 Check-in signature gate → canvas or QR → IN_HOUSE

1. Reception taps **Check-in** on Today or **Tanda Tangan & Check-In** on the folio. When
   `signature_path` is already present the existing check-in form submits directly.
2. When the signature is missing, `CheckInSignatureModal` opens with the registration-card summary.
   Mobile/tablet starts on **TTD di Layar Ini**; desktop starts on **Scan QR di HP Tamu**.
3. Canvas path: the guest signs, taps **Setuju & Check-In**, the PNG is uploaded and
   `signature_path`/`signed_at` are stamped, then `checkIn()` flips the reservation to `IN_HOUSE` and
   the room to `OCCUPIED`.
4. QR path: the server creates a 15-minute token, the modal shows the QR and link, and polls
   `signed_at` every 3 seconds. The guest signs on `/sign/{token}`; `/api/sign/{token}` stores the PNG
   and calls `complete_guest_signature`. The poll sees `signed_at`, completes check-in, and closes.
5. **Simpan & Check-In ⚡** in Reservation Baru now saves the booking as `CONFIRMED` and redirects to
   `/reservations/[id]?created=1&checkin=1`, which opens the same signature modal immediately.
6. The folio shows **TTD Tamu ✓** with the timestamp, **Lihat TTD** opens a 5-minute signed URL, and
   from v1.10.3 the signature is printed on the **Guest Registration Card** only — the invoice keeps
   a manual (wet-ink) Tamu / Kasir signature block.

---

## 4. Functional Requirements (v1.1)

### 4.1 Guest Double Input Check & Blacklist

- Live search must be debounced (~350ms) and only run from 2 characters.
- Match row must show name, phone, ID number, stay count badge, and BLACKLIST badge + reason.
- Selecting a match must populate name, phone, email, ID number, and hidden `guest_id`.
- Blacklist toggle is available on the Guest Folio for Owner / `settings.manage`; enabling requires
  a reason; disabling clears the reason.

### 4.2 Split Bill (Folio Utama / Folio Kedua)

- Two windows stored as `folio_window = 'A'` and `'B'`, labelled **Folio Utama**
  (kamar & sponsor) and **Folio Kedua** (pribadi / add-on).
- Each window shows its own subtotal, payment list, and remaining balance; **Total Sisa** is the sum
  of both.
- **Folio Kedua is dynamic**: it is hidden (only a compact **+ Folio Kedua** button is rendered) while
  the reservation has no `'B'` charge and no `'B'` payment, and it appears automatically as soon as
  one exists. The **×** on the *Folio Kedua* tab closes an empty folio and is disabled — with the hint
  *Pindahkan semua item ke Folio Utama terlebih dahulu* — while any item remains.
- One-click move per charge **and** per payment row (`Pindah ke Folio Kedua` / `Pindah ke Folio
  Utama`), hidden for `CHECKED_OUT` reservations. `OTA_COLLECT` payments are locked to Folio Utama.
- Posting-date-locked rows may still be moved between folios before Check-Out (v1.9.3 exemption).
- New charge and payment sheets include a target-window selector that only offers *Folio Kedua* once
  it is visible.

### 4.3 Check-Out Lock, Force Check-Out, Posting Date Lock

- Standard Check-Out disabled while total balance > 0, with the exact warning
  `Sisa tagihan Rp X belum lunas`.
- Force Check-Out visible only for Owner / `settings.manage` and only when balance > 0.
- Mandatory `force_checkout_reason`; saves actor and timestamp; room → `DIRTY`.
- Finance **Tagihan Gantung** tab lists unpaid checked-out reservations with reason and
  **Catat Pembayaran** (partial or full, amount cannot exceed the outstanding balance).
- Locked charges/payments show a lock icon and no edit/delete controls. Since v1.9.3 the
  folio-window move control stays available until Check-Out, because moving a row between
  Folio Utama and Folio Kedua does not change any money field or the business date.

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
  panel for guests who stayed the previous night: `breakfast_pax > 0`, `status IN ('IN_HOUSE',
  'CHECKED_OUT')`, and `check_in < D <= check_out`, including the day's total pax and a
  per-row **In-House** / **Departure** / **Checked-Out** badge. Arrivals are excluded.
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
  descending and sums to 100% across segments. Since v1.10.4 the block belongs to commercial reporting
  (Occupancy, Revenue, OTA Receivables, Tax) and is no longer rendered on the operational Housekeeping
  tab.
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

### 4.9 Guest Invoice, Payment Receipt, WhatsApp Confirmation & Add-On Catalog (v1.6)

- **Settings → Katalog Add-On** — seventh tab, available to `settings.manage`. Create, edit,
  activate/deactivate, and delete items. Required fields: `Nama Item`, `Kategori`, `Harga Satuan
  (Rp)`, `Aturan Pajak`. `NETT` means the price is final (no extra tax); `FOLLOW_PROPERTY` applies the
  property's current service charge + PB1 when the item is posted. The list shows category, tax rule,
  price, and active state.
- **Folio → + Tambah Tagihan** — the sheet starts with **Pilih dari Katalog Add-On** (active items
  only) and ends with **Input Manual (Custom)**. Picking a catalog item auto-fills description,
  category, unit price, and tax behaviour; the cashier can still adjust description, price, and
  quantity. The submit sends `addonItemId`, but the server re-reads the item to lock category and tax
  behaviour, then inserts a normal `folio_charges` row stamped with
  `business_date = properties.current_business_date`. The manual path keeps the previous behaviour
  (property PB1 + service charge).
- **Folio → Cetak / PDF Invoice** — scope buttons **Folio A**, **Folio B**, **Gabungan**. The preview
  and the printed document share the same component. Header: property name/legal name/address/
  phone/email, `INV-[code]-[A|B|ALL]`, print date (`current_business_date`), guest, segment, notes,
  room, check-in, check-out, nights, meal plan. Table: Business Date, Description, Qty, Unit Price,
  Subtotal. Totals: Subtotal, Service Charge, PB1, Total Tagihan, Total Dibayar, Sisa Tagihan. Footer:
  Kasir and Tamu signature blocks. Print via browser `Print → Save as PDF`.
- **Pro-Forma / SPPD checkbox** — adds unposted room nights to the printed document only, with a
  dashed border and explicit “Pro-Forma / SPPD — Estimasi Malam Belum Terposting” label. It also shows
  Total Estimasi Full Stay and Estimasi Sisa. No `folio_charges` insert and no Night Audit change.
  Disabled for Folio B because room nights are posted to Folio A.
- **Kwitansi Pembayaran / DP** — the print icon on each payment row opens a receipt preview and
  print area. Title is **Kwitansi Terima Uang** for regular payments and **Kwitansi Deposit** for
  `DEPOSIT`. Contains hotel letterhead, `KWT-[code]-NNN`, payment date, guest, booking code, room/
  category, amount, method, reference, notes, and Kasir/Tamu signature lines.
- **Salin Konfirmasi WA** — available in the folio header and in the post-booking success card after
  `Simpan Reservasi` redirects to the folio (`?created=1`). The clipboard text includes property name,
  booking code, guarantee status, guest, check-in 14:00, check-out 12:00, nights, room category, meal
  plan, total estimate, deposit received, balance due at check-in, address, and phone. For
  `SIX_PM_RELEASE` it explicitly states that the room is held until 18:00 on the arrival day.
- **Mobile & desktop** — the invoice and receipt modals are bottom sheets on `< 1024px` and centred
  dialogs on `>= 1024px`; the invoice preview scrolls horizontally on narrow screens while the print
  document remains full width.

### 4.10 Room Move, State-Aware Edit Reservation & Change History (v1.7)

- **Entry points** — `/reservations/[id]` header shows **Edit Reservasi** for staff with `fo.actions`
  on every status, and **Pindah Kamar** only when `status = 'IN_HOUSE'`. Both open bottom sheets on
  `< 1024px` and remain usable on desktop without changing the existing two-column folio layout.
- **Pindah Kamar** — current room, target room selector (Vacant Clean + anti-conflict filter), old
  room status (Vacant Dirty default / OOO / Vacant Clean), rate action (Keep Old / Use New / Custom),
  live old → new rate summary, and a mandatory **Alasan Pindah Kamar** textarea. When no target room
  qualifies, the modal explains that housekeeping or availability is blocking the move.
- **Atomic execution** — the `move_room` RPC locks the reservation and target room rows, re-checks
  the overlap, updates the reservation and both rooms, writes `room_moves` and
  `reservation_change_logs`, and returns the room numbers and rates. A failure rolls back every write.
- **Edit Reservasi** — the modal renders only the fields allowed by the current status. For
  `IN_HOUSE`, `check_in` and the assigned room are read-only, and an inline **Pindah Kamar** button
  switches to the move modal. For closed statuses, the form collapses to notes only.
- **Rate override** — the rate input shows the current rate as a hint. As soon as the value differs,
  a red banner explains that **Alasan Perubahan Tarif** is required, and the reason field becomes
  `required`. The server enforces the same rule even if the browser validation is bypassed.
- **Validation feedback** — overbooked room types, an occupied physical room, and an extend conflict
  each return a specific Indonesian message. The extend conflict message names the blocking booking
  code and tells FO to move the guest first.
- **Riwayat Pindah Kamar & Perubahan** — a compact timeline in the folio main column merges
  `room_moves` and `reservation_change_logs`, newest first. Each entry shows the action badge, staff
  name, business date + timestamp, the old → new values, and the reason. Money fields render as IDR;
  long diffs show the first eight changes with a `+N perubahan lain` counter.
- **No ledger rewrite** — neither feature inserts, updates, or deletes `folio_charges`. Night Audit
  remains the only writer of posted room-night revenue, and `enforce_posting_date_lock` still blocks
  edits to closed business dates.

### 4.11 Release v1.7.1 (Hardening)

Financial integrity and security hardening on top of v1.7. No layout or workflow changes.

- **Posting-date lock** — `enforce_posting_date_lock()` now validates both `OLD.business_date` and
  `NEW.business_date` on `UPDATE`, so a row cannot be backdated into a closed hotel day.
- **Business date guard** — a `BEFORE UPDATE` trigger on `properties` blocks changes to
  `current_business_date` unless `app.allow_business_date_update = 'true'`; `run_night_audit()` sets
  that transaction-local flag immediately before advancing the day.
- **RLS alignment** — `reservations_update` and `guests_update` accept `fo.actions`; `shifts_update`
  accepts `finance.verify`, matching the server actions that gate those screens.
- **Privilege hardening** — `cm_resolve_property` is revoked from `PUBLIC`/`anon`, and
  `addon_items`, `room_moves`, and `reservation_change_logs` are no longer readable by `anon`.
- **OTA segment** — `cm_ingest_booking()` writes `segment = 'OTA'` and fills `ota_name` from the
  channel/source payload instead of defaulting to `WALK_IN`.
- **EDC folio balance** — `EDC` is a credit method in the single shared credit/balance helper used by
  the folio selector, invoice, WhatsApp receipt, Today cards, and server actions.
- **Non-cash shift reconciliation** — payments and deposits attach the active `OPEN` shift for every
  method (cash, QRIS, transfer, EDC), so `closeShift()` records accurate `expected_qris`,
  `expected_transfer`, and `expected_edc` totals.
- **Reports** — `#reports-print` renders a clean print-only report for "Cetak PDF"; revenue, tax,
  receivables, housekeeping, and shift history filter by `business_date` (property-timezone fallback
  for legacy rows); the tax report uses stored `tax_amount` so `NETT` add-ons stay zero-rated.
- **Security & guards** — `cm_api_key` is stripped from the property object sent to `/dashboard` and
  `/rooms`; system owners always see Night Audit; Folio extend-stay runs the room-overlap guard and
  writes `reservation_change_logs`; `readNumber()` preserves decimal input.

### 4.12 Release v1.8 (KTP Scanner, Local OCR Auto-Fill & Private Storage)

Identity capture on top of v1.7.1. No existing layout or workflow changes; the scanner is additive
inside **Informasi Tamu** (new reservation) and **Profil Tamu** (edit reservation).

- **Scanner component** — `src/components/reservations/ktp-scanner.tsx` renders one **Scan KTP**
  trigger. It chooses the capture path at click time with `matchMedia("(min-width: 1024px)")`:
  mobile gets a bottom source sheet (rear camera + gallery), desktop gets the webcam modal with an
  e-KTP guide frame and an upload fallback.
- **Compression** — `compressKtpImage()` draws the source into a `<canvas>` at max 1000 px width and
  exports `image/jpeg` at quality `0.7`. The compressed `Blob` is converted to a data URL and shown
  as a thumbnail with its KB size, so staff can confirm the capture before saving.
- **Local OCR** — `src/lib/ktp-ocr.ts` exports `extractKtpFromImage(imageSource, onProgress)`. It
  draws the capture onto an offscreen canvas, converts it to grayscale and boosts contrast (the OCR
  copy only — preview and storage keep the colour JPEG), then runs `createWorker("ind")` from
  `tesseract.js` (LSTM only, `"eng"` fallback) with a logger that maps `0–1` progress onto `0–100%`.
  `worker.terminate()` always runs in a `finally` block so no worker leaks between scans.
- **Regex parser** — the recognised text is split into lines. NIK: digit-ish tokens are joined and
  repaired (`O`→`0`, `I`/`l`→`1`, `S`→`5`, `B`→`8`, `G`→`6`); a 16-digit run is taken from the line
  carrying the `NIK` label, the line right after it, or any standalone line. Name: the value after
  `Nama` / `Narna` / `Naina` / `Nam.` on the same line or the next line, stripped of punctuation and
  title-cased. Nationality: `INA` when `WNI`, `NIK`, or `PROVINSI` appears.
- **No OCR API** — `POST /api/ocr/ktp`, the `GEMINI_API_KEY` / `GEMINI_MODEL` environment variables,
  and every Gemini call were removed. Scanning performs zero network requests; the only upload is the
  deferred Supabase Storage write on save.
- **Status banner** — a single banner per scan. Green **Data KTP berhasil dibaca. Periksa & koreksi
  sebelum menyimpan.** when both NIK and name were found; otherwise an amber **Sebagian data belum
  terbaca otomatis. Silakan lengkapi manual dari foto KTP di atas.** Manual entry and saving are
  never blocked.
- **Upload on save** — the compressed data URL travels with the form as the hidden `idCardData`
  field. `createBooking()` uploads it right after the guest row exists; `updateReservation()` uploads
  it and records `guest.id_card_path` in the change log. Both use `upsert: true` on
  `{property_id}/{guest_id}.jpg`.
- **View saved KTP** — the folio shows **Lihat KTP** only when `guest.id_card_path` is set and the
  viewer has `fo.actions`; the button calls the `getGuestIdCardUrl()` Server Action for a 300-second
  signed URL and renders the photo in a responsive preview modal.
- **Graceful degradation** — an unreadable photo or an OCR failure never blocks the reservation: the
  photo is still attached and uploaded, and staff completes the fields manually.

### 4.13 Release v1.8.3 (Simplified Cashier Shift UX & Header Quick Access)

Cashier ergonomics only. No schema change, no new permission, and no change to the money maths.

- **Components** — the shift sheets moved to `src/components/finance/` (`open-shift-sheet.tsx`,
  `close-shift-sheet.tsx`, `shift-summary-button.tsx`) so the app shell can reuse them, and
  `src/lib/shift.ts` holds the shared float / cash-drop / WhatsApp summary helpers.
- **Open shift** — one required `cashFloat` input, cleared every time the sheet opens. The detected
  `shiftType` travels as a hidden field together with the manual `LONG_SHIFT` override.
- **Close shift** — `totalInput` is the single source of truth. The calculator's sum mirrors into it
  while at least one denomination is filled and the field turns read-only with the hint
  **Otomatis dari kalkulator pecahan di bawah**; clearing every denomination returns control to the
  keyboard. The sheet resets its state on open and on `shift.id` change.
- **Server action** — `closeShift()` prefers the posted `actualCash` and falls back to the
  denomination sum, so fast mode and count mode both persist the same `actual_cash`, `cash_drop`,
  `variance`, and non-cash totals. `denominations` is written as `{ total }` when no notes were
  counted, keeping the column shape valid.
- **Header quick access** — `AppHeader` (mobile `< 1024px`) and `DesktopTopbar` (`>= 1024px`) render
  `ShiftStatusPill` when the viewer has `fo.actions` or `finance`. The sheets are mounted through
  `createPortal(document.body)` so the fixed header's `backdrop-blur` cannot clip them, and
  `router.refresh()` re-reads the shift state after a successful open or close.
- **Layout data** — `getShiftQuickAccess(viewer)` reads the single `OPEN` shift of the property (plus
  the opener's name) with one lightweight query instead of loading the whole dataset.
- **Mobile header** — two compact rows (property/title with notification + avatar, then business date
  + shift pill); the main content top offset moved from `4.5rem` to `6.5rem` to match.
- **Revalidation** — shift actions now also revalidate the folio routes (`/reservations` layout), so a
  handover started from Folio updates on return.

### 4.14 Release v1.9.2 (Transparent Cashier Shift Reconciliation)

Cashier visibility only. No schema change, no new permission, and no change to the money maths.

- **Shared builder** — `buildShiftCashReference(shift, payments)` in `src/lib/shift.ts` returns
  `{ shiftId, cashFloat, systemCashSales, expectedDrawerTotal, targetDeposit, nonCash, paymentCount }`.
  `buildFinance()` calls it once for the active shift (`FinanceData.activeShiftCashReference`),
  `getShiftCashReference()` in `src/lib/data.ts` calls it for the header sheet, and `closeShift()`
  calls it to persist `expected_cash`, `variance`, and the non-cash totals, so the three paths cannot
  drift apart.
- **Sheet layout** — `CloseShiftSheet` renders the **Acuan Sistem Shift Ini** card, then the single
  manual **Total Uang Fisik di Laci** input, then the variance pill/banner, then the collapsed
  **Hitung per Pecahan** calculator, the notes field, the 3-number summary, and the submit button.
- **Reference loading** — the `cashReference` prop is used when `/finance` already has the numbers;
  otherwise the sheet awaits `getShiftCashReferenceAction(shift.id)` on open. Form state
  (`totalInput`, calculator, notes) still resets on open and on `shift.id` change.
- **Variance copy** — exact match is `Pas dengan catatan sistem (Selisih Rp 0)`; a mismatch reads
  `Selisih ±Rp … — pastikan uang penjualan tunai ikut dihitung bersama modal laci.`
- **`/finance` copy** — the Active Shift cards (mobile + desktop) now lead with **Rekonsiliasi Kas
  Transparan**, and the desktop subtitle no longer mentions blind count.

### 4.15 Release v1.9.3 (Folio Utama & Folio Kedua Dynamic UX + Move Charges & Payments)

Split-bill usability only. The money maths, Night Audit, and reports are untouched: the database keeps
`'A'` / `'B'`, only the labels and the move paths changed.

- **Migration** — `0014_folio_window_move_and_lock_fix.sql` is idempotent: it (re)creates
  `enforce_verified_shift_lock()` on `payments` only, keeps `enforce_posting_date_lock()` on
  `folio_charges` and `payments`, adds `payments.folio_window` with the `A`/`B` check when missing,
  and finishes with `NOTIFY pgrst, 'reload schema';`.
- **Move exemption** — both lock functions compare `OLD` vs `NEW` field by field; when only
  `folio_window` differs and the parent reservation is not `CHECKED_OUT`, the update is allowed even
  for a past business date or a `VERIFIED` shift. `OTA_COLLECT` payments are excluded.
- **Server actions** — `moveFolioCharge()` was kept and `moveFolioPayment()` added, both gated by
  `fo.actions`, property-scoped, `CHECKED_OUT`-blocked, and revalidating the folio routes.
- **Labels** — `FOLIO_WINDOW_LABEL` / `WINDOW_NAME` / `SCOPE_LABEL` use *Folio Utama* and *Folio
  Kedua*; `postingErrorMessage()` maps `POSTING_DATE_LOCKED` to a readable Indonesian sentence.
- **Dynamic UI** — `showFolioB` is derived from the per-window charge/payment counts plus local
  `folioBRevealed` state, so the **+ Folio Kedua** button, the tab strip, the KPI row, the target
  selectors in both sheets, and the invoice scope picker all appear together.
- **Close Folio Kedua** — the `×` is enabled only when both counts are 0; otherwise it is disabled
  with the tooltip *Pindahkan semua item ke Folio Utama terlebih dahulu*.

### 4.16 Release v1.10.1 (Today Occupancy & Breakfast List Logic Alignment)

Night-accounting alignment only; no schema change and no change to folio, shift, or Night Audit
posting behaviour.

- **Occupancy Hari Ini** — `buildDashboard()` counts reservations with `status IN ('CONFIRMED',
  'IN_HOUSE')`, `check_in <= D`, and `check_out > D`. `check_out = D` departures no longer inflate
  the count, and the denominator is `rooms WHERE status <> 'OUT_OF_ORDER'` — the same numerator and
  denominator as `forecastBlocks` in **Rooms → Forecast**, so the two screens render identical
  occupancy for date `D`.
- **Daftar Sarapan Hari Ini** — the list filters `breakfast_pax > 0`, `status IN ('IN_HOUSE',
  'CHECKED_OUT')`, `check_in < D`, and `check_out >= D`. Same-day arrivals are removed because
  their breakfast starts on `D + 1`; checked-out departures remain until the business date moves.
- **Badges** — `BreakfastRow.status` is derived as `CHECKED_OUT` for checked-out rows, `DEPARTURE`
  when `check_out = D`, otherwise `IN_HOUSE`, and rendered as a pill in the shared responsive card.
- **Verification** — `npx tsc --noEmit`, `npm run lint`, and `npm run build` pass.

### 4.17 Release v1.10.2 (Auto-Redirect to Departures on Check-Out + Quick Folio/Invoice Toast)

Front-desk flow only; no schema change, no change to check-out locks, folio math, or Night Audit.

- **Tab deep link** — `DashboardClient` syncs its `filter` state from the `tab` search param in an
  effect keyed on that param, so a deep link or a `router.replace` from another screen activates the
  same tab on mobile and desktop. The server page keeps passing `initialTab` for the first paint.
- **Folio redirect** — `goToDeparturesAfterCheckout()` in `folio-client.tsx` builds
  `?tab=departures&checkedOutId=…&checkedOutRoom=…` and calls `router.replace`, wired through the
  `ActionForm` `onSuccess` hook of both `checkOut` forms and both `postRoomNightAndCheckOut` forms
  (desktop rail and mobile action bar). Force Check-Out keeps its existing in-place behaviour.
- **Today handling** — `StayCard` forwards `onCheckedOut(card)` to `DashboardClient`, which stores
  the toast, then either refreshes in place (already on Departures) or switches to Departures with
  `router.replace(dashboardUrl("departures"))`. In-House cards expose a guarded early Check-out that
  only appears for settled folios and uses `confirmMessage` before submitting.
- **Toast** — `src/components/ui/toast.tsx` renders a fixed, `pointer-events-none` container with a
  dark `inverse-surface` panel (`pointer-events-auto`), an auto-dismiss timer (7 s), a close button,
  and an action link; the `toast-in` keyframe lives in `src/app/globals.css`. The one-shot params are
  deleted from the URL with `router.replace` immediately after being read.
- **Verification** — `npx tsc --noEmit`, `npm run lint`, and `npm run build` pass.

### 4.18 Release v1.10.3 (Manual Signature on Folio Print Bill + Printable Guest Registration Card)

Print-document split only; no schema change and no change to folio math, check-out locks, or Night Audit.

- **Invoice** — `InvoiceDocument` and `InvoiceSheet` in
  `src/app/(app)/reservations/[id]/invoice-sheet.tsx` lost their `signatureUrl` prop, so no signed URL
  is resolved and no `<img>` is rendered on the financial document. The footer is a `grid-cols-2`
  block: **Tamu / Guest** (guest name under the line) and **Kasir / Front Office** (blank staff line),
  with the caption *Tanda tangan manual (tinta basah) pada saat serah terima dokumen.*
- **Registration card** — `src/app/(app)/reservations/[id]/registration-card-sheet.tsx` exports
  `RegistrationCardSheet`. The modal resolves the signature through the existing
  `getGuestSignatureUrl` server action (`fo.actions` permission, 300 s signed URL) only when it opens
  and `reservations.signature_path` is set, then renders the document twice: inside the scrollable
  modal body and in a `hidden print:block` `#registration-card-print` container, mirroring the
  invoice/receipt pattern. House rules lived in a local `HOUSE_RULES` constant so the printed terms
  stayed identical for every property (v1.14.2 replaced that constant with the per-property
  `properties.house_rules` list resolved by `src/lib/house-rules.ts`).
- **Folio wiring** — `folio-client.tsx` gained `registrationCardOpen` state and a **Cetak Reg. Card**
  button next to **Cetak / PDF Invoice**; the previous `invoiceSignatureUrl` state and its effect were
  removed. `Profil Tamu → Lihat TTD` remains the staff-only way to inspect the digital signature in
  the app.
- **Print CSS** — `#registration-card-print` was added to the whitelist and to the `padding: 0` group
  in `src/app/globals.css`, so `window.print()` outputs the card alone.
- **Verification** — `npx tsc --noEmit`, `npm run lint`, and `npm run build` pass.

### 4.19 Release v1.10.4 (Housekeeping Performance Report Revamp)

Reports-only release; no schema change and no change to folio math, room status transitions, or Night
Audit.

- **Selector** — `src/lib/selectors.ts` gains `buildHousekeepingSummary(dataset, from, to)`, which
  filters `housekeeping_logs` by the property-timezone calendar date and returns three pre-aggregated
  blocks: `staff` (`staffId`, `staffName`, `roomsCleaned`, `roomsInspected`, `share`), `readiness`
  (`byFloor` / `byType`, each row carrying `total`, `clean`, `dirty`, `ooo`, `readyPct`), and `ooo`
  (`roomId`, `roomNumber`, `roomTypeName`, `active`, `reason`, `frequency`). The housekeeping branch of
  `buildReport()` now returns `housekeeping: buildHousekeepingSummary(...)` and **no `segmentSummary`**;
  its tables are `Cleaning log` and the retitled `Room notes` (non-OOO rooms with notes).
- **Types** — `src/lib/types.ts` adds `HousekeepingStaffRow`, `HousekeepingReadinessRow`,
  `HousekeepingOooRow`, `HousekeepingSummary`, and the optional `ReportData.housekeeping` field, so
  every consumer stays type-safe without a second fetch.
- **UI** — `reports-client.tsx` renders `StaffProductivityCard`, `RoomReadinessCard` (with the
  `Per Lantai` / `Per Tipe` segmented toggle held in local state) and `OutOfOrderCard` for
  `module === "housekeeping"` on both layouts; `report.tables` are no longer treated as a
  composition breakdown for this module, so the generic `BreakdownCard` / `TableCard` treatment only
  applies to the detail tables. `PrintTable` was extracted so the print-only report prints the same
  blocks, and the OOO card returns the single green banner when `rows.length === 0`.
- **CSV** — `reportToCsv()` appends `Housekeeping Staff Productivity`, `Housekeeping Room Readiness by
  Floor`, `Housekeeping Room Readiness by Type`, and `Housekeeping Out of Order & Incidents`, so the
  export keeps the staff totals that used to live in the removed `Staff performance` table.
- **Verification** — `npx tsc --noEmit`, `npm run lint`, and `npm run build` pass.

### 4.20 Release v1.11.0 (Partner SaaS Subscriptions)

Commercial release. One migration, three new screens (`/register`, `/admin/login`, `/admin`), one new
access gate, and server-side room quota enforcement.

- **Pricing library** — `src/lib/billing.ts` exports the plan catalog, `EXTRA_ROOM_PRICE = 15_000`,
  `TRIAL_DAYS = 14`, `BILLING_CYCLE_DAYS = 30`, `maxRoomsFor(plan, extraRooms)`,
  `monthlyPriceFor(plan, extraRooms)`, `recommendPlanForRooms(roomCount)`, `formatRupiah` /
  `formatMonthlyPrice`, `subscriptionOf(property)` (returns status, due date, plan, quota, price),
  `daysUntil`, and `supportWhatsappUrl()`. It is pure: the same numbers are used by the browser
  preview, the server action, and the admin console.
- **Registration** — `src/app/actions/auth.ts` keeps `bootstrap(supabase, input)`; `signUp` stores
  `property_name`, `full_name`, `city`, `plan`, `extra_rooms`, and `rooms_estimate` in user metadata
  and calls `bootstrap_property(p_name, p_full_name, p_email, p_city, p_plan, p_extra_rooms)` with a
  quote recomputed on the server. `register-form.tsx` renders the live preview card.
- **Gate** — `src/components/billing/subscription-gate.tsx` (`SubscriptionBlockedScreen`) is rendered
  by `src/app/(app)/layout.tsx` when `subscriptionOf(property)` reports `SUSPENDED`, an expired
  `TRIAL`, or an expired `ACTIVE`. Demo viewers always pass.
- **Quota** — `createRoom` in `src/app/actions/settings.ts` reads the property plan + extra rooms,
  counts `rooms`, and refuses to exceed `maxRoomsFor(...)`;
  `RoomSection` in `settings-client.tsx` shows `used / max` and `Paket <Plan>`.
- **Admin console** — `src/lib/platform-admin.ts` (`getPlatformAdmin`, `requirePlatformAdmin`,
  `getAdminOverview`) wraps the `admin_*` RPCs and derives the KPI payload (totals, MRR, due-soon).
  `src/app/actions/platform.ts` holds `adminSignIn`, `adminSignOut`, `adminUpdateSubscription`,
  `adminExtendSubscription` (+30 days, status `ACTIVE`), and `adminToggleSuspension`, all guarded by
  `requirePlatformAdmin()`. `src/app/admin/page.tsx` + `admin-client.tsx` render the KPIs, the
  searchable table, and the subscription sheet.
- **Middleware** — `src/lib/supabase/middleware.ts` sends signed-out `/admin/*` visitors to
  `/admin/login` (not `/login`), keeping the two doors separate.
- **Verification** — `npx tsc --noEmit`, `npm run lint`, and `npm run build` pass; the demo workspace
  renders the quota (`24 / 50 kamar • Paket Pro`) and never hits the billing gate.

### 4.21 Release v1.12.0 (Multi-Property, Assisted Onboarding & Owner Staff Accounts)

- **Membership model** — `supabase/migrations/0017_multi_property_and_staff_management.sql` creates
  `public.property_memberships` (unique per user + property) and `public.user_active_property`
  (one active branch per user), backfills both from `public.staff`, and rewrites
  `public.current_property_id()` to resolve the active branch with three fallbacks.
- **Switcher** — `getMyProperties()` in `src/lib/properties.ts` wraps `list_my_properties()` and returns
  `[]` when the RPC is missing, so an older database still renders. `PropertySwitcher` is a client
  component that calls the `switchActiveProperty` server action (→ `switch_active_property` RPC) and
  then `router.refresh()`; it is mounted in `AppHeader`, `DesktopSidebar`, `DesktopTopbar`, and the
  blocked-subscription screen when the account owns more than one active branch.
- **Assisted onboarding** — `adminProvisionProperty` in `src/app/actions/platform.ts` requires a
  platform admin, resolves or creates the Owner's auth account with `ensureAuthAccount()`
  (`email_confirm: true`), then calls `admin_provision_property(...)`. The admin console renders the
  form inside `ProvisionPartnerForm` with a live price preview and shows a success toast with the login
  details. Missing `SUPABASE_SERVICE_ROLE_KEY` yields
  `SERVICE_ROLE_MISSING_MESSAGE` ("…Tambahkan kunci service role pada .env.local…").
- **Owner staff accounts** — `getPropertyTeam()` in `src/lib/team.ts` reads the active property's
  memberships (falling back to `staff` rows in Demo Mode / pre-migration databases). `createStaffMember`,
  `updateStaffRole`, and `setStaffActive` in `src/app/actions/settings.ts` all require
  `settings.manage` and delegate the write to `owner_upsert_membership(...)`, which keeps `staff` and
  `user_active_property` in sync and blocks self-deactivation / self-demotion.
- **Safety rails** — an invited staff member who signs in for the first time joins their existing
  membership instead of creating a hotel; a deactivated branch is skipped by `current_property_id()`;
  and a branch whose subscription is suspended can be left with one click instead of logging out.
- **Verification** — the full migration chain (0001 → 0017) was applied twice on a real Postgres
  instance (idempotent), and the switcher, provisioning, staff lifecycle and guard paths were exercised
  end to end. `npx tsc --noEmit`, `npm run lint`, and `npm run build` all pass.

### 4.22 Release v1.12.1 (Room CRUD in Settings & Multi-Branch Staff Assignment)

- **Room CRUD** — `updateRoom` and `deleteRoom` in `src/app/actions/settings.ts` are gated by
  `actionContext("settings.manage")`. `RoomSection` renders pencil/trash buttons per card, an edit sheet
  (nomor, lantai, kategori) and a delete confirmation sheet. The duplicate check runs before the write
  (`rooms` also keeps `unique (property_id, room_number)`), and both actions read back the affected rows
  (`.select("id")`) so an RLS rejection surfaces as a clear Indonesian error instead of a fake success.
- **Delete rules** — active reservations (`CONFIRMED` / `IN_HOUSE`) block with the "reservasi aktif"
  message; any other reservation or a `room_moves` reference blocks with the "riwayat transaksi" message;
  a room with no history is deleted permanently after removing orphan `housekeeping_logs`, which frees one
  subscription room slot immediately (`subscriptionOf(...).maxRooms` counts `rooms` rows).
- **Branch-scoped permissions** — `public.has_property_permission(uuid, text)` answers the permission
  question for an explicit branch. `list_manageable_properties()` returns the branches the caller can
  manage plus each branch's roles, so the client can match a role by name and offer a per-branch override.
- **Branch-scoped staff upsert** — `owner_upsert_branch_membership(...)` mirrors
  `owner_upsert_membership(...)` (same `staff` / `user_active_property` fallback) but takes the property as
  a parameter, which is what makes one-submit multi-branch assignment possible.
- **Adaptive staff UI** — `getManageableProperties()` in `src/lib/properties.ts` returns `[]` in Demo Mode
  and on a database without 0018. `SettingsClient` passes the list to `AddStaffFields` and
  `BranchAssignmentFields`; the Assign Cabang section only renders when 2+ branches exist, so a
  single-hotel Owner sees the exact v1.12.0 form.
- **Verification** — `npx tsc --noEmit`, `npm run lint`, and `npm run build` pass; migrations 0001 → 0018
  apply in order on a clean PostgreSQL 17 instance and 0018 can be re-run without error.

### 4.23 Release v1.12.2 (Avatar Profile Menu, Edit Full Name & Change Password)

- **Self-service rename** — `update_my_profile(p_full_name text)` is `SECURITY DEFINER` with
  `SET search_path = public` and is the only write path for a display name. It takes no user id: the
  target is always `auth.uid()`, so a caller cannot rename another account. The trimmed value goes to
  `staff.full_name` (`where id = auth.uid()`) and to every `property_memberships.full_name`
  (`where user_id = auth.uid()`), which keeps the header, the registration card, the property switcher
  and every pre-v1.12 query on the same name across branches.
- **Auth metadata stays in sync** — `updateMyProfile` (`src/app/actions/profile.ts`) calls the RPC, then
  `supabase.auth.updateUser({ data: { full_name } })`, then `revalidatePath("/", "layout")`. The client
  follows with `router.refresh()`, so the avatar initials and the name in the header re-render without a
  manual reload.
- **Password rotation requires the current password** — `changeMyPassword` reads the session email with
  `auth.getUser()`, re-authenticates through `signInWithPassword({ email, password: currentPassword })`,
  and only then calls `auth.updateUser({ password: newPassword })`. A wrong current password returns
  *"Password saat ini tidak sesuai."* before any write, so a borrowed session cannot take the account
  over. Server-side validation: current password required, new password ≥ 6 characters, confirmation
  must match. Passwords are read untrimmed because leading/trailing spaces are significant.
- **No password in `public`** — nothing is stored in the application schema; Supabase Auth owns the
  credential and the server action talks to it over the SSR client with the user's own JWT. The service
  role key is never involved.
- **One component, two shells** — `ProfileMenu` (`src/components/shell/profile-menu.tsx`) renders the
  trigger, the popover, both `BottomSheet` modals, and the success `Toast`. `variant="mobile"` is the
  avatar-only button in `AppHeader`; `variant="desktop"` is the avatar + name + role block in
  `DesktopTopbar`. Outside click and `Escape` close the popover, mirroring `PropertySwitcher`.
- **Demo Mode** — the layout passes `isDemo`, so both modals render a notice instead of a form and no RPC
  or Auth call is attempted. The seeded identity still fills the popover header.
- **Verification** — `npx tsc --noEmit`, `npm run lint`, and `npm run build` pass; `0019` is idempotent
  (`create or replace function`, `revoke`/`grant`) and can be re-run on an existing database.

---

## 5. Non-Functional Requirements

- **Responsive**: both mobile (`< 1024px`) and desktop (`>= 1024px`) layouts must remain clean and
  consistent with the existing design tokens.
- **Zero errors**: `npx tsc --noEmit`, `npm run lint`, and `npm run build` must pass.
- **Security**: all money and stock movements run through server actions with permission checks and
  Postgres RLS; the browser never holds the service role key.
- **Identity data privacy**: KTP photos live in the private `guest-ids` bucket only, are readable
  solely through a 300-second signed URL, and are scoped to `{property_id}/…` by Storage RLS. OCR runs
  100% locally with `tesseract.js`: there is no OCR endpoint and no external AI provider, so the
  scanned JPEG never leaves the browser before the reservation is saved.
- **Payload limits**: captures are compressed to max 1000 px / JPEG 70% (~60–120 KB) before upload;
  the `guest-ids` bucket enforces a 500 KB object cap.
- **Auditability**: force check-out, blacklist changes, split-bill moves, room moves, reservation
  edits, rate overrides, locked postings, and KTP re-scans (`guest.id_card_path`) retain actor,
  reason, and timestamps. Room moves and change logs are append-only at the database policy level.
- **Demo mode**: without Supabase credentials the app runs on the seeded read-only dataset, including
  the v1.1 through v1.8 fields (titles, nationalities, guarantee types, all seven segments, property
  active/default segments, an unassigned advance booking, an overdue 6 PM release, business-date
  stamps, forecast blocks, a completed Night Audit history entry, shift types, petty cash floats, cash
  drops, non-cash shift totals, denomination snapshots, an active add-on catalog with NETT and
  FOLLOW_PROPERTY items, sample room-move + rate-override timeline entries, and `id_card_path` on
  guests), so every screen — including the invoice, pro-forma, receipt, WhatsApp confirmation, room
  move modal, edit modal, KTP scanner, and change history — can be reviewed without a backend. Demo
  mode also carries a subscription (`PRO`, `ACTIVE`) and is **never** blocked by the v1.11 billing
  gate, so `/register` pricing, the Settings room quota, and every partner module stay explorable
  while `/admin` redirects to `/admin/login` (no platform identity exists in the demo dataset).
- **Timezone correctness**: the 6 PM release badge and every "today" comparison use the property
  timezone (`properties.timezone`), never the browser clock or the server locale.

---

## 6. Data Model Touchpoints

| Table | v1.1 → v1.8 columns & behaviour |
| --- | --- |
| `properties` | v1.3 adds `current_business_date` (date, property-local today, not null). Advanced only by `run_night_audit()`. v1.4 adds `active_segments` (JSONB array, default all seven) and `default_segment` (`TEXT`, default `'WALK_IN'`, `properties_default_segment_check`). |
| `guests` | `is_blacklisted`, `blacklist_reason`, `notes`; indexes on name, phone, ID number, blacklist. v1.2 adds `title` (`'Mr.'`/`'Mrs.'`/`'Ms.'`) and `nationality` (alpha-3, default `'INA'`). v1.8 adds `id_card_path` (`TEXT`, nullable) pointing at `guest-ids/{property_id}/{guest_id}.jpg`. v1.9 adds `address` (`TEXT`, nullable) filled manually or by e-KTP OCR. |
| `storage.buckets` / `storage.objects` (v1.8) | Private `guest-ids` bucket: `public = false`, `file_size_limit = 524288`, `allowed_mime_types = ARRAY['image/jpeg', 'image/webp']`. Policies `guest_ids_select` / `guest_ids_insert` / `guest_ids_update` / `guest_ids_delete` for `authenticated`, gated by `(storage.foldername(name))[1] = public.current_property_id()::text` plus `has_permission('fo.actions')` or `has_permission('today')`. |
| `storage.buckets` / `storage.objects` (v1.9) | Private `guest-signatures` bucket: `public = false`, `file_size_limit = 204800`, `allowed_mime_types = ARRAY['image/png']`. Policies `guest_signatures_select` / `_insert` / `_update` for `authenticated`, same property-folder and permission gate. Objects live at `guest-signatures/{property_id}/{reservation_id}.png`. |
| `folio_charges` | `folio_window` (`'A'`/`'B'`, labelled Folio Utama / Folio Kedua), posting-date lock trigger. v1.9.3 keeps `enforce_posting_date_lock()` here only and allows a folio-window-only move before Check-Out. v1.3 adds `business_date` (date) and `is_room_night_charge` (boolean, default false) with unique partial index `(reservation_id, business_date) WHERE is_room_night_charge = TRUE`. v1.6 keeps the same insert path for catalog quick-pick charges; only `tax_amount` changes (0 for `NETT`, property PB1 + service for `FOLLOW_PROPERTY`). |
| `payments` | `folio_window` (`'A'`/`'B'`, `TEXT NOT NULL DEFAULT 'A'` + `CHECK (folio_window IN ('A', 'B'))`, index `payments_window_idx (reservation_id, folio_window)`), posting-date lock trigger plus (v1.9.3) the dedicated `enforce_verified_shift_lock()` trigger; both allow a folio-window-only move before Check-Out, except for `OTA_COLLECT`. v1.3 adds `business_date` (date). v1.6 adds no column; each row is printable as a Kwitansi. |
| `addon_items` | v1.6 catalog: `property_id`, `name`, `category` (`EXTRA_BED` / `FNB` / `LAUNDRY` / `OTHER`), `unit_price` (`NUMERIC(12,2)`, `>= 0`), `tax_behavior` (`NETT` / `FOLLOW_PROPERTY`, default `NETT`), `is_active` (default true), `created_at`, `updated_at`; `UNIQUE (property_id, name)`, `addon_items_property_active_idx (property_id, is_active)`, RLS select for staff in the property and writes guarded by `settings.manage`. |
| `night_audits` | v1.3 snapshot: `property_id`, `business_date`, `rooms_posted`, `no_shows_marked`, `total_available_rooms`, `occupied_rooms`, `occupancy_rate`, `room_revenue_nett`, `breakfast_revenue_nett`, `arr`, `revpar`, `cashier_summary` (JSONB), `created_by`, `created_at`; `UNIQUE (property_id, business_date)`; RLS select/insert guarded by `night_audit`. |
| `reservations` | `force_checkout_reason`, `force_checked_out_by`, `force_checked_out_at`; meal plan snapshot: `meal_plan_id`, `meal_plan_code`, `breakfast_pax`, `breakfast_rate_per_pax`, `breakfast_allocation`. v1.2 adds `guarantee_type`, `segment`, nullable `room_id`, and `reservations_room_window_idx (property_id, room_id, check_in, check_out)`. v1.4 widens `reservations_segment_check` to the seven segments and adds `reservations_forecast_idx (property_id, room_type_id, status, check_in, check_out)`. |
| `payments` (v1.2) | `method` accepts `EDC` in addition to `CASH`, `TRANSFER`, `QRIS`, `OTA_COLLECT`, `DEPOSIT`, `DEPOSIT_REFUND`. |
| `meal_plans` | `property_id`, `code`, `name`, `includes_breakfast`, `breakfast_rate_per_pax` (Nett), `is_default`, `is_active`; unique `(property_id, code)`, one default per property; RLS select/write. |
| `rate_plans` (v1.10) | `property_id`, `room_type_id` (nullable = all room types), `name`, `code`, `modifier_type` (`PERCENT` / `AMOUNT`), `modifier_value`, `default_segment` (`TEXT`, nullable, seven uppercase segments), `is_active`; unique `(property_id, code)`. Seeded `BAR` / `CORP` / `PROMO` per property. |
| `reservations` (v1.10) | `rate_plan_id` (`UUID` → `rate_plans.id`, `ON DELETE SET NULL`) and `rate_plan_code` (`TEXT` snapshot of `rate_plans.code`) so Folio, Invoice, and Reports stay readable after a plan is renamed or deactivated. |
| `shifts` | Source of the verified-shift lock for payments. v1.5 adds `shift_type` (`TEXT`, default `'MORNING'`, `shifts_shift_type_check`), `business_date` (`DATE`, backfilled from `opened_at` in the property timezone), `cash_float` and `cash_drop` (`NUMERIC(12,2)`, `>= 0`), `expected_qris` / `expected_transfer` / `expected_edc` (`NUMERIC(12,2)`), and `denominations` (`JSONB`, default `'{}'`), plus `shifts_property_business_date_idx (property_id, business_date DESC)`. |
| `shifts` / `payments` (v1.10.5) | No new columns. Read-only source for the **Cashier Shift Report — Income Audit**: `shifts` supplies the drawer snapshot (`cash_float`, `expected_cash`, `actual_cash`, `cash_drop`, `variance`, `expected_qris` / `expected_transfer` / `expected_edc`, `closing_notes`, `audit_notes`) and `payments.shift_id` supplies the itemized transactions, joined to `reservations` → `guests` / `rooms` for booking code, room number, and guest name. |
| `ota_receivables` | Unchanged; settled from Finance. |
| `room_moves` | v1.7 append-only audit: `property_id`, `reservation_id`, `from_room_id`, `to_room_id`, `from_room_type_id`, `to_room_type_id`, `old_room_status` (`CLEAN` / `DIRTY` / `OUT_OF_ORDER`), `rate_action` (`KEEP_OLD` / `USE_NEW` / `CUSTOM`), `old_rate`, `new_rate`, `reason`, `business_date`, `moved_by`, `created_at`; index `(reservation_id, created_at DESC)`; RLS select for the property and insert guarded by `fo.actions`. |
| `reservation_change_logs` | v1.7 append-only audit: `property_id`, `reservation_id`, `action_type` (`EDIT_RESERVATION` / `RATE_OVERRIDE` / `ROOM_MOVE` / `GUEST_UPDATE`), `changes` JSONB (`{ field: { old, new } }`), `reason`, `business_date`, `changed_by`, `created_at`; index `(reservation_id, created_at DESC)`; RLS select for the property and insert guarded by `fo.actions`. |
| `reservations` (v1.7) | No new columns. `room_id`, `room_type_id`, `room_rate`, `room_total`, `service_charge`, `pb1`, `total_amount`, and `breakfast_allocation` are updated by the `move_room` RPC and the state-aware edit action; `folio_charges` are never rewritten. |
| `reservations` (v1.9) | `signature_path` (`TEXT`), `signed_at` (`TIMESTAMPTZ`), `signature_token` (`UUID`), `signature_token_expires_at` (`TIMESTAMPTZ`), plus partial index `reservations_signature_token_idx (signature_token) WHERE signature_token IS NOT NULL`. The token columns are single-use capability fields cleared by `complete_guest_signature`. |
| `properties` (v1.14.2) | `house_rules` (`JSONB`, nullable, `properties_house_rules_array_check`: `IS NULL OR jsonb_typeof(house_rules) = 'array'`) — ordered guest house-rule strings, `null` = the six built-in hospitality defaults; `show_house_rules_on_confirmation` (`BOOLEAN NOT NULL DEFAULT false`) — opt-in compact house-rules block on the Reservation Confirmation PDF. `get_signature_request()` is re-created to return `house_rules` for the public QR signing page. |
| `properties` (v1.11) | `city` (`TEXT`, nullable), `subscription_plan` (`TEXT NOT NULL DEFAULT 'STARTER'`, `CHECK IN ('STARTER','BASIC','GROWTH','STANDARD','PRO')`), `extra_rooms` (`INTEGER NOT NULL DEFAULT 0`, `CHECK >= 0`), `subscription_status` (`TEXT NOT NULL DEFAULT 'TRIAL'`, `CHECK IN ('TRIAL','ACTIVE','SUSPENDED')`), `trial_ends_at` / `subscription_ends_at` (`TIMESTAMPTZ`, nullable). Existing rows with both dates `null` are backfilled to `ACTIVE` + `now() + interval '30 days'`. Trigger `guard_property_subscription` (`BEFORE INSERT OR UPDATE`) keeps billing admin-only. |
| `platform_admins` (v1.11) | `user_id` (`UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`), `email` (`TEXT`), `full_name` (`TEXT`), `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`). RLS enabled with a select policy limited to the caller's own row; grants are `SELECT` only, so admins are provisioned by SQL (service role), never from the app. Helper `public.is_platform_admin()` (`SECURITY DEFINER`, `SET search_path = public`) answers the guard question. |
| `property_memberships` (v1.12) | `id` (`UUID PK`), `user_id` (`UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`), `property_id` (`UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE`), `role_id` (`UUID NOT NULL REFERENCES roles(id)`), `full_name` (`TEXT NOT NULL`), `email` (`TEXT NOT NULL`), `is_active` (`BOOLEAN NOT NULL DEFAULT true`), `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`), `UNIQUE (user_id, property_id)`; indexes on `user_id` and `(property_id, is_active)`. RLS `SELECT` for `user_id = auth.uid()` **or** `property_id = current_property_id()`; writes only through `SECURITY DEFINER` RPCs. |
| `user_active_property` (v1.12) | `user_id` (`UUID PK REFERENCES auth.users(id) ON DELETE CASCADE`), `property_id` (`UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE`), `updated_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`). RLS `SELECT` / `UPDATE` limited to the caller's own row. |
| `current_property_id()` (v1.12) | Replaces the single `staff` lookup: active branch from `user_active_property` verified against an active membership → first active `property_memberships` row → legacy `staff.property_id`. Every RLS policy on every table keeps using this function, so one switch moves the whole workspace. |
| `has_property_permission()` (v1.12.1) | `SECURITY DEFINER`, `STABLE`, `SET search_path = public`. `has_property_permission(p_property_id uuid, p_permission text)` reads an active `property_memberships` row of `auth.uid()` for that branch and returns `roles.is_system_owner OR roles.permissions ? p_permission`. |
| `list_manageable_properties()` (v1.12.1) | `SECURITY DEFINER`, `SET search_path = public`. Returns `property_id`, `name`, `city`, `is_current`, `roles` (`JSONB` array of `{ id, name, is_system_owner }`) for every branch where the caller holds `settings.manage`. |
| `owner_upsert_branch_membership()` (v1.12.1) | `SECURITY DEFINER`, `SET search_path = public`. `(p_property_id, p_user_id, p_role_id, p_full_name, p_email, p_is_active default true)` → `JSONB`. Guards: `PROPERTY_REQUIRED`, `FORBIDDEN` (no `settings.manage` on that branch), `USER_NOT_FOUND`, `ROLE_NOT_FOUND` (role of another property), `CANNOT_DEACTIVATE_SELF`, `CANNOT_DEMOTE_SELF`. Writes `property_memberships` and keeps `staff` / `user_active_property` consistent. |
| `rooms` (v1.12.1) | No new columns. `rooms_update_settings` adds an `UPDATE` policy for `settings.manage` alongside the v1.0 `rooms_update` policy (`rooms`), so Settings can edit nomor/lantai/kategori while Housekeeping keeps its own path. Deletion stays guarded by `rooms_delete` (`settings.manage`). |
| `update_my_profile()` (v1.12.2) | `SECURITY DEFINER`, `SET search_path = public`, `GRANT EXECUTE` to `authenticated` only. `update_my_profile(p_full_name text)` raises `AUTH_REQUIRED` / `FULL_NAME_REQUIRED`, then writes `btrim(p_full_name)` to `staff.full_name` (`where id = auth.uid()`, also bumping `updated_at`) and to every `property_memberships.full_name` of the caller (`where user_id = auth.uid()`). Returns `{ user_id, full_name }`. No new columns and no new tables — the login email and the password stay in Supabase Auth. |
| `market_segments` (v1.14.0) | `id` (`UUID PK`), `property_id` (`UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE`), `code` (`TEXT NOT NULL`, `market_segments_code_check` `^[A-Z][A-Z0-9_]{1,31}$`), `label` (`TEXT NOT NULL`), `hint` (`TEXT`), `allow_zero_rate` (`BOOLEAN NOT NULL DEFAULT false`), `is_active` (`BOOLEAN NOT NULL DEFAULT true`), `is_default` (`BOOLEAN NOT NULL DEFAULT false`), `sort_order` (`INTEGER NOT NULL DEFAULT 0`), `created_at` / `updated_at`. `UNIQUE (property_id, code)` via `market_segments_property_code_idx`; `market_segments_property_active_idx (property_id, is_active, sort_order)`; `market_segments_set_updated_at` trigger; RLS select for the property and insert/update/delete guarded by `settings.manage`; `protect_market_segment_delete()` raises `SEGMENT_IN_USE`. |
| `reservations` (v1.14.0) | `signature_reused_from` (`UUID` → `reservations.id`, `ON DELETE SET NULL`) and `signature_verified_by` (`UUID`), both nullable, plus `reservations_signature_reused_idx` and the repeater lookup index `reservations_guest_signature_idx (property_id, guest_id, signed_at DESC) WHERE signature_path IS NOT NULL`. `reservations_segment_check` relaxes to an uppercase-slug check. |
| `folio_charges` (v1.14.0) | `is_voided` (`BOOLEAN NOT NULL DEFAULT false`), `voided_at` (`TIMESTAMPTZ`), `voided_by` (`UUID`), `void_reason` (`TEXT`), `rebate_of_charge_id` (`UUID` → `folio_charges.id`, `ON DELETE SET NULL`), `is_rebate` (`BOOLEAN NOT NULL DEFAULT false`); partial indexes `folio_charges_void_idx (reservation_id) WHERE is_voided` and `folio_charges_rebate_idx (rebate_of_charge_id) WHERE rebate_of_charge_id IS NOT NULL`. Voided rows stay in the table and are excluded from every balance; rebate rows carry a negative `amount` / `tax_amount`. |
| `get_guest_latest_signature()` / `void_folio_charge()` / `rebate_folio_charge()` / `segment_allows_zero_rate()` (v1.14.0) | `SECURITY DEFINER`, `SET search_path = public`, `GRANT EXECUTE` to `authenticated`. The first answers the repeater lookup, the middle two perform the audited folio corrections, and `segment_allows_zero_rate(p_property_id, p_segment)` is the single SQL answer to *"may this stay be priced Rp 0?"*. |
| `housekeeping_logs` (v1.10.4) | No new columns. Read-only source for the revamped Housekeeping report: `started_at`/`completed_at` feed **Kamar Dibersihkan** and the OOO frequency, `notes` feeds the OOO reason, and `staff_id` feeds the productivity grouping. There is still no `INSPECTED` action, so **Kamar Diinspeksi** stays `0`. |
| `shift_cash_drops` (v1.15.0) | `id` (`UUID PK`), `property_id` (`UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE`), `shift_id` (`UUID NOT NULL REFERENCES shifts(id) ON DELETE CASCADE`), `amount` (`NUMERIC(14,2) NOT NULL CHECK (amount > 0)`), `envelope_number` (`TEXT`), `notes` (`TEXT`), `dropped_by` (`UUID`), `witness_name` (`TEXT`), `created_at` (`TIMESTAMPTZ NOT NULL DEFAULT now()`); indexes `shift_cash_drops_shift_idx (shift_id, created_at)` and `shift_cash_drops_property_idx (property_id, created_at DESC)`; RLS `SELECT`/`INSERT`/`UPDATE` for the active property (`fo.actions` \| `finance` \| `settings.manage`), `DELETE` only for `finance` \| `settings.manage`. |
| `payments` (v1.15.0) | `method` becomes `TEXT NOT NULL` guarded by `payments_method_check` (`CASH`, `TRANSFER`, `QRIS`, `EDC`, `CITY_LEDGER`, `OTA_COLLECT`, `DEPOSIT`, `DEPOSIT_REFUND`); `public.payment_method` keeps `CITY_LEDGER` for partner casts. `is_refund` (`BOOLEAN NOT NULL DEFAULT false`), `shift_id` guaranteed (`UUID REFERENCES shifts(id) ON DELETE SET NULL`), index `payments_shift_refund_idx (shift_id, is_refund)`. |
| `shifts` (v1.15.0) | `cash_float_retained`, `remittance_amount`, `cash_drop_total`, `variance_amount` (`NUMERIC(14,2) NOT NULL DEFAULT 0`), `variance_note` (`TEXT`), `closing_checklist` (`JSONB`: `{ items, all_checked, submitted_at }`). Closed legacy shifts are backfilled from `cash_drop` / `cash_float` / `opening_cash` / `variance`. |
| `run_night_audit()` / `run_auto_night_audit_for_property()` (v1.15.0) | Bodies identical to v1.14.3 (including `reservation_night_rate()` pricing) except `cashier_summary`, which keeps `CASH` / `QRIS` / `TRANSFER` / `EDC` (now excluding `is_refund` rows) and adds `CITY_LEDGER` (gross inflow) and `REFUND` (gross refunds of the business date). No column is repurposed, so historical audit rows stay readable. |
| `reservation_night_rate()` / `run_night_audit()` / `run_auto_night_audit_for_property()` (v1.14.3) | No new columns or tables. `reservation_night_rate(p_reservation public.reservations, p_business_date date)` is `IMMUTABLE` SQL that resolves one night's net room price (ISO date match in `reservations.nightly_rates` → positional night index → `coalesce(room_rate, round(room_total / greatest(nights, 1), 2))`) and is granted to `authenticated, service_role`. Both Night Audit writers are re-created to insert `unit_price` = the night rate, `amount` = net room share × night share, and `tax_amount` = `(service_charge + pb1) / nights` × night share, so each posted night matches the guest's bill while the sum still equals `reservations.total_amount`. |

---

## 7. Out of Scope for v1.7 – v1.9

- Automatic WhatsApp delivery through the WhatsApp Business API. v1.6 copies a formatted booking
  confirmation and shift summary to the clipboard; the cashier still pastes and sends it.
- Server-side PDF generation or archived PDF storage. Invoice and receipt PDFs are produced by the
  browser's **Print → Save as PDF**.
- E-invoice / e-Faktur / tax-authority integration. The printed invoice is an operational guest
  document, not a tax invoice.
- Add-on inventory, stock levels, or recipe/COGS tracking. The catalog stores a name, category, price,
  and tax rule only.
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
- Rewriting or voiding already-posted `folio_charges` when a room rate changes or a guest moves
  rooms. v1.7 changes reservation totals for unposted nights only; correcting a posted night remains
  a separate, permission-gated folio adjustment.
- Automatic room-move suggestions, waitlists, or bulk/group room moves.
- Moving a reservation between properties or merging two reservations.
- Editing the change log. `room_moves` and `reservation_change_logs` are append-only by design; a
  correction creates a new entry.
- Approval workflows for rate overrides. v1.7 records the actor and mandatory reason but does not
  require a second approver.
- OCR of other documents (SIM, NPWP, visa, birth certificate). v1.8 extracts e-KTP fields only, and
  the local `tesseract.js` parser is tuned for the Indonesian e-KTP layout.
- Face matching, liveness detection, or blacklist verification against an external identity service.
  v1.8 reads the printed fields; it does not verify that the document is genuine.
- Server-side image editing, cropping UI, or manual rotation of a KTP capture. Compression is
  automatic (max 1000 px, JPEG 70%); staff retake the photo if the frame is poor.
- Batch or bulk KTP import, and retroactive OCR of documents stored before v1.8.
- KTP retention policies, automatic expiry, or purge jobs. Documents stay in the private bucket until
  a future release adds retention rules.
- Public or long-lived KTP links, and any KTP data in WhatsApp messages, invoices, receipts, or CSV
  exports. Access is limited to a 5-minute signed URL inside the folio screen.
- Automatic shift open / close on a schedule, on first payment, or on Night Audit. The header pill is a
  shortcut to the same manual, audited actions.
- Voice input or photo/OCR counting of the cash drawer. The total is still typed directly or counted
  per denomination.
- Per-denomination reconciliation for non-cash methods. QRIS, Transfer, and EDC stay captured as shift
  totals and are verified by Finance.
- Legally certified or PKI-based electronic signatures. The v1.9 PNG is an operational consent record
  for the registration card, not a certified digital signature.
- Biometric, face-match, or liveness verification of the signing guest.
- Offline check-in with a deferred signature upload. Both the canvas and QR paths require a live
  connection so the signature is stored before `IN_HOUSE`.
- Signature editing, redaction, or deletion after check-in. A re-sign is only possible while the
  reservation is still `CONFIRMED`.
- SMS/WhatsApp delivery of the signing link. The link is shown as a QR and copied manually by staff.
- Multi-guest signatures on one reservation, or a signature per accompanying guest.
- Per-date or seasonal rate calendars inside a Rate Plan. v1.10 applies one modifier to
  `room_types.base_rate`; day-level pricing still comes from `daily_ari`.
- Length-of-stay, occupancy, or closed-to-arrival restrictions on Rate Plans. v1.10 aligns pricing
  only; restrictions remain a channel-manager / ARI concern.
- Approval workflow or second approver for Rate Plan changes and rate overrides. v1.10 records the
  actor, reason, and old/new values in `reservation_change_logs`.
- Automatic rate push to channel managers or OTA rate parity enforcement.
- Room-type-specific meal plans or per-room-type breakfast pricing. Meal Plans stay property-wide.
