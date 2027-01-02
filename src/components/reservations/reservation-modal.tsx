"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import {
  BadgeCheck,
  BedDouble,
  CalendarRange,
  Coffee,
  CreditCard,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  UserCheck,
  X,
  Zap,
} from "lucide-react";
import { ActionMessage } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/primitives";
import {
  KtpScanner,
  type KtpScanEngine,
  type KtpScanOutcome,
} from "@/components/reservations/ktp-scanner";
import { NightlyRateEditor } from "@/components/reservations/nightly-rate-editor";
import { inputClass, labelClass, primaryButton, secondaryButton } from "@/components/styles";
import { createBooking, searchGuests } from "@/app/actions/bookings";
import type { ActionState } from "@/app/actions/_context";
import { computeChargesFromTotal } from "@/lib/charges";
import { addDays, formatDate, formatIDR, nightsBetween } from "@/lib/format";
import { hasVaryingNightlyRates, stayDates, sumNightlyRates } from "@/lib/nightly";
import { toNationalityCode } from "@/lib/ktp";
import {
  activeMarketSegments,
  allowsZeroRate,
  defaultSegmentOf,
  segmentLabel,
  segmentOption,
} from "@/lib/segments";
import {
  BOOKING_SOURCES,
  DEFAULT_BOOKING_SOURCE,
  OTA_PRESETS,
  bookingSourceOption,
} from "@/lib/booking-sources";
import { applyRatePlanModifier, eligibleRatePlans, ratePlanSegment } from "@/lib/rates";
import type {
  BookingSource,
  DashboardData,
  GuestMatch,
  GuestSegment,
  GuestTitle,
  GuaranteeType,
  MealPlan,
  PaymentMethod,
  RoomWithType,
} from "@/lib/types";

const TITLES: GuestTitle[] = ["Mr.", "Mrs.", "Ms."];

const GUARANTEES: { key: GuaranteeType; label: string }[] = [
  { key: "GUARANTEED", label: "Guaranteed" },
  { key: "SIX_PM_RELEASE", label: "6 PM Release" },
  { key: "TENTATIVE", label: "Tentative" },
];

const DEPOSIT_METHODS: { key: PaymentMethod; label: string }[] = [
  { key: "CASH", label: "Cash" },
  { key: "QRIS", label: "QRIS" },
  { key: "TRANSFER", label: "Transfer" },
  { key: "EDC", label: "EDC" },
];

const ROOM_STATUS_ORDER: Record<RoomWithType["status"], number> = {
  CLEAN: 0,
  CLEANING: 1,
  DIRTY: 2,
  OCCUPIED: 3,
  OUT_OF_ORDER: 4,
};

const initialState: ActionState = { ok: false, message: "" };

