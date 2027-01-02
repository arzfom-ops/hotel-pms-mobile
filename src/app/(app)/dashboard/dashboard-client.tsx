"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlarmClock,
  ArrowRight,
  BadgeCheck,
  BedDouble,
  Bell,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Coffee,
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
  ShieldAlert,
  Sparkles,
  UserCheck,
  SprayCan,
  Wallet,
} from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Badge, SourceBadge, roomStatusMeta } from "@/components/ui/badge";
import { Chip, EmptyState, ProgressBar } from "@/components/ui/primitives";
import { Toast } from "@/components/ui/toast";
import { iconButtonClass, primaryButton, secondaryButton } from "@/components/styles";
import { formatBookingSource } from "@/lib/booking-sources";
import { can } from "@/lib/permissions";
import { segmentLabel } from "@/lib/segments";
import { addDays, formatDate, formatDateShort, formatIDR, longToday, minutesInTz, shiftLabel } from "@/lib/format";
import { checkIn, checkOut, releaseSixPmRoom } from "@/app/actions/bookings";
import { resolveHouseRules } from "@/lib/house-rules";
import type { BreakfastStatus, DashboardData, ReservationCard, SignatureSummary } from "@/lib/types";
import { isOtaReservation } from "@/lib/ota";
import { ReservationModal } from "@/components/reservations/reservation-modal";
import { CheckInSignatureModal } from "@/components/reservations/checkin-signature-modal";

type Filter = "arrivals" | "inHouse" | "departures" | "dirty";
export type DashboardTabKey = Filter;

const DATE_TABS: { key: "arrivals" | "inHouse" | "departures"; label: string }[] = [
  { key: "arrivals", label: "Kedatangan" },
  { key: "inHouse", label: "In-House" },
  { key: "departures", label: "Keberangkatan" },
];

const FILTERS: { key: Filter; label: string; icon: typeof Luggage | null }[] = [
  { key: "arrivals", label: "Arrivals", icon: Luggage },
  { key: "inHouse", label: "In-House", icon: Hotel },
  { key: "departures", label: "Departures", icon: PlaneTakeoff },
  { key: "dirty", label: "Dirty", icon: null },
];

type CheckoutToast = {
  key: string;
  reservationId: string;
  roomNumber: string | null;
  guestName: string | null;
};

