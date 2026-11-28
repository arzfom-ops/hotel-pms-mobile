"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  Bell,
  CalendarRange,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  DoorOpen,
  Hotel,
  KeyRound,
  LogOut,
  Luggage,
  MoreVertical,
  Phone,
  PlaneTakeoff,
  Plus,
  QrCode,
  ReceiptText,
  Search,
  Sparkles,
  SprayCan,
  Wallet,
} from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Badge, SourceBadge } from "@/components/ui/badge";
import { Chip, EmptyState, Field, ProgressBar } from "@/components/ui/primitives";
import {
  iconButtonClass,
  inputClass,
  labelClass,
  primaryButton,
  secondaryButton,
} from "@/components/styles";
import { can } from "@/lib/permissions";
import {
  addDays,
  formatDateShort,
  formatIDR,
  longToday,
  nightsBetween,
  shiftLabel,
} from "@/lib/format";
import { computeCharges } from "@/lib/charges";
import { checkIn, checkOut, createBooking } from "@/app/actions/bookings";
import type { DashboardData, ReservationCard } from "@/lib/types";

type Filter = "arrivals" | "inHouse" | "departures" | "dirty";

const FILTERS: { key: Filter; label: string; icon: typeof Luggage | null }[] = [
  { key: "arrivals", label: "Arrivals", icon: Luggage },
  { key: "inHouse", label: "In-House", icon: Hotel },
  { key: "departures", label: "Departures", icon: PlaneTakeoff },
  { key: "dirty", label: "Dirty", icon: null },
];