export function ReservationModal({
  data,
  open,
  onClose,
  prefill,
}: {
  data: DashboardData;
  open: boolean;
  onClose: () => void;
  prefill?: { checkIn?: string; checkOut?: string; roomTypeId?: string } | null;
}) {
  const [state, formAction] = useActionState(createBooking, initialState);

  const activeSegments = useMemo(
    () => activeMarketSegments(data.property, data.marketSegments),
    [data.property, data.marketSegments],
  );
  const activeSegmentCodes = useMemo(
    () => activeSegments.map((item) => item.code),
    [activeSegments],
  );
  const segmentChoices = useMemo(
    () =>
      activeSegments.map((item) => ({
        key: item.code,
        label: segmentLabel(item.code, data.marketSegments),
      })),
    [activeSegments, data.marketSegments],
  );
  const preferredRoomTypeId =
    (prefill?.roomTypeId && data.roomTypes.some((type) => type.id === prefill.roomTypeId)
      ? prefill.roomTypeId
      : undefined) ?? data.roomTypes[0]?.id ?? "";
  const preferredCheckIn = prefill?.checkIn ?? data.today;
  const preferredCheckOut = prefill?.checkOut ?? addDays(preferredCheckIn, 1);

  const [searchTerm, setSearchTerm] = useState("");
  const [matches, setMatches] = useState<GuestMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedGuest, setSelectedGuest] = useState<GuestMatch | null>(null);

  const [guestId, setGuestId] = useState("");
  const [title, setTitle] = useState<GuestTitle>("Mr.");
  const [guestName, setGuestName] = useState("");
  const [phone, setPhone] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [address, setAddress] = useState("");
  const [nationality, setNationality] = useState("INA");
  const [idCardData, setIdCardData] = useState("");
  const [ktpNotice, setKtpNotice] = useState<string | null>(null);
  const [ktpEngine, setKtpEngine] = useState<KtpScanEngine | null>(null);
  const [segment, setSegment] = useState<GuestSegment>(() => defaultSegmentOf(data.property));
  const [source, setSource] = useState<BookingSource>(DEFAULT_BOOKING_SOURCE);
  const [otaName, setOtaName] = useState("");

  const [checkIn, setCheckIn] = useState(preferredCheckIn);
  const [checkOut, setCheckOut] = useState(preferredCheckOut);
  const [roomTypeId, setRoomTypeId] = useState(preferredRoomTypeId);
  const [selection, setSelection] = useState<{ scope: string; roomId: string }>({
    scope: "",
    roomId: "",
  });
  const [rateOverride, setRateOverride] = useState<{ scope: string; value: string } | null>(null);
  const [nightly, setNightly] = useState<{
    scope: string;
    values: Record<string, string>;
  } | null>(null);
  const [nightlyOpen, setNightlyOpen] = useState(false);
  const [adults, setAdults] = useState(2);
  const [ratePlanId, setRatePlanId] = useState("");
  const mealPlanChoices = useMemo<MealPlan[]>(
    () => data.mealPlans.filter((plan) => plan.is_active),
    [data.mealPlans],
  );
  const defaultMealPlan = mealPlanChoices.find((plan) => plan.is_default) ?? mealPlanChoices[0];
  const [mealPlanId, setMealPlanId] = useState(defaultMealPlan?.id ?? "");

  const [deposit, setDeposit] = useState("");
  const [depositMethod, setDepositMethod] = useState<PaymentMethod>("CASH");
  const [guaranteeType, setGuaranteeType] = useState<GuaranteeType>("GUARANTEED");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const nextSegment = defaultSegmentOf(data.property);
    setSegment((current) => (activeSegmentCodes.includes(current) ? current : nextSegment));
    setCheckIn(preferredCheckIn);
    setCheckOut(preferredCheckOut);
    setRoomTypeId(preferredRoomTypeId);
    setSelection({
      scope: `${preferredRoomTypeId}|${preferredCheckIn}|${preferredCheckOut}`,
      roomId: "",
    });
    setRateOverride(null);
    setNightly(null);
    setNightlyOpen(false);
    setRatePlanId("");
    setMealPlanId(defaultMealPlan?.id ?? "");
    setSource(DEFAULT_BOOKING_SOURCE);
    setOtaName("");
    setIdCardData("");
    setKtpNotice(null);
  }, [
    open,
    activeSegmentCodes,
    data.property,
    preferredCheckIn,
    preferredCheckOut,
    preferredRoomTypeId,
    defaultMealPlan?.id,
  ]);

  useEffect(() => {
    if (selectedGuest || searchTerm.trim().length < 2) {
      setMatches([]);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      const result = await searchGuests(searchTerm);
      if (!active) return;
      setMatches(result);
      setSearching(false);
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchTerm, selectedGuest]);

  const roomType = data.roomTypes.find((type) => type.id === roomTypeId) ?? data.roomTypes[0];
  const datesValid = Boolean(checkIn && checkOut && checkOut > checkIn);
  const scope = `${roomTypeId}|${checkIn}|${checkOut}`;
  const ratePlanChoices = useMemo(
    () => eligibleRatePlans(data.ratePlans, roomTypeId),
    [data.ratePlans, roomTypeId],
  );
  const selectedRatePlan = ratePlanChoices.find((plan) => plan.id === ratePlanId) ?? null;

  const availableRooms = useMemo(() => {
    if (!datesValid) return [] as RoomWithType[];
    const busy = new Set(
      data.reservationBlocks
        .filter((block) => block.checkIn < checkOut && checkIn < block.checkOut)
        .map((block) => block.roomId),
    );
    return data.rooms
      .filter(
        (room) => room.room_type_id === roomTypeId && room.status !== "OUT_OF_ORDER" && !busy.has(room.id),
      )
      .sort(
        (a, b) =>
          ROOM_STATUS_ORDER[a.status] - ROOM_STATUS_ORDER[b.status] ||
          a.room_number.localeCompare(b.room_number, undefined, { numeric: true }),
      );
  }, [data.reservationBlocks, data.rooms, datesValid, roomTypeId, checkIn, checkOut]);

  const fullyBooked = datesValid && availableRooms.length === 0;
  const selectedRoomId =
    selection.scope === scope
      ? selection.roomId
      : availableRooms[0]?.id ?? "";
  const selectedRoom = availableRooms.find((room) => room.id === selectedRoomId) ?? null;

  const baseRate = String(roomType?.base_rate ?? 0);
  const rate = rateOverride?.scope === scope ? rateOverride.value : baseRate;

  const nights = datesValid ? nightsBetween(checkIn, checkOut) : 1;
  const nightDates = useMemo(
    () => (datesValid ? stayDates(checkIn, checkOut) : []),
    [checkIn, checkOut, datesValid],
  );
  const nightlyValues = nightly?.scope === scope ? nightly.values : {};
  const nightRates = nightDates.map((date) => {
    const typed = nightlyValues[date];
    const value = typed === undefined || typed === "" ? Number(rate) || 0 : Number(typed) || 0;
    return { date, rate: value };
  });
  const varyingNightlyRates = hasVaryingNightlyRates(nightRates);
  const roomGrossTotal =
    nightRates.length > 0 ? sumNightlyRates(nightRates) : (Number(rate) || 0) * nights;
  // Per-night list is the single source of truth while it is open or when the
  // nights already differ, so the flat rate input would only be a conflict.
  const perNightMode = nightlyOpen || varyingNightlyRates;
  const averageNightRate = nights > 0 ? Math.round((roomGrossTotal / nights) * 100) / 100 : 0;
  const zeroRateAllowed = allowsZeroRate(segment, data.marketSegments);
  const zeroRateSelected = zeroRateAllowed && roomGrossTotal <= 0;
  const preview = computeChargesFromTotal(roomGrossTotal, {
    pb1Rate: data.property.pb1_rate,
    serviceChargeEnabled: data.property.service_charge_enabled,
    serviceChargeRate: data.property.service_charge_rate,
    taxMode: data.property.tax_mode,
  });

  const selectedMealPlan =
    mealPlanChoices.find((plan) => plan.id === mealPlanId) ?? defaultMealPlan;
  const breakfastPax = selectedMealPlan?.includes_breakfast ? Math.max(1, adults) : 0;
  const breakfastAllocation = selectedMealPlan?.includes_breakfast
    ? Math.min(
        preview.total,
        Math.round(selectedMealPlan.breakfast_rate_per_pax * Math.max(1, adults) * nights * 100) / 100,
      )
    : 0;

  const checkInEligible =
    datesValid &&
    !fullyBooked &&
    checkIn === data.today &&
    selectedRoom?.status === "CLEAN";

  const checkInHint = !datesValid
    ? "Periksa kembali tanggal menginap."
    : fullyBooked
      ? "Tidak ada kamar tersedia untuk kategori & tanggal ini."
      : checkIn !== data.today
        ? "Check-in langsung hanya untuk kedatangan hari ini."
        : !selectedRoom
          ? "Pilih nomor kamar untuk check-in langsung."
          : selectedRoom.status !== "CLEAN"
            ? `Kamar ${selectedRoom.room_number} belum CLEAN.`
            : "Kamar CLEAN siap check-in — tanda tangan tamu diminta setelah disimpan.";

  const applyGuest = (match: GuestMatch) => {
    setSelectedGuest(match);
    setGuestId(match.id);
    setTitle(match.title);
    setGuestName(match.full_name);
    setPhone(match.phone ?? "");
    setIdNumber(match.id_number ?? "");
    setAddress(match.address ?? "");
    setNationality(match.nationality || "INA");
    setMatches([]);
    setSearchTerm("");
  };

  const clearGuest = () => {
    setSelectedGuest(null);
    setGuestId("");
  };

  const applyKtpScan = async (outcome: KtpScanOutcome) => {
    // The photo stays in React state only; it is uploaded when the form is saved.
    setIdCardData(outcome.imageBase64);
    if (outcome.title) setTitle(outcome.title);
    if (outcome.fullName) setGuestName(outcome.fullName);
    if (outcome.idNumber) setIdNumber(outcome.idNumber);
    if (outcome.address) setAddress(outcome.address);
    const nationalityCode = toNationalityCode(outcome.nationality);
    if (nationalityCode) setNationality(nationalityCode);
    setKtpEngine(outcome.engine);
    setKtpNotice(null);

    // GCF: when the scanned NIK already belongs to a guest, reuse that profile
    // so the property never creates a duplicate card for the same person.
    if (outcome.idNumber) {
      const scanned = outcome.idNumber.replace(/\s/g, "");
      const candidates = await searchGuests(outcome.idNumber);
      const match = candidates.find(
        (candidate) => (candidate.id_number ?? "").replace(/\s/g, "") === scanned,
      );
      if (match) {
        applyGuest(match);
        setKtpNotice(`KTP cocok dengan tamu lama: ${match.full_name} (${match.stayCount}x menginap).`);
      }
    }
  };

  const clearKtpScan = () => {
    setIdCardData("");
    setKtpNotice(null);
    setKtpEngine(null);
  };

  const changeRoomType = (nextTypeId: string) => {
    const nextScope = `${nextTypeId}|${checkIn}|${checkOut}`;
    const nextType = data.roomTypes.find((type) => type.id === nextTypeId);
    const plan = data.ratePlans.find((item) => item.id === ratePlanId) ?? null;
    const planApplies = Boolean(plan?.is_active && (!plan.room_type_id || plan.room_type_id === nextTypeId));
    setRoomTypeId(nextTypeId);
    setSelection({ scope: nextScope, roomId: "" });
    if (planApplies && plan) {
      setRateOverride({
        scope: nextScope,
        value: String(applyRatePlanModifier(nextType?.base_rate ?? 0, plan)),
      });
    } else {
      setRatePlanId("");
      setRateOverride(null);
    }
  };

  const changeRatePlan = (nextPlanId: string) => {
    setRatePlanId(nextPlanId);
    const plan = data.ratePlans.find((item) => item.id === nextPlanId) ?? null;
    if (!plan) {
      setRateOverride(null);
      return;
    }
    // Recalculate from the room type base rate; the field stays editable for
    // negotiation, so the front desk can still type a custom rate afterwards.
    setRateOverride({
      scope,
      value: String(applyRatePlanModifier(roomType?.base_rate ?? 0, plan)),
    });
    const suggested = ratePlanSegment(plan, activeSegmentCodes);
    if (suggested) setSegment(suggested);
  };

  // Switching the source to OTA pre-selects the OTA segment (the most common
  // pairing) but leaves the segment choice free afterwards.
  const changeSource = (nextSource: BookingSource) => {
    setSource(nextSource);
    if (nextSource === "OTA") {
      if (activeSegmentCodes.includes("OTA")) setSegment("OTA");
      return;
    }
    setOtaName("");
  };

  const changeDates = (nextIn: string, nextOut: string) => {
    const nextScope = `${roomTypeId}|${nextIn}|${nextOut}`;
    setCheckIn(nextIn);
    setCheckOut(nextOut);
    setSelection({ scope: nextScope, roomId: "" });
    const plan = data.ratePlans.find((item) => item.id === ratePlanId) ?? null;
    if (plan?.is_active) {
      setRateOverride({
        scope: nextScope,
        value: String(applyRatePlanModifier(roomType?.base_rate ?? 0, plan)),
      });
    } else {
      setRateOverride(null);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center lg:items-center lg:p-space-lg"
      role="dialog"
      aria-modal="true"
      aria-label="Reservasi baru"
    >
      <button
        type="button"
        aria-label="Tutup"
        onClick={onClose}
        className="fade-in absolute inset-0 bg-inverse-surface/40 backdrop-blur-[2px]"
      />

      <div className="sheet-in relative flex max-h-[92vh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-2xl bg-surface-container-lowest shadow-xl lg:max-h-[94vh] lg:max-w-6xl lg:rounded-2xl">
        <header className="flex items-start justify-between gap-space-sm px-space-md pb-space-sm pt-space-sm lg:px-space-lg lg:pt-space-md">
          <div className="min-w-0">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-outline-variant lg:hidden" />
            <h2 className="text-headline-sm text-on-surface lg:text-headline-md">Reservasi Baru</h2>
            <p className="truncate text-body-sm text-on-surface-variant">
              {data.property.name} • {formatDate(data.today)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant transition hover:text-on-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <form action={formAction} className="flex min-h-0 flex-1 flex-col">
          <input type="hidden" name="guestId" value={guestId} />
          <input type="hidden" name="title" value={title} />
          <input type="hidden" name="idCardData" value={idCardData} />
          <input type="hidden" name="segment" value={segment} />
          <input type="hidden" name="roomTypeId" value={roomTypeId} />
          <input type="hidden" name="roomId" value={selectedRoomId} />
          <input type="hidden" name="depositMethod" value={depositMethod} />
          <input type="hidden" name="guaranteeType" value={guaranteeType} />
          <input
            type="hidden"
            name="nightlyRates"
            value={varyingNightlyRates ? JSON.stringify(nightRates) : ""}
          />

          <div className="no-scrollbar flex-1 overflow-y-auto px-space-md py-space-sm lg:px-space-lg">
            {/* Live GCF search */}
            <section className="rounded-xl bg-surface-container-low p-space-sm">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
                <input
                  id="gcf-search"
                  type="search"
                  value={searchTerm}
                  onChange={(event) => {
                    clearGuest();
                    setSearchTerm(event.target.value);
                  }}
                  placeholder="Cari Nama / No. HP / No. KTP…"
                  aria-label="Cari data tamu"
                  className="h-10 w-full rounded-lg bg-surface-container-lowest pl-9 pr-3 text-body-sm text-on-surface outline-none placeholder:text-outline focus:ring-2 focus:ring-primary"
                />
              </div>

              {selectedGuest ? (
                <div className="mt-2 flex items-start justify-between gap-2 rounded-lg bg-tertiary-fixed/60 px-2.5 py-2 text-label-md text-on-tertiary-fixed">
                  <span className="flex min-w-0 items-start gap-1.5">
                    <UserCheck className="mt-0.5 h-4 w-4 flex-shrink-0" />
                    <span className="min-w-0">
                      <strong>{selectedGuest.full_name}</strong> • {selectedGuest.stayCount}x menginap
                      <span className="block text-label-sm opacity-80">
                        Data tamu lama dipakai ulang (tidak membuat duplikat).
                      </span>
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={clearGuest}
                    className="flex-shrink-0 rounded-md px-1.5 py-0.5 text-label-sm underline"
                  >
                    Ganti
                  </button>
                </div>
              ) : null}

              {selectedGuest?.is_blacklisted ? (
                <div className="mt-2 flex items-start gap-2 rounded-lg bg-error-container px-2.5 py-2 text-label-md text-on-error-container">
                  <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>
                    <strong>BLACKLIST</strong> — {selectedGuest.blacklist_reason ?? "Tanpa alasan tercatat."}
                  </span>
                </div>
              ) : null}

              {!selectedGuest && (searching || matches.length > 0) ? (
                <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-surface-container bg-surface-container-lowest">
                  <div className="flex items-center justify-between bg-surface-container-low px-2.5 py-1 text-label-sm text-on-surface-variant">
                    <span>{searching ? "Mencari tamu…" : `${matches.length} tamu cocok`}</span>
                    <span>Klik untuk pakai data lama</span>
                  </div>
                  {matches.map((match) => (
                    <button
                      key={match.id}
                      type="button"
                      onClick={() => applyGuest(match)}
                      className="flex w-full items-start justify-between gap-2 border-t border-surface-container px-2.5 py-1.5 text-left transition hover:bg-surface-container-low"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-label-md text-on-surface">
                          {match.title} {match.full_name}
                        </span>
                        <span className="block truncate text-label-sm text-on-surface-variant">
                          {match.phone ?? "Tanpa telepon"}
                          {match.id_number ? ` • ${match.id_number}` : ""}
                        </span>
                      </span>
                      <span className="flex flex-shrink-0 flex-col items-end gap-1">
                        <Badge tone="slate">{match.stayCount}x</Badge>
                        {match.is_blacklisted ? <Badge tone="rose">BLACKLIST</Badge> : null}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </section>

            <div className="mt-space-sm grid grid-cols-1 gap-space-sm lg:grid-cols-2 lg:gap-space-md">
              {/* Block 1 — Informasi Tamu */}
              <Block step="1" title="Informasi Tamu" subtitle="Identitas sesuai KTP / paspor">
                <div className="lg:col-span-2">
                  <KtpScanner onScanned={applyKtpScan} onCleared={clearKtpScan} />
                  {ktpEngine ? (
                    <p className="mt-1 text-label-sm text-outline">
                      {ktpEngine === "ai"
                        ? "Dipindai via AI — periksa & koreksi sebelum menyimpan."
                        : "Dipindai via OCR lokal — periksa & koreksi sebelum menyimpan."}
                    </p>
                  ) : null}
                  {ktpNotice ? (
                    <p className="mt-1 rounded-lg bg-tertiary-fixed/60 px-2.5 py-1.5 text-label-sm text-on-tertiary-fixed">
                      {ktpNotice}
                    </p>
                  ) : null}
                </div>
                <Field label="Title">
                  <select
                    id="guest-title"
                    className={inputClass}
                    value={title}
                    onChange={(event) => setTitle(event.target.value as GuestTitle)}
                  >
                    {TITLES.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Kewarganegaraan">
                  <input
                    className={inputClass}
                    name="nationality"
                    value={nationality}
                    maxLength={3}
                    onChange={(event) => setNationality(event.target.value.toUpperCase())}
                    placeholder="INA"
                  />
                </Field>
                <div className="lg:col-span-2">
                  <Field label="Nama Lengkap">
                    <input
                      className={inputClass}
                      name="guestName"
                      value={guestName}
                      onChange={(event) => setGuestName(event.target.value)}
                      placeholder="Budi Santoso"
                      autoComplete="off"
                      required
                    />
                  </Field>
                </div>
                <Field label="No. WA / Telepon">
                  <input
                    className={inputClass}
                    name="phone"
                    inputMode="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="0812…"
                    autoComplete="off"
                  />
                </Field>
                <Field label="No. KTP / Paspor" hint="Opsional — bisa dilengkapi saat check-in.">
                  <input
                    className={inputClass}
                    name="idNumber"
                    value={idNumber}
                    onChange={(event) => setIdNumber(event.target.value)}
                    placeholder="3404…"
                    autoComplete="off"
                  />
                </Field>
                <div className="lg:col-span-2">
                  <Field label="Alamat" hint="Opsional — terisi otomatis dari e-KTP, tetap bisa diedit.">
                    <textarea
                      className={inputClass}
                      name="address"
                      rows={2}
                      value={address}
                      onChange={(event) => setAddress(event.target.value)}
                      placeholder="Jl. Kaliurang Km. 5 No. 12, Sleman, Yogyakarta"
                    />
                  </Field>
                </div>
                <div className="lg:col-span-2">
                  <span className={labelClass}>Segmen Pasar</span>
                  <Segmented
                    options={segmentChoices}
                    value={segment}
                    onChange={setSegment}
                    columns={3}
                  />
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-label-sm text-outline">
                    {segmentOption(segment, data.marketSegments).hint}
                    {zeroRateAllowed ? (
                      <Badge tone="amber">Izinkan Rp 0 (Complimentary / House Use)</Badge>
                    ) : null}
                  </p>
                </div>
                <Field label="Sumber Booking" hint={bookingSourceOption(source).hint}>
                  <select
                    className={inputClass}
                    name="source"
                    value={source}
                    onChange={(event) => changeSource(event.target.value as BookingSource)}
                  >
                    {BOOKING_SOURCES.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
                {source === "OTA" ? (
                  <Field label="Nama OTA" hint="Channel yang menagih tamu (OTA Collect).">
                    <input
                      className={inputClass}
                      name="otaName"
                      value={otaName}
                      onChange={(event) => setOtaName(event.target.value)}
                      placeholder="Traveloka / Agoda / Tiket.com / Booking.com"
                      list="ota-name-options"
                      required
                    />
                    <datalist id="ota-name-options">
                      {OTA_PRESETS.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </Field>
                ) : null}
              </Block>

              {/* Block 2 — Detail Menginap & Kamar */}
              <Block step="2" title="Detail Menginap & Kamar">
                <Field label="Check-In">
                  <input
                    className={inputClass}
                    type="date"
                    name="checkIn"
                    value={checkIn}
                    onChange={(event) => changeDates(event.target.value, checkOut)}
                    required
                  />
                </Field>
                <Field label="Check-Out">
                  <input
                    className={inputClass}
                    type="date"
                    name="checkOut"
                    value={checkOut}
                    onChange={(event) => changeDates(checkIn, event.target.value)}
                    required
                  />
                </Field>
                <div className="flex items-center justify-between rounded-lg bg-surface-container-low px-3 py-2 lg:col-span-2">
                  <span className="flex items-center gap-1.5 text-label-md text-on-surface-variant">
                    <CalendarRange className="h-4 w-4" /> Durasi
                  </span>
                  <span className="tnum text-label-lg text-on-surface">{nights} malam</span>
                </div>
                <div className="lg:col-span-2">
                  <Field label="Kategori Kamar">
                    <select
                      id="room-type"
                      className={inputClass}
                      value={roomTypeId}
                      onChange={(event) => changeRoomType(event.target.value)}
                    >
                      {data.roomTypes.map((type) => (
                        <option key={type.id} value={type.id}>
                          {type.name} • {type.capacity} pax
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <div className="lg:col-span-2">
                  <Field label="Nomor Kamar">
                    <select
                      id="room-number"
                      className={inputClass}
                      value={selectedRoomId}
                      onChange={(event) =>
                        setSelection({ scope, roomId: event.target.value })
                      }
                      disabled={fullyBooked}
                    >
                      <option value="">Belum Ditentukan / Unassigned</option>
                      {availableRooms.map((room) => (
                        <option key={room.id} value={room.id}>
                          {room.room_number} • Lt {room.floor} • {room.status}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {!datesValid ? (
                    <p className="mt-1 rounded-lg bg-error-container px-2.5 py-1.5 text-label-sm text-on-error-container">
                      Tanggal check-out harus setelah check-in.
                    </p>
                  ) : fullyBooked ? (
                    <p className="mt-1 flex items-center gap-1.5 rounded-lg bg-error-container px-2.5 py-1.5 text-label-sm font-bold text-on-error-container">
                      <ShieldAlert className="h-4 w-4" /> Fully Booked — tidak ada kamar untuk
                      kategori & tanggal ini.
                    </p>
                  ) : (
                    <p className="mt-1 text-label-sm text-outline">
                      {availableRooms.length} kamar tersedia • kamar OOO dan yang overlap disembunyikan.
                    </p>
                  )}
                </div>
                <Field label="Dewasa">
                  <input
                    className={inputClass}
                    type="number"
                    name="adults"
                    min={1}
                    value={adults}
                    onChange={(event) => setAdults(Math.max(1, Math.round(Number(event.target.value) || 1)))}
                  />
                </Field>
                <Field
                  label="Rate Plan"
                  hint={
                    selectedRatePlan
                      ? "Tarif dihitung dari base rate + modifier, tetap bisa diubah."
                      : "Pilih paket tarif komersial (opsional)."
                  }
                >
                  <select
                    className={inputClass}
                    name="ratePlanId"
                    value={ratePlanId}
                    onChange={(event) => changeRatePlan(event.target.value)}
                  >
                    <option value="">Tanpa rate plan</option>
                    {ratePlanChoices.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.code} • {plan.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="lg:col-span-2">
                  <Field label="Meal Plan">
                    <select
                      className={inputClass}
                      name="mealPlanId"
                      value={mealPlanId}
                      onChange={(event) => setMealPlanId(event.target.value)}
                    >
                      {mealPlanChoices.length === 0 ? (
                        <option value="">RO • Room Only</option>
                      ) : (
                        mealPlanChoices.map((plan) => (
                          <option key={plan.id} value={plan.id}>
                            {plan.code} • {plan.name}
                          </option>
                        ))
                      )}
                    </select>
                  </Field>
                </div>
              </Block>

              {/* Block 3 — Tarif & Keuangan */}
              <Block step="3" title="Tarif & Keuangan" subtitle="Bisa di-override untuk negosiasi">
                {perNightMode ? (
                  <div className="lg:col-span-2">
                    <span className={labelClass}>Tarif per Malam</span>
                    <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl border border-primary/30 bg-primary-soft/40 px-3 py-2">
                      <span className="flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
                        <SlidersHorizontal className="h-4 w-4 text-primary" strokeWidth={1.9} />
                        Tarif Kustom per Malam
                      </span>
                      <span className="tnum text-label-md text-on-surface-variant">
                        Rata-rata {formatIDR(averageNightRate)}/malam • {nights} malam
                      </span>
                    </div>
                    <p className="mt-1 text-label-sm text-outline">
                      Ubah harga di daftar Malam 1, Malam 2, … di bawah. Tekan
                      <strong> Samakan semua malam</strong> untuk kembali ke satu tarif.
                    </p>
                    <input type="hidden" name="roomRate" value={String(averageNightRate)} />
                  </div>
                ) : (
                  <Field
                    label={nights > 1 ? "Tarif Dasar / Malam" : "Tarif / Malam"}
                    hint={
                      nights > 1
                        ? "Menjadi harga awal setiap malam — rinci per malam lewat tombol di bawah."
                        : undefined
                    }
                  >
                    <input
                      className={inputClass}
                      name="roomRate"
                      inputMode="numeric"
                      value={rate}
                      onChange={(event) =>
                        setRateOverride({ scope, value: event.target.value.replace(/[^\d]/g, "") })
                      }
                      required
                    />
                  </Field>
                )}
                <Field label="Nominal Deposit">
                  <input
                    className={inputClass}
                    name="deposit"
                    inputMode="numeric"
                    value={deposit}
                    onChange={(event) => setDeposit(event.target.value.replace(/[^\d]/g, ""))}
                    placeholder="0"
                  />
                </Field>
                <NightlyRateEditor
                  dates={nightDates}
                  values={nightlyValues}
                  baseRate={Number(rate) || 0}
                  total={roomGrossTotal}
                  varying={varyingNightlyRates}
                  expanded={nightlyOpen}
                  onExpandedChange={setNightlyOpen}
                  onChange={(date, value) =>
                    setNightly({ scope, values: { ...nightlyValues, [date]: value } })
                  }
                  onReset={() => setNightly({ scope, values: {} })}
                />
                <div className="lg:col-span-2">
                  <span className={labelClass}>Metode Bayar Deposit</span>
                  <Segmented
                    options={DEPOSIT_METHODS}
                    value={depositMethod}
                    onChange={setDepositMethod}
                    columns={4}
                  />
                </div>
                <div className="rounded-xl bg-surface-container-low p-space-sm lg:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-label-sm text-on-surface-variant">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {nights} malam • {data.property.tax_mode.toLowerCase()}
                      {zeroRateSelected ? <Badge tone="amber">Complimentary / Rp 0</Badge> : null}
                    </span>
                    <span>
                      PB1 {data.property.pb1_rate}% • SC{" "}
                      {data.property.service_charge_enabled
                        ? `${data.property.service_charge_rate}%`
                        : "off"}
                    </span>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-label-md">
                    <div className="flex justify-between gap-2 text-on-surface-variant">
                      <dt>Kamar</dt>
                      <dd className="tnum">{formatIDR(preview.roomTotal)}</dd>
                    </div>
                    <div className="flex justify-between gap-2 text-on-surface-variant">
                      <dt>Service</dt>
                      <dd className="tnum">{formatIDR(preview.serviceCharge)}</dd>
                    </div>
                    <div className="flex justify-between gap-2 text-on-surface-variant">
                      <dt>PB1</dt>
                      <dd className="tnum">{formatIDR(preview.pb1)}</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-t border-surface-container pt-0.5 text-label-lg text-on-surface">
                      <dt>Total</dt>
                      <dd className="tnum">{formatIDR(preview.total)}</dd>
                    </div>
                  </dl>
                  {selectedMealPlan ? (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 rounded-lg bg-surface-container px-2 py-1.5 text-label-sm">
                      <span className="flex items-center gap-1 font-semibold text-on-surface">
                        <Coffee className="h-3.5 w-3.5 text-tertiary" />
                        {selectedMealPlan.code}
                        {selectedMealPlan.includes_breakfast
                          ? ` • Sarapan ${breakfastPax} pax`
                          : " • Room only"}
                      </span>
                      {selectedMealPlan.includes_breakfast ? (
                        <span className="text-on-surface-variant">
                          Alokasi sarapan (Nett): {formatIDR(breakfastAllocation)}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </Block>

              {/* Block 4 — Status & Catatan */}
              <Block step="4" title="Status & Catatan" subtitle="Jaminan & instruksi khusus">
                <div className="lg:col-span-2">
                  <span className={labelClass}>Status Jaminan</span>
                  <Segmented options={GUARANTEES} value={guaranteeType} onChange={setGuaranteeType} columns={3} />
                  <p className="mt-1 text-label-sm text-outline">
                    6 PM Release otomatis ditandai <strong>Lewat 18:00</strong> di tab Arrival setelah
                    pukul 18:00 waktu properti.
                  </p>
                </div>
                <div className="lg:col-span-2">
                  <Field label="Catatan Khusus">
                    <textarea
                      className={inputClass}
                      name="notes"
                      rows={3}
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      placeholder="Late check-out, extra bed, permintaan khusus…"
                    />
                  </Field>
                </div>
                <div className="rounded-lg bg-surface-container-low px-3 py-2 text-label-sm text-on-surface-variant lg:col-span-2">
                  <span className="flex items-center gap-1.5">
                    <BedDouble className="h-4 w-4 text-secondary" />
                    {selectedRoom ? (
                      <>
                        Kamar <strong className="text-on-surface">{selectedRoom.room_number}</strong> •{" "}
                        {roomType?.name} • status {selectedRoom.status}
                      </>
                    ) : (
                      <>Belum ada kamar — simpan sebagai advance booking (Unassigned).</>
                    )}
                  </span>
                </div>
              </Block>
            </div>

            <ActionMessage state={state} />
          </div>

          <footer className="border-t border-surface-container px-space-md py-space-sm lg:px-space-lg">
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
              <p className="order-2 flex items-center gap-1.5 text-label-sm text-on-surface-variant lg:order-1">
                <CreditCard className="h-3.5 w-3.5 flex-shrink-0" />
                {checkInHint}
              </p>
              <div className="order-1 flex flex-col gap-2 sm:flex-row lg:order-2">
                <ModalSubmit
                  intent="save"
                  disabled={!datesValid || fullyBooked}
                  className={`${secondaryButton} w-full sm:w-auto sm:px-5`}
                  icon={<BadgeCheck className="h-[18px] w-[18px]" />}
                  label="Simpan Reservasi"
                  pendingLabel="Menyimpan…"
                />
                <ModalSubmit
                  intent="checkin"
                  disabled={!checkInEligible}
                  className={`${primaryButton} w-full sm:w-auto sm:px-5`}
                  icon={<Zap className="h-[18px] w-[18px]" />}
                  label="Simpan & Check-In ⚡"
                  pendingLabel="Check-in…"
                />
              </div>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}

function Block({
  step,
  title,
  subtitle,
  children,
}: {
  step: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-surface-container bg-surface-container-lowest p-space-sm shadow-sm lg:p-space-md">
      <header className="mb-space-sm flex items-center gap-2">
        <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-primary-fixed text-label-sm font-bold text-on-primary-fixed">
          {step}
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-label-lg font-bold text-on-surface">{title}</h3>
          {subtitle ? <p className="truncate text-label-sm text-on-surface-variant">{subtitle}</p> : null}
        </div>
      </header>
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">{children}</div>
    </section>
  );
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
  columns,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  columns: 2 | 3 | 4;
}) {
  return (
    <div
      className={`grid gap-1 rounded-xl bg-surface-container-low p-1 ${
        columns === 4
          ? "grid-cols-2 sm:grid-cols-4"
          : columns === 3
            ? "grid-cols-2 sm:grid-cols-3"
            : "grid-cols-2"
      }`}
    >
      {options.map((option) => {
        const active = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            onClick={() => onChange(option.key)}
            aria-pressed={active}
            className={`h-9 rounded-lg px-2 text-label-md transition ${
              active
                ? "bg-surface-container-lowest text-primary shadow-sm"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function ModalSubmit({
  intent,
  label,
  pendingLabel,
  icon,
  className,
  disabled,
}: {
  intent: "save" | "checkin";
  label: string;
  pendingLabel: string;
  icon: ReactNode;
  className: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="intent" value={intent} disabled={pending || disabled} className={className}>
      {icon}
      {pending ? pendingLabel : label}
    </button>
  );
}