export function DashboardClient({
  data,
  permissions,
  initialBookingOpen = false,
  initialTab = "arrivals",
}: {
  data: DashboardData;
  permissions: string[];
  initialBookingOpen?: boolean;
  initialTab?: Filter;
}) {
  const [filter, setFilter] = useState<Filter>(initialTab);
  const [bookingOpen, setBookingOpen] = useState(initialBookingOpen);
  const [signatureTarget, setSignatureTarget] = useState<ReservationCard | null>(null);
  const [checkoutToast, setCheckoutToast] = useState<CheckoutToast | null>(null);
  const [query, setQuery] = useState("");
  const [nowMinutes, setNowMinutes] = useState<number | null>(null);
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const checkedOutId = searchParams.get("checkedOutId");
  const checkedOutRoom = searchParams.get("checkedOutRoom");
  const [pending, startTransition] = useTransition();
  const canBook = can(permissions, "fo.actions");

  const closeCheckoutToast = useCallback(() => setCheckoutToast(null), []);

  // `?tab=` is the single source of truth for deep links (e.g. the check-out
  // redirect). Both the mobile chip strip and the desktop filter strip read
  // the same `filter` state, so one sync keeps the two layouts in step.
  useEffect(() => {
    if (!tabParam) return;
    const match = FILTERS.find((item) => item.key === tabParam);
    if (match) setFilter(match.key);
  }, [tabParam]);

  // Toast params are one-shot: consume them, then strip them from the URL so a
  // refresh does not replay the notification.
  useEffect(() => {
    if (!checkedOutId) return;
    setCheckoutToast({
      key: `${checkedOutId}-${Date.now()}`,
      reservationId: checkedOutId,
      roomNumber: checkedOutRoom,
      guestName: null,
    });
    const params = new URLSearchParams(searchParams.toString());
    params.delete("checkedOutId");
    params.delete("checkedOutRoom");
    const nextQuery = params.toString();
    router.replace(nextQuery ? `/dashboard?${nextQuery}` : "/dashboard", { scroll: false });
  }, [checkedOutId, checkedOutRoom, router, searchParams]);

  // Property-local clock for the 6 PM release badge. Computed after mount so the
  // server HTML and the first client render agree.
  useEffect(() => {
    const tick = () => setNowMinutes(minutesInTz(data.property.timezone));
    tick();
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, [data.property.timezone]);
  const isPastSixPm = nowMinutes !== null && nowMinutes >= 18 * 60;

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

  const activeDateTab = filter === "dirty" ? null : filter;
  const activeTab = activeDateTab ? data.tabs[activeDateTab] : null;
  const cards = filterCards(activeTab?.cards ?? []);
  const dirtyRooms = needle
    ? data.dirtyRooms.filter((room) =>
        [room.roomNumber, room.roomTypeName, `lantai ${room.floor}`]
          .join(" ")
          .toLowerCase()
          .includes(needle),
      )
    : data.dirtyRooms;

  const tabCount = (key: Filter) => (key === "dirty" ? data.counts.dirty : data.tabs[key].cards.length);

  const dashboardUrl = (
    tab: Filter,
    patch: { date?: string; upcoming?: boolean } = {},
  ): string => {
    const params = new URLSearchParams({
      tab,
      arrival: tab === "arrivals" && patch.date ? patch.date : data.tabs.arrivals.date,
      inhouse: tab === "inHouse" && patch.date ? patch.date : data.tabs.inHouse.date,
      departure: tab === "departures" && patch.date ? patch.date : data.tabs.departures.date,
    });
    const upcoming =
      tab === "arrivals" ? patch.upcoming ?? data.tabs.arrivals.upcoming : data.tabs.arrivals.upcoming;
    if (upcoming) params.set("upcoming", "1");
    return `/dashboard?${params.toString()}`;
  };

  const selectTab = (next: Filter) => {
    setFilter(next);
    window.history.replaceState(null, "", dashboardUrl(next));
  };

  const changeTabDate = (
    tab: "arrivals" | "inHouse" | "departures",
    patch: { date?: string; upcoming?: boolean },
  ) => {
    startTransition(() => router.replace(dashboardUrl(tab, patch), { scroll: false }));
  };

  const handleCheckedOut = (card: ReservationCard) => {
    setCheckoutToast({
      key: `${card.id}-${Date.now()}`,
      reservationId: card.id,
      roomNumber: card.roomId ? card.roomNumber : null,
      guestName: card.guestName,
    });
    if (filter === "departures") {
      startTransition(() => router.refresh());
      return;
    }
    setFilter("departures");
    startTransition(() => router.replace(dashboardUrl("departures"), { scroll: false }));
  };

  const checkoutToastMessage = checkoutToast
    ? checkoutToast.roomNumber
      ? `Kamar ${checkoutToast.roomNumber} berhasil Check-Out`
      : `${checkoutToast.guestName ?? "Tamu"} berhasil Check-Out`
    : "";

  // Arrival mix uses the same booking-source labels as the cards and reports,
  // so OTA arrivals are grouped per channel (Tiket.com, Traveloka, …).
  const arrivalMix = new Map<string, number>();
  for (const card of data.arrivals) {
    const label = formatBookingSource(card.source, card.otaName);
    arrivalMix.set(label, (arrivalMix.get(label) ?? 0) + 1);
  }
  const channelDots = ["bg-secondary", "bg-primary", "bg-tertiary"];
  const channelMix = [...arrivalMix.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([label, value], index) => ({ key: label, label, value, dot: channelDots[index] }));
  const cleanRooms = data.rooms.filter((room) => room.status === "CLEAN").length;
  const departuresSettled = data.departures.filter(
    (card) => card.balanceDue <= 0 || card.hasOtaCollect,
  ).length;

  return (
    <div className="pb-space-md lg:space-y-5">
      {/* ===================== DESKTOP (>= lg) ===================== */}
      <div className="hidden lg:flex lg:flex-col">
        <div className="flex flex-col gap-space-md py-space-md xl:flex-row xl:items-center xl:justify-between">
          <div>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-tertiary-container px-2 py-0.5 text-label-sm text-on-tertiary-container">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-on-tertiary-container" /> LIVE DESK
              </span>
              <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">
                {data.property.name} • Front Desk Terminal
              </span>
            </div>
            <h1 className="text-headline-lg tracking-tight text-on-surface">
              Today — Operasional Front Desk
            </h1>
            <p className="mt-0.5 text-body-md text-on-surface-variant">
              {longToday(data.property.timezone)} •{" "}
              <span className="font-semibold text-on-surface">
                {data.activeShift
                  ? `Shift ${shiftLabel(data.activeShift.opened_at, data.property.timezone)}`
                  : "Belum ada shift"}
              </span>{" "}
              • {data.staffName}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {canBook ? (
              <button
                type="button"
                onClick={() => setBookingOpen(true)}
                className="flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-label-lg text-on-primary shadow-sm transition hover:bg-primary-container"
              >
                <Plus className="h-5 w-5" /> Walk-in / Booking
              </button>
            ) : null}
            <Link
              href="/rooms"
              className="flex h-11 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-lg text-on-surface shadow-sm transition hover:bg-surface-container"
            >
              <BedDouble className="h-[18px] w-[18px] text-secondary" strokeWidth={1.9} /> Room Board
            </Link>
            <Link
              href="/finance"
              className="flex h-11 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-lg text-on-surface shadow-sm transition hover:bg-surface-container"
            >
              <Wallet className="h-[18px] w-[18px] text-tertiary" strokeWidth={1.9} /> Kasir
            </Link>
          </div>
        </div>

        {/* KPI row */}
        <div className="mb-space-lg grid grid-cols-1 gap-space-md sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col justify-between rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-label-sm font-bold uppercase tracking-wider text-on-surface-variant">
                  Okupansi Hari Ini
                </span>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="tnum text-headline-lg text-on-surface">{data.occupancy.rate}%</span>
                  <span className="text-label-md text-on-surface-variant">
                    {data.occupancy.occupied}/{data.occupancy.total} Rms
                  </span>
                </div>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-container-low text-primary">
                <Hotel className="h-[22px] w-[22px]" strokeWidth={1.9} />
              </span>
            </div>
            <div className="mt-space-md">
              <ProgressBar value={data.occupancy.rate} />
              <div className="mt-2 flex items-center justify-between text-label-sm text-on-surface-variant">
                <span className="font-semibold text-tertiary">{cleanRooms} kamar siap jual</span>
                <span>Target 80%</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-label-sm font-bold uppercase tracking-wider text-on-surface-variant">
                  Kedatangan (Arrivals)
                </span>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="tnum text-headline-lg text-on-surface">{data.counts.arrivals}</span>
                  <span className="rounded-full bg-secondary-fixed px-2 py-0.5 text-label-sm font-bold text-on-secondary-fixed">
                    Hari Ini
                  </span>
                </div>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary-fixed text-secondary">
                <Luggage className="h-[22px] w-[22px]" strokeWidth={1.9} />
              </span>
            </div>
            <div className="mt-space-sm flex flex-wrap items-center justify-between gap-2 border-t border-surface-container pt-2 text-label-sm text-on-surface-variant">
              {channelMix.map((channel) => (
                <span key={channel.key} className="flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${channel.dot}`} /> {channel.value} {channel.label}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-label-sm font-bold uppercase tracking-wider text-on-surface-variant">
                  Keberangkatan
                </span>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="tnum text-headline-lg text-on-surface">{data.counts.departures}</span>
                  <span className="text-label-md text-on-surface-variant">Kamar Terjadwal</span>
                </div>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-container-high text-on-surface">
                <PlaneTakeoff className="h-[22px] w-[22px]" strokeWidth={1.9} />
              </span>
            </div>
            <div className="mt-space-sm flex items-center justify-between gap-2 border-t border-surface-container pt-2 text-label-sm">
              <span className="flex items-center gap-1 font-semibold text-tertiary">
                <CheckCircle2 className="h-4 w-4" /> {departuresSettled} Lunas
              </span>
              <span className="flex items-center gap-1 font-semibold text-error">
                <ReceiptText className="h-4 w-4" /> {data.counts.departures - departuresSettled} Selesaikan Folio
              </span>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-label-sm font-bold uppercase tracking-wider text-on-surface-variant">
                  Housekeeping Live
                </span>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="tnum text-headline-lg text-tertiary">{cleanRooms}</span>
                  <span className="text-label-md text-on-surface-variant">Siap Jual</span>
                </div>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-variant text-on-surface">
                <SprayCan className="h-[22px] w-[22px]" strokeWidth={1.9} />
              </span>
            </div>
            <div className="mt-space-sm flex items-center justify-between gap-2 border-t border-surface-container pt-2 text-label-sm text-on-surface-variant">
              <span className="flex items-center gap-1 font-semibold text-error">
                <span className="h-2 w-2 animate-pulse rounded-full bg-error" /> {data.counts.dirty} Kotor
              </span>
              <span>{data.counts.inHouse} In-House</span>
            </div>
          </div>
        </div>

        {/* Filter strip */}
        <div className="mb-space-md flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-sm shadow-sm">
          <div className="flex flex-col gap-space-sm md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0">
            {FILTERS.map((item) => {
              const active = filter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => selectTab(item.key)}
                  aria-pressed={active}
                  className={`flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-label-md transition-all ${
                    active
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                  }`}
                >
                  <span>{item.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-label-sm font-bold ${
                      active
                        ? "bg-surface-container-lowest/20 text-on-primary"
                        : item.key === "dirty"
                          ? "bg-error-container text-on-error-container"
                          : "bg-surface-container text-on-surface-variant"
                    }`}
                  >
                    {tabCount(item.key)}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="relative min-w-[240px]">
            <Search className="absolute left-2.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-outline" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari nama tamu atau kode booking…"
              className="h-9 w-full rounded-lg bg-surface-container-low pl-8 pr-3 text-body-sm text-on-surface outline-none placeholder:text-outline focus:ring-1 focus:ring-primary"
            />
          </div>
          </div>
          {activeDateTab && activeTab ? (
            <TabDateBar
              tab={activeDateTab}
              date={activeTab.date}
              upcoming={activeTab.upcoming}
              today={data.today}
              pending={pending}
              onDate={(date) => changeTabDate(activeDateTab, { date })}
              onUpcoming={(upcoming) => changeTabDate("arrivals", { upcoming })}
            />
          ) : null}
        </div>

        {/* Split: action desk + station panel */}
        <div className="grid grid-cols-1 gap-space-md lg:grid-cols-12">
          <div className="flex flex-col gap-space-sm lg:col-span-8">
            {filter === "dirty" ? (
              dirtyRooms.length === 0 ? (
                <EmptyState
                  title="Tidak ada kamar kotor"
                  hint="Housekeeping sudah menyelesaikan semua kamar."
                  icon={<SprayCan className="h-5 w-5" />}
                />
              ) : (
                <div className="grid grid-cols-2 gap-space-sm xl:grid-cols-3">
                  {dirtyRooms.map((room) => (
                    <Link
                      key={room.id}
                      href="/rooms"
                      className="flex items-center justify-between rounded-xl bg-surface-container-lowest p-space-md shadow-sm transition hover:shadow-md"
                    >
                      <div className="min-w-0">
                        <p className="text-headline-md leading-none text-on-surface">{room.roomNumber}</p>
                        <p className="mt-1 truncate text-label-md text-on-surface-variant">
                          Lt {room.floor} • {room.roomTypeName}
                        </p>
                      </div>
                      <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-error-container text-error">
                        <SprayCan className="h-4 w-4" />
                      </span>
                    </Link>
                  ))}
                </div>
              )
            ) : cards.length === 0 ? (
              <EmptyState
                title={
                  query ? "Tidak ada hasil" : `Belum ada ${FILTERS.find((item) => item.key === filter)?.label}`
                }
                hint="Booking baru akan muncul di sini secara otomatis."
                icon={<ClipboardList className="h-5 w-5" />}
              />
            ) : (
              <div className="flex flex-col gap-space-sm">
                {cards.map((card) => (
                  <StayCard
                    key={card.id}
                    card={card}
                    tab={filter}
                    permissions={permissions}
                    today={data.today}
                    isPastSixPm={isPastSixPm}
                    onRequestCheckIn={setSignatureTarget}
                    onCheckedOut={handleCheckedOut}
                  />
                ))}
              </div>
            )}
          </div>

          <aside className="flex flex-col gap-space-md lg:col-span-4">
            <section className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
              <div className="mb-space-sm flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-5 w-5 text-primary" strokeWidth={1.9} />
                  <h3 className="text-headline-sm text-on-surface">Okupansi & Kamar</h3>
                </div>
                <span className="rounded-full bg-tertiary-fixed px-2 py-0.5 text-label-sm text-on-tertiary-fixed">
                  Live
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="tnum text-headline-lg text-on-surface">{data.occupancy.rate}%</span>
                <span className="text-label-md text-on-surface-variant">
                  {data.occupancy.occupied} terisi / {data.occupancy.total}
                </span>
              </div>
              <div className="mt-2">
                <ProgressBar value={data.occupancy.rate} />
              </div>
              <div className="mt-space-sm grid grid-cols-3 gap-2">
                <div className="rounded-lg bg-tertiary-fixed/50 px-2 py-1.5 text-center">
                  <p className="tnum text-label-lg font-bold text-tertiary">{cleanRooms}</p>
                  <p className="text-label-sm text-on-surface-variant">Siap</p>
                </div>
                <div className="rounded-lg bg-primary-fixed px-2 py-1.5 text-center">
                  <p className="tnum text-label-lg font-bold text-primary">{data.counts.inHouse}</p>
                  <p className="text-label-sm text-on-surface-variant">Terisi</p>
                </div>
                <div className="rounded-lg bg-error-container px-2 py-1.5 text-center">
                  <p className="tnum text-label-lg font-bold text-error">{data.counts.dirty}</p>
                  <p className="text-label-sm text-on-surface-variant">Kotor</p>
                </div>
              </div>
            </section>

            <BreakfastListCard data={data} />

            <section className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
              <div className="mb-space-sm flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Bell className="h-5 w-5 text-error" strokeWidth={1.9} />
                  <h3 className="text-headline-sm text-on-surface">Prioritas Housekeeping</h3>
                </div>
                <span className="rounded-full bg-error-container px-2 py-0.5 text-label-sm font-bold text-on-error-container">
                  {data.dirtyRooms.length} Kamar
                </span>
              </div>
              {data.dirtyRooms.length === 0 ? (
                <p className="rounded-lg bg-surface-container-low p-space-sm text-body-sm text-on-surface-variant">
                  Semua kamar sudah bersih dan siap dijual.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {data.dirtyRooms.slice(0, 4).map((room) => (
                    <Link
                      key={room.id}
                      href="/rooms"
                      className="flex items-center justify-between rounded-lg bg-surface-container-low px-space-sm py-2 transition hover:bg-surface-container"
                    >
                      <div className="min-w-0">
                        <p className="text-label-lg font-bold text-on-surface">Kamar {room.roomNumber}</p>
                        <p className="truncate text-label-sm text-on-surface-variant">
                          Lt {room.floor} • {room.roomTypeName}
                        </p>
                      </div>
                      <span className="text-label-sm font-bold text-error">Dirty</span>
                    </Link>
                  ))}
                </div>
              )}
              <Link
                href="/rooms"
                className="mt-space-sm flex h-9 w-full items-center justify-center gap-1 rounded-lg bg-surface-container-low text-label-md text-primary transition hover:bg-surface-container"
              >
                Buka Room Board <ArrowRight className="h-4 w-4" />
              </Link>
            </section>

            <section className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
              <div className="mb-space-sm flex items-center justify-between">
                <h3 className="text-headline-sm text-on-surface">Alokasi Kamar Cepat</h3>
                <Link href="/rooms" className="text-label-sm text-secondary hover:underline">
                  Semua
                </Link>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center">
                {data.rooms.slice(0, 8).map((room) => {
                  const meta = roomStatusMeta[room.status];
                  return (
                    <Link
                      key={room.id}
                      href="/rooms"
                      className={`flex flex-col items-center rounded-lg px-2 py-2 transition hover:opacity-90 ${
                        room.status === "CLEAN"
                          ? "bg-tertiary-fixed text-on-tertiary-fixed"
                          : room.status === "DIRTY"
                            ? "bg-error-container text-on-error-container"
                            : room.status === "OCCUPIED"
                              ? "bg-primary-fixed text-on-primary-fixed"
                              : "bg-surface-container-high text-on-surface-variant"
                      }`}
                    >
                      <span className="tnum text-label-lg font-bold">{room.room_number}</span>
                      <span className="text-label-sm">{meta.label}</span>
                    </Link>
                  );
                })}
              </div>
            </section>

            <section className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
              <h3 className="mb-space-sm text-headline-sm text-on-surface">Aksi Cepat</h3>
              <div className="grid grid-cols-2 gap-2">
                {canBook ? (
                  <button
                    type="button"
                    onClick={() => setBookingOpen(true)}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary-container text-label-md text-on-primary shadow-sm transition hover:bg-primary"
                  >
                    <Plus className="h-4 w-4" /> Booking
                  </button>
                ) : null}
                <Link
                  href="/finance"
                  className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-surface-container-low text-label-md text-on-surface transition hover:bg-surface-container"
                >
                  <Wallet className="h-4 w-4 text-tertiary" /> Kasir
                </Link>
                <Link
                  href="/reports"
                  className="col-span-2 flex h-10 items-center justify-center gap-1.5 rounded-lg bg-surface-container-low text-label-md text-on-surface transition hover:bg-surface-container"
                >
                  <ClipboardList className="h-4 w-4 text-secondary" /> Buka Laporan
                </Link>
              </div>
            </section>
          </aside>
        </div>
      </div>

      {/* ===================== MOBILE (< lg) — unchanged ===================== */}
      <div className="space-y-4 lg:hidden">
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
            <Chip key={item.key} active={filter === item.key} onClick={() => selectTab(item.key)}>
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
              {item.label} ({tabCount(item.key)})
            </Chip>
          );
        })}
      </div>

      {activeDateTab && activeTab ? (
        <TabDateBar
          tab={activeDateTab}
          date={activeTab.date}
          upcoming={activeTab.upcoming}
          today={data.today}
          pending={pending}
          onDate={(date) => changeTabDate(activeDateTab, { date })}
          onUpcoming={(upcoming) => changeTabDate("arrivals", { upcoming })}
        />
      ) : null}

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

      <BreakfastListCard data={data} />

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
            <StayCard
              key={card.id}
              card={card}
              tab={filter}
              permissions={permissions}
              today={data.today}
              isPastSixPm={isPastSixPm}
              onRequestCheckIn={setSignatureTarget}
              onCheckedOut={handleCheckedOut}
            />
          ))}
        </div>
      )}
      </div>

      <ReservationModal data={data} open={bookingOpen} onClose={() => setBookingOpen(false)} />

      {signatureTarget ? (
        <CheckInSignatureModal
          open
          onClose={() => setSignatureTarget(null)}
          reservationId={signatureTarget.id}
          summary={
            {
              propertyName: data.property.name,
              guestName: signatureTarget.guestName,
              roomNumber: signatureTarget.roomId ? signatureTarget.roomNumber : "—",
              roomType: signatureTarget.roomTypeName,
              checkIn: signatureTarget.checkIn,
              checkOut: signatureTarget.checkOut,
              nights: signatureTarget.nights,
              totalAmount: signatureTarget.totalRate,
              ota: isOtaReservation({
                segment: signatureTarget.segment,
                source: signatureTarget.source,
                ota_name: signatureTarget.otaName,
              }),
              houseRules: resolveHouseRules(data.property.house_rules),
            } satisfies SignatureSummary
          }
          onCheckedIn={() => router.refresh()}
        />
      ) : null}

      {checkoutToast ? (
        <Toast
          key={checkoutToast.key}
          message={checkoutToastMessage}
          hint="Kamar ditandai Kotor untuk housekeeping."
          actionHref={`/reservations/${checkoutToast.reservationId}`}
          actionLabel="Buka Folio / Invoice"
          onClose={closeCheckoutToast}
        />
      ) : null}
    </div>
  );
}

function StayCard({
  card,
  tab,
  permissions,
  today,
  isPastSixPm,
  onRequestCheckIn,
  onCheckedOut,
}: {
  card: ReservationCard;
  tab: Filter;
  permissions: string[];
  today: string;
  isPastSixPm: boolean;
  onRequestCheckIn: (card: ReservationCard) => void;
  onCheckedOut: (card: ReservationCard) => void;
}) {
  const canOperate = can(permissions, "fo.actions");
  const settled = card.balanceDue <= 0 || card.hasOtaCollect;
  const unassigned = !card.roomId && card.status === "CONFIRMED";
  const releaseDue =
    tab === "arrivals" &&
    card.status === "CONFIRMED" &&
    card.guaranteeType === "SIX_PM_RELEASE" &&
    card.checkIn <= today &&
    isPastSixPm;
  const missingKtp = card.status === "IN_HOUSE" && !card.guestIdNumber;
  const futureArrival = tab === "arrivals" && card.checkIn > today;
  // In-house guests are not due out yet, so this shortcut is a guarded early
  // check-out and only offered when the folio is already settled.
  const inHouseQuickCheckout = tab === "inHouse" && canOperate && settled;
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
          </div>
          <span className="truncate text-body-sm text-on-surface-variant">ID: {card.code}</span>
        </div>
        <SourceBadge source={card.source} otaName={card.otaName} />
      </div>

      {unassigned ||
      releaseDue ||
      missingKtp ||
      card.guaranteeType !== "GUARANTEED" ||
      card.segment !== "WALK_IN" ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {unassigned ? (
            <Badge tone="amber">
              <ShieldAlert className="h-3 w-3" /> Belum Ada Kamar
            </Badge>
          ) : null}
          {card.guaranteeType === "SIX_PM_RELEASE" ? (
            <Badge tone={releaseDue ? "rose" : "slate"}>
              <AlarmClock className="h-3 w-3" /> 6 PM Release
            </Badge>
          ) : null}
          {card.guaranteeType === "TENTATIVE" ? <Badge tone="slate">Tentative</Badge> : null}
          {card.segment !== "WALK_IN" && card.segment !== "OTA" ? (
            <Badge tone={card.segment === "VIP" ? "violet" : "indigo"}>
              {segmentLabel(card.segment)}
            </Badge>
          ) : null}
          {missingKtp ? (
            <Badge tone="slate">
              <UserCheck className="h-3 w-3" /> KTP belum diisi
            </Badge>
          ) : null}
        </div>
      ) : null}

      {releaseDue ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-error-container px-2.5 py-1.5 text-on-error-container">
          <span className="flex items-center gap-1.5 text-label-sm font-bold">
            <AlarmClock className="h-4 w-4" /> Lewat 18:00 — tamu 6 PM Release belum datang
          </span>
          {canOperate ? (
            <ActionForm
              action={releaseSixPmRoom}
              className="flex-shrink-0"
              submitLabel="Rilis Kamar"
              pendingLabel="Merilis…"
              submitClassName="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-error px-3 text-label-sm text-on-error transition hover:opacity-90 disabled:opacity-60"
              confirmMessage={`Rilis kamar untuk ${card.guestName} (${card.code})? Reservasi akan dibatalkan.`}
            >
              <input type="hidden" name="reservationId" value={card.id} />
            </ActionForm>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 text-on-surface">
        <div className="inline-flex items-center gap-1.5 rounded-lg bg-surface-container-low px-2.5 py-1">
          <DoorOpen className="h-4 w-4 text-primary" strokeWidth={1.9} />
          <span className="text-label-md">
            {card.roomId ? card.roomNumber : "Unassigned"} • {card.roomTypeName}
          </span>
        </div>
        <div className="inline-flex items-center gap-1 rounded-lg bg-surface-container-low px-2 py-1 text-on-surface-variant">
          <CalendarRange className="h-4 w-4" strokeWidth={1.9} />
          <span className="text-body-sm">
            {card.nights} Malam ({formatDateShort(card.checkIn)}–{formatDateShort(card.checkOut)})
          </span>
        </div>
        <div className="inline-flex items-center gap-1 rounded-lg bg-surface-container-low px-2 py-1 text-on-surface-variant">
          <Coffee className="h-4 w-4 text-tertiary" strokeWidth={1.9} />
          <span className="text-body-sm font-semibold">
            {card.mealPlanCode}
            {card.breakfastPax > 0 ? ` • ${card.breakfastPax} Pax` : ""}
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
        {tab === "arrivals" && canOperate && !futureArrival ? (
          card.signaturePath ? (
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
          ) : (
            <button
              type="button"
              onClick={() => onRequestCheckIn(card)}
              className={`${primaryButton} flex-1`}
            >
              {settled ? <KeyRound className="h-[18px] w-[18px]" /> : <Wallet className="h-[18px] w-[18px]" />}
              {settled ? "Check-in & Beri Kunci" : "Check-in & Bayar"}
            </button>
          )
        ) : null}

        {tab === "departures" && canOperate ? (
          <ActionForm
            action={checkOut}
            className="flex-1"
            submitLabel={settled ? "Check-out" : "Settle & Check-out"}
            submitIcon={<LogOut className="h-[18px] w-[18px]" />}
            pendingLabel="Check-out…"
            submitClassName={`${settled ? primaryButton : secondaryButton} flex-1`}
            onSuccess={() => onCheckedOut(card)}
          >
            <input type="hidden" name="reservationId" value={card.id} />
          </ActionForm>
        ) : null}

        {inHouseQuickCheckout ? (
          <ActionForm
            action={checkOut}
            className="flex-1"
            submitLabel="Check-out"
            submitIcon={<LogOut className="h-[18px] w-[18px]" />}
            pendingLabel="Check-out…"
            submitClassName={`${primaryButton} flex-1`}
            confirmMessage={`Check-out lebih awal untuk ${card.guestName}? Rencana keluar ${formatDateShort(card.checkOut)}. Kamar akan ditandai Kotor.`}
            onSuccess={() => onCheckedOut(card)}
          >
            <input type="hidden" name="reservationId" value={card.id} />
          </ActionForm>
        ) : null}

        {inHouseQuickCheckout ? (
          <Link
            href={`/reservations/${card.id}`}
            aria-label="Buka Folio / Invoice"
            className={iconButtonClass}
          >
            <ReceiptText className="h-5 w-5 text-tertiary" strokeWidth={1.9} />
          </Link>
        ) : tab === "inHouse" || !canOperate || futureArrival ? (
          <Link href={`/reservations/${card.id}`} className={`${primaryButton} flex-1`}>
            {futureArrival ? "Buka Folio (belum hari-H)" : "Buka Folio"}{" "}
            <ChevronRight className="h-4 w-4" />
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

function BreakfastStatusBadge({ status }: { status: BreakfastStatus }) {
  if (status === "DEPARTURE") return <Badge tone="amber" className="px-1.5">Departure</Badge>;
  if (status === "CHECKED_OUT") return <Badge tone="slate" className="px-1.5">Checked-Out</Badge>;
  return <Badge tone="blue" className="px-1.5">In-House</Badge>;
}

function BreakfastListCard({ data }: { data: DashboardData }) {
  const [open, setOpen] = useState(true);

  return (
    <section className="rounded-xl bg-surface-container-lowest p-3 shadow-sm lg:p-space-md">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-tertiary-fixed text-tertiary">
            <Coffee className="h-[18px] w-[18px]" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-label-lg font-bold text-on-surface">Daftar Sarapan Hari Ini</h3>
            <p className="truncate text-label-sm text-on-surface-variant">
              {data.breakfastList.length} kamar • {data.breakfastPaxToday} pax
            </p>
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 flex-shrink-0 text-outline transition-transform ${open ? "rotate-180" : ""}`}
          strokeWidth={1.9}
        />
      </button>

      {open ? (
        data.breakfastList.length === 0 ? (
          <p className="mt-2 rounded-lg bg-surface-container-low px-2.5 py-2 text-label-sm text-on-surface-variant">
            Belum ada tamu in-house atau keberangkatan dengan paket sarapan hari ini.
          </p>
        ) : (
          <div className="mt-2 flex max-h-64 flex-col gap-1.5 overflow-y-auto pr-1">
            {data.breakfastList.map((row) => (
              <div
                key={row.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-surface-container-low px-2.5 py-1.5"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="tnum w-10 flex-shrink-0 text-label-lg font-bold text-primary">
                    {row.roomNumber}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-label-md text-on-surface">{row.guestName}</p>
                    <div className="flex min-w-0 items-center gap-1.5">
                      <p className="truncate text-label-sm text-on-surface-variant">{row.mealPlanCode}</p>
                      <BreakfastStatusBadge status={row.status} />
                    </div>
                  </div>
                </div>
                <span className="flex-shrink-0 rounded-full bg-surface-container px-2 py-0.5 text-label-sm font-bold text-on-surface">
                  {row.breakfastPax} pax
                </span>
              </div>
            ))}
            <div className="flex items-center justify-between rounded-lg bg-tertiary-fixed px-2.5 py-1.5 text-on-tertiary-fixed">
              <span className="text-label-sm font-semibold">Total pax sarapan</span>
              <span className="tnum text-label-lg font-bold">{data.breakfastPaxToday} pax</span>
            </div>
          </div>
        )
      ) : null}
    </section>
  );
}

function TabDateBar({
  tab,
  date,
  upcoming,
  today,
  pending,
  onDate,
  onUpcoming,
}: {
  tab: "arrivals" | "inHouse" | "departures";
  date: string;
  upcoming: boolean;
  today: string;
  pending: boolean;
  onDate: (date: string) => void;
  onUpcoming: (upcoming: boolean) => void;
}) {
  const isToday = date === today;
  const label = DATE_TABS.find((item) => item.key === tab)?.label ?? "";

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-surface-container pt-2">
      <span className="text-label-sm font-bold uppercase tracking-wider text-on-surface-variant">
        {label} • {formatDate(date)}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Hari sebelumnya"
          onClick={() => onDate(addDays(date, -1))}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-container-low text-on-surface transition hover:bg-surface-container"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <input
          type="date"
          value={date}
          onChange={(event) => {
            if (event.target.value) onDate(event.target.value);
          }}
          aria-label={`Tanggal ${label}`}
          className="h-8 rounded-lg bg-surface-container-low px-2 text-label-md text-on-surface outline-none focus:ring-1 focus:ring-primary"
        />
        <button
          type="button"
          aria-label="Hari berikutnya"
          onClick={() => onDate(addDays(date, 1))}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-container-low text-on-surface transition hover:bg-surface-container"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <button
        type="button"
        onClick={() => onDate(today)}
        disabled={isToday}
        className={`h-8 rounded-lg px-3 text-label-sm transition ${
          isToday
            ? "bg-primary-fixed text-on-primary-fixed"
            : "bg-surface-container-low text-on-surface-variant hover:text-on-surface"
        }`}
      >
        Hari Ini
      </button>
      {tab === "arrivals" ? (
        <button
          type="button"
          onClick={() => onUpcoming(!upcoming)}
          aria-pressed={upcoming}
          className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-label-sm transition ${
            upcoming
              ? "bg-primary text-on-primary"
              : "bg-surface-container-low text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <CalendarRange className="h-3.5 w-3.5" /> Semua Mendatang
        </button>
      ) : null}
      {pending ? <span className="text-label-sm text-outline">Memuat…</span> : null}
    </div>
  );
}