export function DashboardClient({
  data,
  permissions,
  initialBookingOpen = false,
}: {
  data: DashboardData;
  permissions: string[];
  initialBookingOpen?: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("arrivals");
  const [bookingOpen, setBookingOpen] = useState(initialBookingOpen);
  const [query, setQuery] = useState("");
  const canBook = can(permissions, "fo.actions");

  const needle = query.trim().toLowerCase();
  const filterCards = (cards: ReservationCard[]) =>
    needle
      ? cards.filter((card) =>
          [card.guestName, card.code, card.roomNumber, card.roomTypeName]
            .join(" ")
            .toLowerCase()
            .includes(needle),
        )
      : cards;

  const cards = filterCards(data[filter === "dirty" ? "arrivals" : filter]);
  const dirtyRooms = needle
    ? data.dirtyRooms.filter((room) =>
        [room.roomNumber, room.roomTypeName, `lantai ${room.floor}`]
          .join(" ")
          .toLowerCase()
          .includes(needle),
      )
    : data.dirtyRooms;

  return (
    <div className="space-y-4 pb-space-md">
      {/* Operational status & fast action bar */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex min-w-0 flex-col gap-1">
          {data.activeShift ? (
            <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-tertiary-fixed px-2 py-0.5 text-label-sm uppercase tracking-wide text-tertiary shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-tertiary opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-tertiary" />
              </span>
              Shift: {shiftLabel(data.activeShift.opened_at, data.property.timezone)} (Aktif)
            </span>
          ) : (
            <Badge tone="amber">Belum ada shift</Badge>
          )}
          <p className="truncate text-body-sm text-on-surface-variant">
            {longToday(data.property.timezone)} • {data.staffName}
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          <button
            type="button"
            aria-label="Notifikasi front desk"
            className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-surface-container-lowest text-on-surface shadow-sm transition active:scale-95"
          >
            <Bell className="h-5 w-5" strokeWidth={1.8} />
            {data.counts.departures > 0 ? (
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-error ring-2 ring-surface-container-lowest" />
            ) : null}
          </button>
          {canBook ? (
            <button
              type="button"
              onClick={() => setBookingOpen(true)}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-primary-container px-3.5 text-label-md text-on-primary shadow-sm transition hover:bg-primary active:scale-[0.98]"
            >
              <Plus className="h-[18px] w-[18px]" /> Booking
            </button>
          ) : null}
        </div>
      </div>

      {/* Search & physical key scanner */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-on-surface-variant" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari tamu, no. kamar, atau ID..."
            className="h-11 w-full rounded-xl bg-surface-container-lowest pl-10 pr-4 text-body-md text-on-surface shadow-sm outline-none transition placeholder:text-outline focus:ring-2 focus:ring-primary"
          />
        </div>
        <button
          type="button"
          aria-label="Scan KTP atau kunci kamar"
          onClick={() => setQuery("")}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-surface-container-lowest text-primary shadow-sm transition active:scale-95"
        >
          <QrCode className="h-[22px] w-[22px]" strokeWidth={1.8} />
        </button>
      </div>

      {/* Filter chips */}
      <div className="no-scrollbar -mx-margin-mobile flex items-center gap-2 overflow-x-auto px-margin-mobile py-0.5">
        {FILTERS.map((item) => {
          const Icon = item.icon;
          return (
            <Chip key={item.key} active={filter === item.key} onClick={() => setFilter(item.key)}>
              {Icon ? (
                <Icon
                  className={`h-4 w-4 ${filter === item.key ? "text-on-primary" : "text-outline"}`}
                  strokeWidth={1.9}
                />
              ) : (
                <span
                  className={`h-2 w-2 rounded-full ${
                    filter === item.key ? "bg-on-primary" : "bg-secondary-container"
                  }`}
                />
              )}
              {item.label} ({data.counts[item.key]})
            </Chip>
          );
        })}
      </div>

      {/* Occupancy glance */}
      <div className="flex w-full flex-col gap-2 rounded-xl bg-surface-container-lowest p-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Sparkles className="h-[18px] w-[18px] flex-shrink-0 text-primary-container" />
            <span className="truncate text-label-sm uppercase tracking-wide text-on-surface">
              Occupancy Hari Ini
            </span>
          </div>
          <span className="tnum flex-shrink-0 text-label-md text-primary-container">
            {data.occupancy.rate}%{" "}
            <span className="text-body-sm font-normal text-on-surface-variant">
              ({data.occupancy.occupied}/{data.occupancy.total} Kamar)
            </span>
          </span>
        </div>
        <ProgressBar value={data.occupancy.rate} />
      </div>

      {/* Stream */}
      {filter === "dirty" ? (
        dirtyRooms.length === 0 ? (
          <EmptyState
            title="Tidak ada kamar kotor"
            hint="Housekeeping sudah menyelesaikan semua kamar."
            icon={<SprayCan className="h-5 w-5" />}
          />
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {dirtyRooms.map((room) => (
              <Link
                key={room.id}
                href="/rooms"
                className="flex items-center justify-between rounded-xl bg-surface-container-lowest p-3 shadow-sm active:scale-[0.98]"
              >
                <div className="min-w-0">
                  <p className="text-headline-sm leading-none text-on-surface">{room.roomNumber}</p>
                  <p className="mt-1 truncate text-label-sm text-on-surface-variant">
                    Lt {room.floor} • {room.roomTypeName}
                  </p>
                </div>
                <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-error-container text-error">
                  <SprayCan className="h-4 w-4" />
                </span>
              </Link>
            ))}
          </div>
        )
      ) : cards.length === 0 ? (
        <EmptyState
          title={query ? "Tidak ada hasil" : `Belum ada ${FILTERS.find((item) => item.key === filter)?.label}`}
          hint="Booking baru akan muncul di sini secara otomatis."
          icon={<ClipboardList className="h-5 w-5" />}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {cards.map((card) => (
            <StayCard key={card.id} card={card} tab={filter} permissions={permissions} />
          ))}
        </div>
      )}

      <QuickBookingSheet data={data} open={bookingOpen} onClose={() => setBookingOpen(false)} />
    </div>
  );
}

function StayCard({
  card,
  tab,
  permissions,
}: {
  card: ReservationCard;
  tab: Filter;
  permissions: string[];
}) {
  const canOperate = can(permissions, "fo.actions");
  const settled = card.balanceDue <= 0 || card.hasOtaCollect;
  const deposit = Math.max(0, Math.round(card.totalCredits - card.paidAmount));
  const showDeposit = deposit > 0 && !settled && !card.hasOtaCollect;

  return (
    <article className="flex flex-col gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm transition-transform active:scale-[0.995]">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center gap-1.5">
            <h2 className="truncate text-headline-sm text-on-surface">{card.guestName}</h2>
            {card.source === "OTA" ? (
              <BadgeCheck
                className="h-4 w-4 flex-shrink-0 text-secondary"
                aria-label="Data tamu terverifikasi OTA"
              />
            ) : null}
            {card.source === "WALK_IN" ? (
              <span className="rounded bg-surface-container px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-on-secondary-fixed-variant">
                Walk-in
              </span>
            ) : null}
          </div>
          <span className="truncate text-body-sm text-on-surface-variant">ID: {card.code}</span>
        </div>
        <SourceBadge source={card.source} otaName={card.otaName} />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-on-surface">
        <div className="inline-flex items-center gap-1.5 rounded-lg bg-surface-container-low px-2.5 py-1">
          <DoorOpen className="h-4 w-4 text-primary" strokeWidth={1.9} />
          <span className="text-label-md">
            {card.roomNumber} • {card.roomTypeName}
          </span>
        </div>
        <div className="inline-flex items-center gap-1 rounded-lg bg-surface-container-low px-2 py-1 text-on-surface-variant">
          <CalendarRange className="h-4 w-4" strokeWidth={1.9} />
          <span className="text-body-sm">
            {card.nights} Malam ({formatDateShort(card.checkIn)}–{formatDateShort(card.checkOut)})
          </span>
        </div>
      </div>

      {settled ? (
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-md bg-tertiary-fixed px-2.5 py-1 text-tertiary">
            <CheckCircle2 className="h-4 w-4" strokeWidth={2} />
            <span className="text-label-sm">{card.hasOtaCollect ? "Lunas via OTA" : "Lunas"}</span>
          </div>
          <span className="truncate text-label-sm text-outline">
            {card.hasOtaCollect ? "Settlement ke OTA" : "Terverifikasi"}
          </span>
        </div>
      ) : showDeposit ? (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-surface-container-high p-2">
          <div className="flex min-w-0 items-center gap-1.5 text-on-surface">
            <Wallet className="h-4 w-4 flex-shrink-0 text-secondary" strokeWidth={1.9} />
            <span className="truncate text-label-sm">
              Dep: {formatIDR(deposit)}{" "}
              <span className="text-on-surface-variant">(Sisa {formatIDR(card.balanceDue)})</span>
            </span>
          </div>
          <span className="flex-shrink-0 pl-2 text-label-sm text-secondary">Pelunasan</span>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-error-container p-2 text-on-error-container">
          <div className="flex min-w-0 items-center gap-1.5">
            <ReceiptText className="h-4 w-4 flex-shrink-0" strokeWidth={1.9} />
            <span className="truncate text-label-sm">
              Tagihan: {formatIDR(card.totalAmount)} <span className="opacity-80">(incl. PB1)</span>
            </span>
          </div>
          <span className="flex-shrink-0 rounded bg-surface-container-lowest px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-error">
            Belum Bayar
          </span>
        </div>
      )}

      {card.notes ? (
        <p className="rounded-lg bg-surface-container-low px-2.5 py-1.5 text-body-sm text-on-surface-variant">
          {card.notes}
        </p>
      ) : null}

      <div className="flex items-center gap-2 pt-1">
        {tab === "arrivals" && canOperate ? (
          <ActionForm
            action={checkIn}
            className="flex-1"
            submitLabel={settled ? "Check-in & Beri Kunci" : "Check-in & Bayar"}
            submitIcon={
              settled ? <KeyRound className="h-[18px] w-[18px]" /> : <Wallet className="h-[18px] w-[18px]" />
            }
            pendingLabel="Check-in…"
            submitClassName={`${primaryButton} flex-1`}
          >
            <input type="hidden" name="reservationId" value={card.id} />
          </ActionForm>
        ) : null}

        {tab === "departures" && canOperate ? (
          <ActionForm
            action={checkOut}
            className="flex-1"
            submitLabel={settled ? "Check-out" : "Settle & Check-out"}
            submitIcon={<LogOut className="h-[18px] w-[18px]" />}
            pendingLabel="Check-out…"
            submitClassName={`${settled ? primaryButton : secondaryButton} flex-1`}
          >
            <input type="hidden" name="reservationId" value={card.id} />
          </ActionForm>
        ) : null}

        {tab === "inHouse" || !canOperate ? (
          <Link href={`/reservations/${card.id}`} className={`${primaryButton} flex-1`}>
            Buka Folio <ChevronRight className="h-4 w-4" />
          </Link>
        ) : null}

        {card.guestPhone ? (
          <a
            href={`tel:${card.guestPhone.replace(/[^\d+]/g, "")}`}
            aria-label={`Hubungi ${card.guestName}`}
            className={iconButtonClass}
          >
            <Phone className="h-5 w-5 text-secondary" strokeWidth={1.9} />
          </a>
        ) : (
          <span className={`${iconButtonClass} opacity-40`} aria-hidden="true">
            <Phone className="h-5 w-5" />
          </span>
        )}
        <Link href={`/reservations/${card.id}`} aria-label="Opsi lain" className={iconButtonClass}>
          <MoreVertical className="h-5 w-5" strokeWidth={1.9} />
        </Link>
      </div>
    </article>
  );
}

function QuickBookingSheet({ data, open, onClose }: { data: DashboardData; open: boolean; onClose: () => void }) {
  const cleanRooms = useMemo(
    () => data.rooms.filter((room) => room.status === "CLEAN" || room.status === "DIRTY"),
    [data.rooms],
  );
  const [source, setSource] = useState<"WALK_IN" | "DIRECT_WA" | "OTA">("WALK_IN");
  const [roomId, setRoomId] = useState(cleanRooms[0]?.id ?? "");
  const [checkInDate, setCheckInDate] = useState(data.today);
  const [checkOutDate, setCheckOutDate] = useState(addDays(data.today, 1));
  const selectedRoom = cleanRooms.find((room) => room.id === roomId) ?? cleanRooms[0];
  const [rate, setRate] = useState(String(selectedRoom?.roomType.base_rate ?? 0));

  const nights = nightsBetween(checkInDate || data.today, checkOutDate || addDays(data.today, 1));
  const preview = computeCharges(Number(rate) || 0, nights, {
    pb1Rate: data.property.pb1_rate,
    serviceChargeEnabled: data.property.service_charge_enabled,
    serviceChargeRate: data.property.service_charge_rate,
    taxMode: data.property.tax_mode,
  });

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Booking Baru"
      subtitle={`${data.property.name} • ${data.today}`}
    >
      <ActionForm
        action={createBooking}
        submitLabel="Simpan Reservasi"
        pendingLabel="Menyimpan…"
        className="space-y-3.5"
      >
        <div>
          <span className={labelClass}>Sumber</span>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-container-low p-1">
            {[
              { key: "WALK_IN", label: "Walk-in" },
              { key: "DIRECT_WA", label: "Direct WA" },
              { key: "OTA", label: "OTA" },
            ].map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setSource(option.key as typeof source)}
                className={`h-9 rounded-lg text-label-md transition ${
                  source === option.key
                    ? "bg-surface-container-lowest text-primary shadow-sm"
                    : "text-on-surface-variant"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <input type="hidden" name="source" value={source} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Nama tamu">
            <input className={inputClass} name="guestName" placeholder="Budi Santoso" required />
          </Field>
          <Field label="Telepon / WA">
            <input className={inputClass} name="phone" inputMode="tel" placeholder="0812…" />
          </Field>
        </div>

        {source === "OTA" ? (
          <Field label="Nama OTA">
            <input className={inputClass} name="otaName" placeholder="Traveloka / Booking.com" required />
          </Field>
        ) : null}

        <Field label="Kamar">
          <select
            className={inputClass}
            name="roomId"
            value={roomId}
            onChange={(event) => {
              setRoomId(event.target.value);
              const room = cleanRooms.find((item) => item.id === event.target.value);
              if (room) setRate(String(room.roomType.base_rate));
            }}
            required
          >
            {cleanRooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.room_number} · {room.roomType.name} ({formatIDR(room.roomType.base_rate)})
              </option>
            ))}
          </select>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Check-in">
            <input
              className={inputClass}
              type="date"
              name="checkIn"
              value={checkInDate}
              onChange={(event) => setCheckInDate(event.target.value)}
              required
            />
          </Field>
          <Field label="Check-out">
            <input
              className={inputClass}
              type="date"
              name="checkOut"
              value={checkOutDate}
              onChange={(event) => setCheckOutDate(event.target.value)}
              required
            />
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Tarif / malam">
            <input
              className={inputClass}
              name="roomRate"
              inputMode="numeric"
              value={rate}
              onChange={(event) => setRate(event.target.value.replace(/[^\d]/g, ""))}
              required
            />
          </Field>
          <Field label="Dewasa">
            <input className={inputClass} type="number" name="adults" min={1} defaultValue={2} />
          </Field>
          <Field label="Deposit">
            <input className={inputClass} name="deposit" inputMode="numeric" placeholder="0" />
          </Field>
        </div>

        <div className="rounded-xl bg-surface-container-low p-3">
          <div className="flex items-center justify-between gap-2 text-label-sm text-on-surface-variant">
            <span>
              {nights} malam • {data.property.tax_mode.toLowerCase()}
            </span>
            <span>
              PB1 {data.property.pb1_rate}% • SC{" "}
              {data.property.service_charge_enabled ? `${data.property.service_charge_rate}%` : "off"}
            </span>
          </div>
          <dl className="mt-2 space-y-1 text-body-sm">
            <div className="flex justify-between text-on-surface-variant">
              <dt>Total kamar</dt>
              <dd className="tnum">{formatIDR(preview.roomTotal)}</dd>
            </div>
            <div className="flex justify-between text-on-surface-variant">
              <dt>Service charge</dt>
              <dd className="tnum">{formatIDR(preview.serviceCharge)}</dd>
            </div>
            <div className="flex justify-between text-on-surface-variant">
              <dt>PB1</dt>
              <dd className="tnum">{formatIDR(preview.pb1)}</dd>
            </div>
            <div className="flex justify-between border-t border-surface-container pt-1 text-label-lg text-on-surface">
              <dt>Total tagihan</dt>
              <dd className="tnum">{formatIDR(preview.total)}</dd>
            </div>
          </dl>
        </div>

        <Field label="Catatan">
          <textarea className={inputClass} name="notes" rows={2} placeholder="Late check-out, extra bed…" />
        </Field>
      </ActionForm>
    </BottomSheet>
  );
}
