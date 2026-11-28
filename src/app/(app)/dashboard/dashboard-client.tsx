"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  ClipboardList,
  DoorOpen,
  Plus,
  Sparkles,
  SprayCan,
} from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Badge, RoomStatusBadge, SourceBadge } from "@/components/ui/badge";
import { EmptyState, Field } from "@/components/ui/primitives";
import { cardClass, inputClass, labelClass, primaryButton, secondaryButton } from "@/components/styles";
import { can } from "@/lib/permissions";
import { addDays, formatDateShort, formatIDR, initials, longToday, nightsBetween, shiftLabel } from "@/lib/format";
import { computeCharges } from "@/lib/charges";
import { checkIn, checkOut, createBooking } from "@/app/actions/bookings";
import type { DashboardData, ReservationCard } from "@/lib/types";

type Filter = "arrivals" | "inHouse" | "departures" | "dirty";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "arrivals", label: "Arrivals" },
  { key: "inHouse", label: "In-House" },
  { key: "departures", label: "Departures" },
  { key: "dirty", label: "Dirty" },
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
  const canBook = can(permissions, "fo.actions");

  const cards = data[filter === "dirty" ? "arrivals" : filter];

  return (
    <div className="space-y-4">
      <header>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {data.activeShift ? (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 ring-1 ring-inset ring-emerald-200">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                </span>
                Shift {shiftLabel(data.activeShift.opened_at, data.property.timezone)} · Active
              </span>
            ) : (
              <Badge tone="amber">No open shift</Badge>
            )}
            <span className="hidden sm:inline-flex">
              <Badge tone="indigo">{data.roleName}</Badge>
            </span>
          </div>

          <div className="flex flex-shrink-0 items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
              {initials(data.staffName)}
            </div>
            {canBook ? (
              <button
                type="button"
                onClick={() => setBookingOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-primary-dark"
              >
                <Plus className="h-4 w-4" /> Booking
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold tracking-tight text-ink">{data.property.name}</h1>
            <p className="truncate text-xs text-muted">
              {longToday(data.property.timezone)} · {data.staffName}
            </p>
          </div>
        </div>
      </header>

      <section className={`${cardClass} p-3`}>
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
            <Sparkles className="h-3.5 w-3.5 text-primary" /> Occupancy today
          </p>
          <p className="tnum text-xs font-bold text-primary">
            {data.occupancy.rate}%{" "}
            <span className="font-medium text-muted">
              ({data.occupancy.occupied}/{data.occupancy.total})
            </span>
          </p>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${data.occupancy.rate}%` }} />
        </div>
        <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
          {FILTERS.map((item) => (
            <div key={item.key} className="rounded-lg bg-canvas px-1 py-1.5">
              <p className="tnum text-sm font-bold text-ink">{data.counts[item.key]}</p>
              <p className="text-[10px] font-medium text-muted">{item.label}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {FILTERS.map((item) => {
          const active = filter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              aria-pressed={active}
              className={`inline-flex h-9 flex-shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition ${
                active
                  ? "bg-primary text-white shadow-sm"
                  : "bg-surface text-slate-500 ring-1 ring-inset ring-line hover:text-ink"
              }`}
            >
              {item.label}
              <span
                className={`tnum rounded-full px-1.5 text-[10px] ${
                  active ? "bg-white/20" : "bg-slate-100 text-slate-500"
                }`}
              >
                {data.counts[item.key]}
              </span>
            </button>
          );
        })}
      </div>

      {filter === "dirty" ? (
        data.dirtyRooms.length === 0 ? (
          <EmptyState title="No dirty rooms" hint="Housekeeping is on top of the board." icon={<SprayCan className="h-5 w-5" />} />
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {data.dirtyRooms.map((room) => (
              <Link
                key={room.id}
                href="/rooms"
                className={`${cardClass} flex items-center justify-between p-3 transition hover:border-primary/40`}
              >
                <div>
                  <p className="text-sm font-bold text-ink">Room {room.roomNumber}</p>
                  <p className="text-[11px] text-muted">
                    Floor {room.floor} · {room.roomTypeName}
                  </p>
                </div>
                <RoomStatusBadge status="DIRTY" />
              </Link>
            ))}
          </div>
        )
      ) : cards.length === 0 ? (
        <EmptyState
          title={`Nothing in ${FILTERS.find((item) => item.key === filter)?.label}`}
          hint="New bookings will appear here automatically."
          icon={<ClipboardList className="h-5 w-5" />}
        />
      ) : (
        <div className="space-y-3">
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

  return (
    <article className={`${cardClass} p-3.5`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-bold text-ink">{card.guestName}</h2>
          <p className="mt-0.5 text-[11px] text-muted">
            {card.code} · {card.guests} guest{card.guests > 1 ? "s" : ""}
          </p>
        </div>
        <SourceBadge source={card.source} otaName={card.otaName} />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-lg bg-canvas px-2 py-1 text-[11px] font-semibold text-ink">
          <DoorOpen className="h-3.5 w-3.5 text-primary" />
          {card.roomNumber} · {card.roomTypeName}
        </span>
        <span className="inline-flex items-center gap-1 rounded-lg bg-canvas px-2 py-1 text-[11px] text-muted">
          <CalendarDays className="h-3.5 w-3.5" />
          {card.nights} night{card.nights > 1 ? "s" : ""} ({formatDateShort(card.checkIn)}–{formatDateShort(card.checkOut)})
        </span>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Total tagihan</p>
          <p className="tnum text-sm font-bold text-ink">{formatIDR(card.totalAmount)}</p>
        </div>
        {settled ? (
          <Badge tone="emerald">{card.hasOtaCollect ? "OTA collect" : "Settled"}</Badge>
        ) : (
          <div className="text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Balance due</p>
            <p className="tnum text-sm font-bold text-rose-600">{formatIDR(card.balanceDue)}</p>
          </div>
        )}
      </div>

      {card.notes ? <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">{card.notes}</p> : null}

      <div className="mt-3 flex items-center gap-2">
        {tab === "arrivals" && canOperate ? (
          <ActionForm
            action={checkIn}
            className="flex-1"
            submitLabel="Check-in"
            pendingLabel="Checking in…"
            submitClassName={`${primaryButton} h-10 flex-1 text-xs`}
          >
            <input type="hidden" name="reservationId" value={card.id} />
          </ActionForm>
        ) : null}

        {tab === "departures" && canOperate ? (
          <ActionForm
            action={checkOut}
            className="flex-1"
            submitLabel={settled ? "Check-out" : "Settle & check-out"}
            pendingLabel="Checking out…"
            submitClassName={`${settled ? primaryButton : secondaryButton} h-10 flex-1 text-xs`}
          >
            <input type="hidden" name="reservationId" value={card.id} />
          </ActionForm>
        ) : null}

        <Link
          href={`/reservations/${card.id}`}
          className={`inline-flex h-10 items-center justify-center gap-1 rounded-xl px-3 text-xs font-semibold transition ${
            tab === "inHouse" || !canOperate
              ? "bg-primary text-white hover:bg-primary-dark"
              : "border border-line bg-surface text-ink hover:bg-slate-50"
          } ${tab === "inHouse" ? "flex-1" : ""}`}
        >
          Open folio <ArrowRight className="h-3.5 w-3.5" />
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
  const [checkIn, setCheckIn] = useState(data.today);
  const [checkOut, setCheckOut] = useState(addDays(data.today, 1));
  const selectedRoom = cleanRooms.find((room) => room.id === roomId) ?? cleanRooms[0];
  const [rate, setRate] = useState(String(selectedRoom?.roomType.base_rate ?? 0));

  const nights = nightsBetween(checkIn || data.today, checkOut || addDays(data.today, 1));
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
      title="Quick booking"
      subtitle={`${data.property.name} · ${data.today}`}
    >
      <ActionForm
        action={createBooking}
        submitLabel="Create reservation"
        pendingLabel="Creating…"
        className="space-y-3.5"
      >
        <div>
          <span className={labelClass}>Source</span>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1">
            {[
              { key: "WALK_IN", label: "Walk-in" },
              { key: "DIRECT_WA", label: "Direct WA" },
              { key: "OTA", label: "OTA" },
            ].map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setSource(option.key as typeof source)}
                className={`h-8 rounded-lg text-xs font-semibold transition ${
                  source === option.key ? "bg-surface text-primary shadow-sm" : "text-muted"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <input type="hidden" name="source" value={source} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Guest name">
            <input className={inputClass} name="guestName" placeholder="Budi Santoso" required />
          </Field>
          <Field label="Phone / WA">
            <input className={inputClass} name="phone" inputMode="tel" placeholder="0812…" />
          </Field>
        </div>

        {source === "OTA" ? (
          <Field label="OTA name">
            <input className={inputClass} name="otaName" placeholder="Traveloka / Booking.com" required />
          </Field>
        ) : null}

        <Field label="Room">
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
              value={checkIn}
              onChange={(event) => setCheckIn(event.target.value)}
              required
            />
          </Field>
          <Field label="Check-out">
            <input
              className={inputClass}
              type="date"
              name="checkOut"
              value={checkOut}
              onChange={(event) => setCheckOut(event.target.value)}
              required
            />
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Rate / night">
            <input
              className={inputClass}
              name="roomRate"
              inputMode="numeric"
              value={rate}
              onChange={(event) => setRate(event.target.value.replace(/[^\d]/g, ""))}
              required
            />
          </Field>
          <Field label="Adults">
            <input className={inputClass} type="number" name="adults" min={1} defaultValue={2} />
          </Field>
          <Field label="Deposit">
            <input className={inputClass} name="deposit" inputMode="numeric" placeholder="0" />
          </Field>
        </div>

        <div className="rounded-xl bg-canvas p-3">
          <div className="flex items-center justify-between text-[11px] text-muted">
            <span>
              {nights} night{nights > 1 ? "s" : ""} · {data.property.tax_mode.toLowerCase()} tax
            </span>
            <span>
              PB1 {data.property.pb1_rate}% · SC {data.property.service_charge_enabled ? `${data.property.service_charge_rate}%` : "off"}
            </span>
          </div>
          <dl className="mt-2 space-y-1 text-xs">
            <div className="flex justify-between text-muted">
              <dt>Room total</dt>
              <dd className="tnum">{formatIDR(preview.roomTotal)}</dd>
            </div>
            <div className="flex justify-between text-muted">
              <dt>Service charge</dt>
              <dd className="tnum">{formatIDR(preview.serviceCharge)}</dd>
            </div>
            <div className="flex justify-between text-muted">
              <dt>PB1</dt>
              <dd className="tnum">{formatIDR(preview.pb1)}</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-1 text-sm font-bold text-ink">
              <dt>Total</dt>
              <dd className="tnum">{formatIDR(preview.total)}</dd>
            </div>
          </dl>
        </div>

        <Field label="Notes">
          <textarea className={inputClass} name="notes" rows={2} placeholder="Late check-out, extra bed…" />
        </Field>
      </ActionForm>
    </BottomSheet>
  );
}
