"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleSlash,
  Grid3x3,
  History,
  Layers,
  Plus,
  RefreshCw,
  Search,
  SprayCan,
  Timer,
  SlidersHorizontal,
  UserRound,
  Wrench,
} from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { RoomStatusBadge, roomStatusMeta } from "@/components/ui/badge";
import { EmptyState, Field } from "@/components/ui/primitives";
import { inputClass, primaryButton, secondaryButton } from "@/components/styles";
import { can } from "@/lib/permissions";
import { addDays, formatDate, formatDateTime, formatIDR, initials } from "@/lib/format";
import { buildForecastMatrix } from "@/lib/forecast";
import { ReservationModal } from "@/components/reservations/reservation-modal";
import type { DashboardData, Property, RoomStatus, RoomWithType, RoomsData } from "@/lib/types";
import {
  finishCleaning,
  reportOutOfOrder,
  resolveOutOfOrder,
  startCleaning,
} from "@/app/actions/housekeeping";

const STATUS_ORDER: RoomStatus[] = ["CLEAN", "OCCUPIED", "DIRTY", "CLEANING", "OUT_OF_ORDER"];

const BAR_TONE: Record<RoomStatus, string> = {
  CLEAN: "bg-tertiary",
  OCCUPIED: "bg-primary-container",
  DIRTY: "bg-error",
  CLEANING: "bg-secondary-container",
  OUT_OF_ORDER: "bg-outline",
};

const ACTIVE_CHIP: Record<RoomStatus, string> = {
  CLEAN: "bg-tertiary-fixed text-on-tertiary-fixed",
  OCCUPIED: "bg-primary-fixed text-on-primary-fixed",
  DIRTY: "bg-error-container text-on-error-container",
  CLEANING: "bg-secondary-fixed text-on-secondary-fixed-variant",
  OUT_OF_ORDER: "bg-surface-container-high text-on-surface",
};

export function RoomsClient({
  data,
  permissions,
  property,
  bookingData,
}: {
  data: RoomsData;
  permissions: string[];
  property: Property;
  bookingData: DashboardData;
}) {
  const [tab, setTab] = useState<"grid" | "forecast">("grid");
  const [forecastStart, setForecastStart] = useState(data.today);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [prefill, setPrefill] = useState<{
    checkIn?: string;
    checkOut?: string;
    roomTypeId?: string;
  } | null>(null);
  const canBook = can(permissions, "fo.actions");
  const forecast = useMemo(
    () => buildForecastMatrix(data.rooms, data.roomTypes, data.forecastBlocks, forecastStart),
    [data.rooms, data.roomTypes, data.forecastBlocks, forecastStart],
  );

  const openQuickBooking = (date: string, roomTypeId: string) => {
    if (!canBook) return;
    setPrefill({ checkIn: date, checkOut: addDays(date, 1), roomTypeId });
    setBookingOpen(true);
  };
  const [floor, setFloor] = useState<number | "all">("all");
  const [typeId, setTypeId] = useState<string>("all");
  const [status, setStatus] = useState<RoomStatus | "all">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [oooMode, setOOOMode] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");

  const needle = query.trim().toLowerCase();
  const rooms = data.rooms.filter(
    (room) =>
      (floor === "all" || room.floor === floor) &&
      (typeId === "all" || room.room_type_id === typeId) &&
      (status === "all" || room.status === status) &&
      (!needle ||
        [room.room_number, room.roomType.name, room.roomType.code, `lantai ${room.floor}`]
          .join(" ")
          .toLowerCase()
          .includes(needle)),
  );
  const selected = data.rooms.find((room) => room.id === selectedId) ?? null;

  const closeSheet = () => {
    setSelectedId(null);
    setOOOMode(false);
  };

  const floorGroups = data.floors
    .map((floorNumber) => ({
      floor: floorNumber,
      rooms: rooms.filter((room) => room.floor === floorNumber),
    }))
    .filter((group) => group.rooms.length > 0);
  const inspector = selected ?? rooms[0] ?? null;

  return (
    <div className="pb-space-md">
      <RoomTabs tab={tab} onChange={setTab} />

      {tab === "grid" ? (
        <>
      {/* ===================== DESKTOP (>= lg) ===================== */}
      <div className="hidden lg:flex lg:flex-col lg:gap-space-md">
        <div className="flex flex-wrap items-end justify-between gap-space-md pt-space-md">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-headline-lg tracking-tight text-on-surface">Rooms — Room Rack</h1>
              <span className="rounded-full bg-surface-container-high px-2.5 py-0.5 text-label-sm text-primary">
                {data.rooms.length} Unit
              </span>
            </div>
            <p className="mt-0.5 text-body-md text-on-surface-variant">
              <span className="font-semibold text-secondary">{data.counts.OCCUPIED} terisi</span> •{" "}
              <span className="font-semibold text-tertiary">{data.counts.CLEAN} siap</span> •{" "}
              <span className="font-semibold text-error">{data.counts.DIRTY} kotor</span> •{" "}
              <span className="font-semibold text-outline">{data.counts.OUT_OF_ORDER} OOO</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[240px]">
              <Search className="absolute left-2.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-outline" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari kamar, tipe, lantai…"
                className="h-10 w-full rounded-lg bg-surface-container-lowest pl-8 pr-3 text-body-sm text-on-surface shadow-sm outline-none placeholder:text-outline focus:ring-1 focus:ring-primary"
              />
            </div>
            <Link
              href="/dashboard?new=1"
              className="flex h-10 items-center gap-1.5 rounded-lg bg-primary-container px-3.5 text-label-md text-on-primary shadow-sm transition hover:bg-primary"
            >
              <Plus className="h-4 w-4" /> Booking
            </Link>
          </div>
        </div>

        {/* Metrics */}
        <div className="grid grid-cols-2 gap-space-md lg:grid-cols-5">
          {[
            { label: "Total Kamar", value: data.rooms.length, hint: "Semua unit", tone: "bg-surface-container-low text-on-surface", icon: BedDouble, iconTone: "text-primary" },
            { label: "Terisi", value: data.counts.OCCUPIED, hint: "In-house", tone: "bg-primary-fixed text-on-primary-fixed", icon: UserRound, iconTone: "text-primary" },
            { label: "Siap Pakai", value: data.counts.CLEAN, hint: "Clean & inspected", tone: "bg-tertiary-fixed text-on-tertiary-fixed", icon: CalendarClock, iconTone: "text-tertiary" },
            { label: "Kotor", value: data.counts.DIRTY, hint: "Housekeeping queue", tone: "bg-error-container text-on-error-container", icon: SprayCan, iconTone: "text-error" },
            { label: "Out of Order", value: data.counts.OUT_OF_ORDER, hint: "Maintenance", tone: "bg-surface-container-high text-on-surface", icon: Wrench, iconTone: "text-outline" },
          ].map((metric) => (
            <div key={metric.label} className="flex items-start justify-between rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
              <div>
                <span className="text-label-sm font-bold uppercase tracking-wider text-on-surface-variant">
                  {metric.label}
                </span>
                <p className="tnum mt-1 text-headline-lg text-on-surface">{metric.value}</p>
                <p className="text-label-sm text-on-surface-variant">{metric.hint}</p>
              </div>
              <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${metric.tone}`}>
                <metric.icon className={`h-5 w-5 ${metric.iconTone}`} strokeWidth={1.9} />
              </span>
            </div>
          ))}
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-space-sm rounded-xl bg-surface-container-lowest p-space-sm shadow-sm">
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 text-label-sm text-on-surface-variant">Lantai:</span>
            <button
              type="button"
              onClick={() => setFloor("all")}
              className={`rounded-lg px-space-md py-1.5 text-label-md transition ${
                floor === "all"
                  ? "bg-primary-container text-on-primary shadow-sm"
                  : "text-on-surface-variant hover:bg-surface-container"
              }`}
            >
              Semua
            </button>
            {data.floors.map((floorNumber) => (
              <button
                key={floorNumber}
                type="button"
                onClick={() => setFloor(floorNumber)}
                className={`rounded-lg px-space-md py-1.5 text-label-md transition ${
                  floor === floorNumber
                    ? "bg-primary-container text-on-primary shadow-sm"
                    : "text-on-surface-variant hover:bg-surface-container"
                }`}
              >
                Lantai {floorNumber}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-surface-container-low p-1">
              <span className="px-space-xs text-label-sm text-on-surface-variant">Tipe:</span>
              <button
                type="button"
                onClick={() => setTypeId("all")}
                className={`rounded px-space-sm py-1 text-label-sm transition ${
                  typeId === "all" ? "bg-surface-container-lowest text-on-surface shadow-sm" : "text-on-surface-variant"
                }`}
              >
                Semua
              </button>
              {data.roomTypes.map((type) => (
                <button
                  key={type.id}
                  type="button"
                  onClick={() => setTypeId(type.id)}
                  className={`rounded px-space-sm py-1 text-label-sm transition ${
                    typeId === type.id
                      ? "bg-surface-container-lowest text-on-surface shadow-sm"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {type.code}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setStatus("all")}
                className={`rounded-full px-2.5 py-1 text-label-sm transition ${
                  status === "all" ? "bg-surface-container-high text-on-surface" : "bg-surface-container-lowest text-on-surface-variant"
                }`}
              >
                Semua
              </button>
              {STATUS_ORDER.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setStatus(status === item ? "all" : item)}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-label-sm transition ${
                    status === item ? ACTIVE_CHIP[item] : "bg-surface-container-lowest text-on-surface-variant"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${roomStatusMeta[item].dot}`} />
                  {roomStatusMeta[item].label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Rack + inspector */}
        <div className="grid grid-cols-1 items-start gap-space-lg xl:grid-cols-12">
          <div className="flex flex-col gap-space-lg xl:col-span-8">
            {floorGroups.length === 0 ? (
              <EmptyState
                title="Tidak ada kamar"
                hint="Ubah filter lantai, tipe, atau status."
                icon={<BedDouble className="h-5 w-5" />}
              />
            ) : (
              floorGroups.map((group) => (
                <div key={group.floor} className="flex flex-col gap-space-sm">
                  <div className="flex items-center justify-between px-space-xs">
                    <div className="flex items-center gap-space-xs">
                      <span className="h-2.5 w-2.5 rounded-sm bg-primary" />
                      <h2 className="text-headline-md text-on-surface">Lantai {group.floor}</h2>
                      <span className="text-body-sm text-on-surface-variant">
                        • {group.rooms.length} Kamar
                      </span>
                    </div>
                    <span className="text-label-sm text-on-surface-variant">
                      {group.rooms.filter((room) => room.status === "CLEAN").length} siap
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-space-sm sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                    {group.rooms.map((room) => (
                      <DesktopRoomTile
                        key={room.id}
                        room={room}
                        active={inspector?.id === room.id}
                        onSelect={() => setSelectedId(room.id)}
                      />
                    ))}
                  </div>
                </div>
              ))
            )}

            <div className="flex flex-wrap items-center justify-between gap-space-sm rounded-xl bg-surface-container-low p-space-sm text-on-surface-variant">
              <div className="flex flex-wrap items-center gap-space-md">
                {STATUS_ORDER.map((item) => (
                  <span key={item} className="flex items-center gap-1.5 text-label-sm">
                    <span className={`h-3 w-3 rounded-full ${roomStatusMeta[item].dot}`} />
                    {roomStatusMeta[item].label}
                  </span>
                ))}
              </div>
              <span className="text-label-sm font-semibold text-secondary">
                Klik kartu kamar untuk inspeksi cepat →
              </span>
            </div>
          </div>

          <aside className="xl:col-span-4 xl:sticky xl:top-20">
            {inspector ? (
              <div className="flex flex-col gap-space-md rounded-2xl bg-surface-container-lowest p-space-md shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-headline-md text-on-surface">Kamar {inspector.room_number}</h2>
                      <RoomStatusBadge status={inspector.status} />
                    </div>
                    <p className="mt-0.5 truncate text-body-sm text-on-surface-variant">
                      {inspector.roomType.name} • {inspector.roomType.code} • Lantai {inspector.floor}
                    </p>
                  </div>
                  <span className="tnum flex-shrink-0 text-label-lg font-bold text-on-surface">
                    {formatIDR(inspector.roomType.base_rate)}
                    <span className="block text-right text-label-sm font-normal text-on-surface-variant">/malam</span>
                  </span>
                </div>

                <div className="rounded-xl bg-surface-container-low p-space-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-label-sm text-on-surface-variant">Status housekeeping</span>
                    <span className={`text-label-md font-semibold ${roomStatusMeta[inspector.status].text}`}>
                      {roomStatusMeta[inspector.status].label}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-label-sm text-on-surface-variant">Tamu aktif</span>
                    <span className="truncate text-label-md text-on-surface">
                      {inspector.activeReservation?.guestName ?? "—"}
                    </span>
                  </div>
                </div>

                <RoomDetail
                  room={inspector}
                  property={property}
                  permissions={permissions}
                  oooMode={oooMode}
                  setOOOMode={setOOOMode}
                  onDone={closeSheet}
                />
              </div>
            ) : (
              <EmptyState
                title="Pilih kamar"
                hint="Klik kartu kamar di rack untuk melihat detail dan aksi."
                icon={<BedDouble className="h-5 w-5" />}
              />
            )}
          </aside>
        </div>
      </div>

      {/* ===================== MOBILE (< lg) — unchanged ===================== */}
      <div className="space-y-3 lg:hidden">
      {/* Operational context strip */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center gap-2">
            <h2 className="text-headline-sm text-on-surface">Daftar Kamar</h2>
            <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-label-sm text-primary">
              {data.rooms.length} Unit
            </span>
          </div>
          <p className="truncate text-body-sm text-on-surface-variant">
            <span className="text-label-sm text-secondary">{data.counts.OCCUPIED}</span> Terisi •{" "}
            <span className="text-label-sm text-tertiary-container">{data.counts.CLEAN}</span> Siap •{" "}
            <span className="text-label-sm text-error">{data.counts.DIRTY}</span> Kotor •{" "}
            <span className="text-label-sm text-outline">{data.counts.OUT_OF_ORDER}</span> OOO
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1.5">
          <button
            type="button"
            aria-label="Cari kamar"
            onClick={() => setSearchOpen((value) => !value)}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-container-lowest text-on-surface-variant shadow-sm transition hover:text-primary active:scale-95"
          >
            <Search className="h-[19px] w-[19px]" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            aria-label="Filter kamar"
            onClick={() => setStatus(status === "all" ? "CLEAN" : "all")}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-container-lowest text-on-surface-variant shadow-sm transition hover:text-primary active:scale-95"
          >
            <SlidersHorizontal className="h-[19px] w-[19px]" strokeWidth={1.9} />
          </button>
        </div>
      </div>

      {searchOpen ? (
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari no. kamar atau tipe…"
            className="h-10 w-full rounded-xl bg-surface-container-lowest pl-10 pr-3 text-body-md shadow-sm outline-none placeholder:text-outline focus:ring-2 focus:ring-primary"
          />
        </div>
      ) : null}

      {/* Floor & type selectors */}
      <div className="flex items-center gap-2">
        <label className="relative flex items-center">
          <Layers className="pointer-events-none absolute left-2.5 h-4 w-4 text-secondary" />
          <select
            aria-label="Lantai"
            value={floor}
            onChange={(event) => setFloor(event.target.value === "all" ? "all" : Number(event.target.value))}
            className="h-8 appearance-none rounded-lg bg-surface-container-lowest pl-8 pr-7 text-label-md text-on-surface shadow-sm outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">Semua Lantai</option>
            {data.floors.map((item) => (
              <option key={item} value={item}>
                Lantai {item}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-on-surface-variant" />
        </label>

        <label className="relative flex items-center">
          <BedDouble className="pointer-events-none absolute left-2.5 h-4 w-4 text-secondary" />
          <select
            aria-label="Tipe kamar"
            value={typeId}
            onChange={(event) => setTypeId(event.target.value)}
            className="h-8 appearance-none rounded-lg bg-surface-container-lowest pl-8 pr-7 text-label-md text-on-surface shadow-sm outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">Semua Tipe</option>
            {data.roomTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-on-surface-variant" />
        </label>

        <span className="ml-auto text-label-sm text-on-surface-variant">
          {floor === "all" ? `Lantai ${data.floors[0]}–${data.floors[data.floors.length - 1]}` : `Lantai ${floor}`}
        </span>
      </div>

      {/* Status filter chips */}
      <div className="no-scrollbar -mx-margin-mobile flex items-center gap-1.5 overflow-x-auto px-margin-mobile py-0.5">
        <button
          type="button"
          onClick={() => setStatus("all")}
          className={`whitespace-nowrap rounded-full px-2.5 py-1 text-label-sm transition ${
            status === "all"
              ? "bg-surface-container-high text-on-surface"
              : "bg-surface-container-lowest text-on-surface-variant shadow-sm"
          }`}
        >
          Semua ({data.rooms.length})
        </button>
        {STATUS_ORDER.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setStatus(status === item ? "all" : item)}
            className={`flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-label-sm transition ${
              status === item
                ? ACTIVE_CHIP[item]
                : "bg-surface-container-lowest text-on-surface shadow-sm"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${roomStatusMeta[item].dot}`} />
            {roomStatusMeta[item].label} ({data.counts[item]})
          </button>
        ))}
      </div>

      {/* 4-column room matrix */}
      <div className="grid grid-cols-4 gap-2">
        {rooms.map((room) => (
          <RoomTile key={room.id} room={room} onSelect={() => setSelectedId(room.id)} />
        ))}
      </div>

      {rooms.length === 0 ? (
        <EmptyState
          title="Tidak ada kamar"
          hint="Ubah filter lantai, tipe, atau status."
          icon={<BedDouble className="h-5 w-5" />}
        />
      ) : null}

      <div className="flex flex-wrap gap-1.5 pt-1">
        {STATUS_ORDER.map((item) => (
          <span
            key={item}
            className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-lowest px-2.5 py-1 text-label-sm text-on-surface-variant shadow-sm"
          >
            <span className={`h-2 w-2 rounded-full ${roomStatusMeta[item].dot}`} />
            {roomStatusMeta[item].label}
          </span>
        ))}
      </div>

      <BottomSheet
        open={selected !== null}
        onClose={closeSheet}
        title={selected ? `Kamar ${selected.room_number} • ${selected.roomType.name}` : "Kamar"}
        subtitle={
          selected
            ? `${selected.roomType.code} • Lantai ${selected.floor} • ${formatIDR(selected.roomType.base_rate)}/malam`
            : undefined
        }
      >
        {selected ? (
          <RoomDetail
            room={selected}
            property={property}
            permissions={permissions}
            oooMode={oooMode}
            setOOOMode={setOOOMode}
            onDone={closeSheet}
          />
        ) : null}
      </BottomSheet>
      </div>
        </>
      ) : (
        <ForecastView
          forecast={forecast}
          businessDate={data.today}
          startDate={forecastStart}
          onStartChange={setForecastStart}
          canBook={canBook}
          onQuickBooking={openQuickBooking}
        />
      )}

      <ReservationModal
        data={bookingData}
        open={bookingOpen}
        onClose={() => setBookingOpen(false)}
        prefill={prefill}
      />
    </div>
  );
}

function RoomTabs({
  tab,
  onChange,
}: {
  tab: "grid" | "forecast";
  onChange: (tab: "grid" | "forecast") => void;
}) {
  const options = [
    { key: "grid" as const, label: "Denah Kamar", icon: Grid3x3 },
    { key: "forecast" as const, label: "Forecast (7 Hari)", icon: CalendarDays },
  ];
  return (
    <div className="flex items-center gap-1 rounded-xl bg-surface-container-lowest p-1.5 shadow-sm">
      {options.map((option) => {
        const active = option.key === tab;
        return (
          <button
            key={option.key}
            type="button"
            onClick={() => onChange(option.key)}
            aria-pressed={active}
            className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-label-md transition ${
              active
                ? "bg-primary-container text-on-primary shadow-sm"
                : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
            }`}
          >
            <option.icon className="h-4 w-4" strokeWidth={1.9} />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function availabilityTone(available: number): { text: string; bg: string } {
  if (available <= 0) return { text: "text-error", bg: "bg-error-container/50" };
  if (available <= 2) return { text: "text-[#b45309]", bg: "bg-[#fef3c7]" };
  return { text: "text-tertiary", bg: "bg-tertiary-fixed/50" };
}

function ForecastView({
  forecast,
  businessDate,
  startDate,
  onStartChange,
  canBook,
  onQuickBooking,
}: {
  forecast: ReturnType<typeof buildForecastMatrix>;
  businessDate: string;
  startDate: string;
  onStartChange: (date: string) => void;
  canBook: boolean;
  onQuickBooking: (date: string, roomTypeId: string) => void;
}) {
  const lastDate = forecast.days[forecast.days.length - 1]?.date ?? startDate;

  return (
    <div className="space-y-3 pt-space-md">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-headline-sm text-on-surface lg:text-headline-md">Forecast Ketersediaan 7 Hari</h2>
          <p className="text-body-sm text-on-surface-variant">
            {formatDate(startDate)} – {formatDate(lastDate)} • mulai dari business date{" "}
            {formatDate(businessDate)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const previous = addDays(startDate, -7);
              onStartChange(previous < businessDate ? businessDate : previous);
            }}
            className="flex h-9 items-center gap-1 rounded-lg bg-surface-container-lowest px-2.5 text-label-sm text-on-surface shadow-sm"
          >
            <ChevronLeft className="h-4 w-4" /> 7 Hari
          </button>
          <button
            type="button"
            onClick={() => onStartChange(businessDate)}
            className={`flex h-9 items-center gap-1 rounded-lg px-2.5 text-label-sm shadow-sm ${
              startDate === businessDate
                ? "bg-primary-container text-on-primary"
                : "bg-surface-container-lowest text-on-surface"
            }`}
          >
            Hari Ini
          </button>
          <button
            type="button"
            onClick={() => onStartChange(addDays(startDate, 7))}
            className="flex h-9 items-center gap-1 rounded-lg bg-surface-container-lowest px-2.5 text-label-sm text-on-surface shadow-sm"
          >
            7 Hari <ChevronRight className="h-4 w-4" />
          </button>
          <label className="flex h-9 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-2.5 text-label-sm text-on-surface shadow-sm">
            <CalendarDays className="h-4 w-4 text-primary" />
            <input
              type="date"
              value={startDate}
              min={businessDate}
              max={addDays(businessDate, 365)}
              onChange={(event) => {
                if (event.target.value) onStartChange(event.target.value);
              }}
              aria-label="Pilih tanggal mulai forecast"
              className="bg-transparent text-label-sm text-on-surface outline-none"
            />
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-label-sm text-on-surface-variant">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-tertiary-fixed" /> Tersedia ≥ 3
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-[#fef3c7]" /> Tersedia 1–2
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-error-container" /> Penuh (0)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-primary-fixed" /> Jumat &amp; Sabtu
        </span>
      </div>

      <section className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-sm">
        <div className="no-scrollbar overflow-x-auto">
          <table className="w-full min-w-[680px] table-fixed border-separate border-spacing-0 text-body-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-20 w-[112px] border-b border-surface-container bg-surface-container-low px-2 py-2 text-left text-label-sm uppercase tracking-wide text-on-surface-variant lg:w-[168px]">
                  Kategori
                </th>
                {forecast.days.map((day) => (
                  <th
                    key={day.date}
                    className={`border-b border-l border-surface-container px-1 py-1.5 text-center ${
                      day.isWeekend ? "bg-primary-soft/60" : "bg-surface-container-low"
                    }`}
                  >
                    <div className="flex flex-col items-center gap-0.5">
                      <span
                        className={`text-label-sm ${
                          day.isWeekend ? "text-primary" : "text-on-surface-variant"
                        }`}
                      >
                        {day.weekdayShort}
                      </span>
                      <span className="text-label-md font-bold text-on-surface">{day.dayOfMonth}</span>
                      {day.isWeekend ? (
                        <span className="rounded-full bg-primary-fixed px-1.5 text-[9px] font-bold uppercase text-on-primary-fixed">
                          Weekend
                        </span>
                      ) : (
                        <span className="h-[13px]" />
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {forecast.rows.map((row) => (
                <tr key={row.roomTypeId}>
                  <th className="sticky left-0 z-10 border-b border-surface-container bg-surface-container-lowest px-2 py-2 text-left">
                    <span className="block truncate text-label-md font-bold text-on-surface">{row.name}</span>
                    <span className="block truncate text-[10px] text-on-surface-variant">
                      {row.code} • {row.totalRooms} kamar
                    </span>
                  </th>
                  {row.cells.map((cell, index) => {
                    const day = forecast.days[index];
                    const tone = availabilityTone(cell.available);
                    const clickable = canBook && cell.available > 0;
                    return (
                      <td
                        key={cell.date}
                        className={`border-b border-l border-surface-container p-1 ${
                          day.isWeekend ? "bg-primary-soft/20" : ""
                        }`}
                      >
                        <button
                          type="button"
                          disabled={!clickable}
                          onClick={() => onQuickBooking(cell.date, row.roomTypeId)}
                          title={
                            clickable
                              ? `Booking cepat ${row.name} pada ${formatDate(cell.date)}`
                              : cell.available <= 0
                                ? `${row.name} penuh pada ${formatDate(cell.date)}`
                                : "Anda tidak memiliki izin booking"
                          }
                          className={`flex w-full flex-col items-center justify-center rounded-lg px-1 py-1.5 transition ${tone.bg} ${
                            clickable
                              ? "cursor-pointer hover:ring-2 hover:ring-primary active:scale-95"
                              : "cursor-default opacity-90"
                          }`}
                        >
                          <span className={`tnum text-headline-sm font-bold leading-none ${tone.text}`}>
                            {cell.available}
                          </span>
                          <span className="mt-0.5 text-[10px] font-semibold text-on-surface-variant">
                            {cell.booked}/{cell.sellable}
                          </span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th className="sticky left-0 z-10 bg-surface-container-low px-2 py-2 text-left">
                  <span className="block text-label-md font-bold text-on-surface">Total Hotel</span>
                  <span className="block text-[10px] text-on-surface-variant">
                    {forecast.rows.reduce((sum, row) => sum + row.sellable, 0)} kamar dijual
                  </span>
                </th>
                {forecast.totals.map((total, index) => {
                  const day = forecast.days[index];
                  const tone = availabilityTone(total.available);
                  return (
                    <td
                      key={total.date}
                      className={`border-l border-surface-container px-1 py-2 text-center ${
                        day.isWeekend ? "bg-primary-soft/30" : "bg-surface-container-low"
                      }`}
                    >
                      <span className={`tnum block text-label-lg font-bold ${tone.text}`}>
                        {total.available}
                      </span>
                      <span className="block text-[10px] font-semibold text-on-surface-variant">
                        {total.occupancy.toFixed(1)}%
                      </span>
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <p className="text-label-sm text-on-surface-variant">
        Rumus anti-overbooking: <strong>tersedia = kamar tipe − OOO − booking CONFIRMED/IN_HOUSE</strong>{" "}
        yang overlap pada tanggal tersebut, termasuk reservasi Unassigned (room_id kosong). Klik sel hijau
        atau amber untuk booking cepat.
      </p>
    </div>
  );
}

function DesktopRoomTile({
  room,
  active,
  onSelect,
}: {
  room: RoomWithType;
  active: boolean;
  onSelect: () => void;
}) {
  const meta = roomStatusMeta[room.status];
  const showGuest = room.status === "OCCUPIED" && Boolean(room.activeReservation?.guestName);
  const guest = showGuest ? room.activeReservation?.guestName : null;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative flex flex-col justify-between overflow-hidden rounded-xl p-space-sm text-left shadow-sm transition-all hover:shadow-md ${
        active ? "ring-2 ring-primary" : ""
      } ${
        room.status === "OUT_OF_ORDER"
          ? "bg-surface-container-low opacity-90"
          : room.status === "DIRTY"
            ? "bg-error-container/20"
            : "bg-surface-container-lowest"
      }`}
    >
      <div className={`absolute left-0 right-0 top-0 h-1 ${BAR_TONE[room.status]}`} />
      <div className="flex items-start justify-between gap-1">
        <div className="min-w-0">
          <span className="rounded bg-surface-container-low px-1.5 py-0.5 text-label-sm font-semibold text-on-surface-variant">
            {room.roomType.code}
          </span>
          <p className="mt-1 text-headline-sm text-on-surface">{room.room_number}</p>
        </div>
        <span className={`flex h-5 w-5 flex-shrink-0 items-center justify-center ${meta.text}`}>
          {room.status === "CLEAN" ? (
            <CheckIcon className="h-5 w-5" />
          ) : room.status === "OCCUPIED" ? (
            <UserRound className="h-4 w-4" strokeWidth={1.9} />
          ) : room.status === "DIRTY" ? (
            <SprayCan className="h-5 w-5" strokeWidth={1.9} />
          ) : room.status === "CLEANING" ? (
            <RefreshCw className="h-4 w-4 animate-spin" strokeWidth={1.9} />
          ) : (
            <Wrench className="h-4 w-4" strokeWidth={1.9} />
          )}
        </span>
      </div>
      <div className="mt-2 min-w-0">
        <p
          className={`truncate text-label-md ${
            room.status === "DIRTY" ? "font-bold text-error" : "text-on-surface"
          }`}
        >
          {guest ?? meta.label}
        </p>
        <p className="truncate text-label-sm text-on-surface-variant">
          {showGuest ? "In-house" : `Lantai ${room.floor}`}
        </p>
      </div>
      <div className="mt-2 flex items-center justify-between gap-1 border-t border-surface-container pt-1.5">
        <span className={`text-label-sm font-bold ${meta.text}`}>{meta.label}</span>
        <span className="tnum text-label-sm text-on-surface-variant">
          {formatIDR(room.roomType.base_rate)}
        </span>
      </div>
    </button>
  );
}

function RoomTile({ room, onSelect }: { room: RoomWithType; onSelect: () => void }) {
  const ooo = room.status === "OUT_OF_ORDER";
  const isDirty = room.status === "DIRTY";
  const active = room.activeReservation;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`relative flex h-20 flex-col justify-between rounded-xl p-2 text-left shadow-sm transition-transform active:scale-95 ${
        ooo ? "bg-surface-container-high/60" : "bg-surface-container-lowest"
      } ${isDirty ? "bg-gradient-to-b from-error-container/30 to-surface-container-lowest shadow-md" : ""}`}
    >
      <div className={`mb-1 h-1 w-full rounded-full ${BAR_TONE[room.status]}`} />
      <div className="flex w-full items-baseline justify-between">
        <span
          className={`text-headline-sm leading-none ${
            isDirty ? "text-error" : ooo ? "text-outline" : "text-on-surface"
          }`}
        >
          {room.room_number}
        </span>
        {isDirty ? <span className="h-2 w-2 animate-ping rounded-full bg-error" /> : null}
      </div>
      <div className="mt-auto flex w-full items-center justify-between">
        <span
          className={`text-label-sm ${
            isDirty ? "font-semibold text-error" : ooo ? "text-outline" : "text-on-surface-variant"
          }`}
        >
          {room.roomType.code}
        </span>
        {room.status === "CLEAN" ? (
          <CheckIcon className="h-3.5 w-3.5 text-tertiary" />
        ) : room.status === "OCCUPIED" && active ? (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-surface-container-high text-[9px] font-bold text-primary">
            {initials(active.guestName)}
          </span>
        ) : room.status === "OCCUPIED" ? (
          <UserRound className="h-3.5 w-3.5 text-secondary" strokeWidth={1.8} />
        ) : room.status === "DIRTY" ? (
          <SprayCan className="h-4 w-4 text-error" strokeWidth={1.9} />
        ) : room.status === "CLEANING" ? (
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-secondary" strokeWidth={1.9} />
        ) : (
          <Wrench className="h-3.5 w-3.5 text-outline" strokeWidth={1.9} />
        )}
      </div>
    </button>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2a10 10 0 100 20 10 10 0 000-20zm-1.2 14.2l-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4-7 7z" />
    </svg>
  );
}

function RoomDetail({
  room,
  property,
  permissions,
  oooMode,
  setOOOMode,
  onDone,
}: {
  room: RoomWithType;
  property: Property;
  permissions: string[];
  oooMode: boolean;
  setOOOMode: (value: boolean) => void;
  onDone: () => void;
}) {
  const isHk = can(permissions, "hk.actions") || can(permissions, "rooms");
  const isFo = can(permissions, "fo.actions");
  const active = room.activeReservation;

  return (
    <div className="space-y-3 pb-2">
      <div className="flex items-center justify-between gap-2">
        <RoomStatusBadge status={room.status} />
        <span className="truncate text-label-sm text-outline">{property.name}</span>
      </div>

      {/* Quick info strip */}
      <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-container-low p-2.5">
        <div className="flex min-w-0 items-center gap-1.5 text-on-surface">
          <History className="h-4 w-4 flex-shrink-0 text-error" strokeWidth={1.9} />
          <span className="truncate text-label-sm">
            {room.cleaningStartedAt
              ? `Mulai dibersihkan ${formatDateTime(room.cleaningStartedAt)}`
              : room.lastCleanedAt
                ? `Terakhir bersih ${formatDateTime(room.lastCleanedAt)}`
                : "Belum ada log housekeeping"}
          </span>
        </div>
        {active ? (
          <div className="ml-2 flex-shrink-0 truncate text-right text-label-sm text-on-surface-variant">
            Tamu: <span className="text-on-surface">{active.guestName}</span>
          </div>
        ) : (
          <span className="flex-shrink-0 text-label-sm text-on-surface-variant">
            {formatIDR(room.roomType.base_rate)}
          </span>
        )}
      </div>

      {room.ooo_reason ? (
        <p className="rounded-lg bg-surface-container p-2.5 text-body-sm text-on-surface-variant">
          <span className="font-semibold text-on-surface">Alasan OOO: </span>
          {room.ooo_reason}
        </p>
      ) : null}

      {room.notes ? (
        <p className="rounded-lg bg-surface-container-low p-2.5 text-body-sm text-on-surface-variant">
          <span className="font-semibold text-on-surface">Catatan: </span>
          {room.notes}
        </p>
      ) : null}

      {/* Primary action */}
      {isHk && room.status === "DIRTY" ? (
        <ActionForm
          action={startCleaning}
          submitLabel="Mulai Bersihkan (Start Timer)"
          submitIcon={<Timer className="h-5 w-5" />}
          pendingLabel="Memulai…"
          submitClassName={primaryButton}
        >
          <input type="hidden" name="roomId" value={room.id} />
        </ActionForm>
      ) : null}

      {isHk && room.status === "CLEANING" ? (
        <ActionForm
          action={finishCleaning}
          submitLabel="Selesaikan & Tandai Siap"
          submitIcon={<SprayCan className="h-5 w-5" />}
          pendingLabel="Menyelesaikan…"
          onSuccess={onDone}
          submitClassName={`${primaryButton} mb-2`}
        >
          <input type="hidden" name="roomId" value={room.id} />
          <Field label="Catatan pembersihan (opsional)">
            <input className={inputClass} name="notes" placeholder="Extra pillow, saluran air…" />
          </Field>
        </ActionForm>
      ) : null}

      {isHk && room.status === "OUT_OF_ORDER" ? (
        <ActionForm
          action={resolveOutOfOrder}
          submitLabel="Kembalikan ke Layanan"
          pendingLabel="Memperbarui…"
          submitClassName={primaryButton}
          onSuccess={onDone}
        >
          <input type="hidden" name="roomId" value={room.id} />
        </ActionForm>
      ) : null}

      {isFo && (room.status === "OCCUPIED" || active) ? (
        <Link href={`/reservations/${active?.id ?? ""}`} className={primaryButton}>
          Buka Folio <ArrowRight className="h-4 w-4" />
        </Link>
      ) : isFo && room.status === "CLEAN" ? (
        <Link href="/dashboard?new=1" className={primaryButton}>
          <Plus className="h-4 w-4" /> Booking Walk-in
        </Link>
      ) : null}

      {/* Secondary actions */}
      {isHk && room.status !== "OUT_OF_ORDER" ? (
        oooMode ? (
          <ActionForm
            action={reportOutOfOrder}
            submitLabel="Laporkan Out of Order"
            pendingLabel="Melaporkan…"
            submitClassName={`${secondaryButton} w-full`}
            onSuccess={() => {
              setOOOMode(false);
              onDone();
            }}
            className="space-y-2 rounded-xl bg-surface-container-low p-3"
          >
            <input type="hidden" name="roomId" value={room.id} />
            <Field label="Alasan kerusakan">
              <textarea
                className={inputClass}
                name="reason"
                rows={2}
                required
                placeholder="AC bocor, pipa, listrik…"
              />
            </Field>
            <button
              type="button"
              onClick={() => setOOOMode(false)}
              className="h-9 w-full rounded-lg bg-surface-container text-label-md text-on-surface"
            >
              Batal
            </button>
          </ActionForm>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setOOOMode(true)}
              className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-surface-container-low text-label-md text-error transition active:scale-95"
            >
              <Wrench className="h-[17px] w-[17px]" strokeWidth={1.9} /> Lapor Rusak (OOO)
            </button>
            {room.status === "CLEAN" ? (
              <span className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-surface-container-low text-label-md text-tertiary">
                <CalendarClock className="h-[17px] w-[17px]" strokeWidth={1.9} /> Siap Dijual
              </span>
            ) : room.status === "OCCUPIED" ? (
              <span className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-surface-container-low text-label-md text-secondary">
                <UserRound className="h-[17px] w-[17px]" strokeWidth={1.9} /> Kamar Terisi
              </span>
            ) : (
              <span className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-surface-container-low text-label-md text-on-surface-variant">
                <CircleSlash className="h-[17px] w-[17px]" strokeWidth={1.9} /> Belum Siap
              </span>
            )}
          </div>
        )
      ) : null}

      {!isHk && !isFo ? (
        <p className="rounded-lg bg-surface-container-low px-3 py-2 text-label-sm text-on-surface-variant">
          Role read-only — tidak ada aksi kamar.
        </p>
      ) : null}
    </div>
  );
}
