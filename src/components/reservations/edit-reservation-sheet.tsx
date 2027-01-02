"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Lock, SlidersHorizontal, UserCog } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Field } from "@/components/ui/primitives";
import {
  KtpScanner,
  type KtpScanEngine,
  type KtpScanOutcome,
} from "@/components/reservations/ktp-scanner";
import { NightlyRateEditor } from "@/components/reservations/nightly-rate-editor";
import { inputClass, labelClass } from "@/components/styles";
import { addDays, formatDate, formatIDR, nightsBetween } from "@/lib/format";
import {
  hasVaryingNightlyRates,
  lockedNightDates,
  lockedNightSet,
  nightlyRatesSignature,
  parseNightlyRatesPayload,
  resolveNightlyPricing,
  stayDates,
} from "@/lib/nightly";
import { toNationalityCode } from "@/lib/ktp";
import { activeSegmentsOf, segmentLabel } from "@/lib/segments";
import { BOOKING_SOURCES, OTA_PRESETS, bookingSourceOption } from "@/lib/booking-sources";
import { applyRatePlanModifier, eligibleRatePlans, ratePlanSegment } from "@/lib/rates";
import type {
  BookingSource,
  FolioData,
  GuestSegment,
  MealPlan,
  RatePlan,
  Room,
  RoomType,
} from "@/lib/types";
import { searchGuests } from "@/app/actions/bookings";
import { updateReservation } from "@/app/actions/reservation-admin";

export function EditReservationSheet({
  open,
  onClose,
  reservation,
  guest,
  rooms,
  roomTypes,
  ratePlans,
  mealPlans,
  property,
  reservationBlocks,
  postedNightDates,
  onOpenMove,
}: {
  open: boolean;
  onClose: () => void;
  reservation: FolioData["reservation"];
  guest: FolioData["guest"];
  rooms: Room[];
  roomTypes: RoomType[];
  ratePlans: RatePlan[];
  mealPlans: MealPlan[];
  property: FolioData["property"];
  reservationBlocks: FolioData["reservationBlocks"];
  /** Business dates that already carry an active room-night folio charge. */
  postedNightDates: string[];
  onOpenMove: () => void;
}) {
  const isConfirmed = reservation.status === "CONFIRMED";
  const isInHouse = reservation.status === "IN_HOUSE";
  const isClosed = !isConfirmed && !isInHouse;
  const activeSegments = activeSegmentsOf(property);
  const segments = activeSegments.includes(reservation.segment)
    ? activeSegments
    : [reservation.segment, ...activeSegments];

  const [checkIn, setCheckIn] = useState(reservation.check_in);
  const [checkOut, setCheckOut] = useState(reservation.check_out);
  const [roomTypeId, setRoomTypeId] = useState(reservation.room_type_id);
  const [roomId, setRoomId] = useState(reservation.room_id ?? "");
  const [ratePlanId, setRatePlanId] = useState(reservation.rate_plan_id ?? "");
  const [mealPlanCode, setMealPlanCode] = useState(reservation.meal_plan_code);
  const [breakfastPax, setBreakfastPax] = useState(String(reservation.breakfast_pax));
  const [roomRate, setRoomRate] = useState(String(reservation.room_rate));
  const [nightlyValues, setNightlyValues] = useState<Record<string, string>>({});
  const [nightlyExpanded, setNightlyExpanded] = useState(false);
  const [segment, setSegment] = useState<GuestSegment>(reservation.segment);
  const [source, setSource] = useState<BookingSource>(reservation.source);
  const [otaName, setOtaName] = useState(reservation.ota_name ?? "");
  const [guaranteeType, setGuaranteeType] = useState(reservation.guarantee_type);
  const [adults, setAdults] = useState(String(reservation.adults));
  const [children, setChildren] = useState(String(reservation.children));
  const [notes, setNotes] = useState(reservation.notes ?? "");
  const [reason, setReason] = useState("");
  const [guestName, setGuestName] = useState(guest.full_name);
  const [guestPhone, setGuestPhone] = useState(guest.phone ?? "");
  const [guestIdNumber, setGuestIdNumber] = useState(guest.id_number ?? "");
  const [guestAddress, setGuestAddress] = useState(guest.address ?? "");
  const [guestNationality, setGuestNationality] = useState(guest.nationality);
  const [idCardData, setIdCardData] = useState("");
  const [ktpNotice, setKtpNotice] = useState<string | null>(null);
  const [ktpEngine, setKtpEngine] = useState<KtpScanEngine | null>(null);

  useEffect(() => {
    if (!open) return;
    setCheckIn(reservation.check_in);
    setCheckOut(reservation.check_out);
    setRoomTypeId(reservation.room_type_id);
    setRoomId(reservation.room_id ?? "");
    setRatePlanId(reservation.rate_plan_id ?? "");
    setMealPlanCode(reservation.meal_plan_code);
    setBreakfastPax(String(reservation.breakfast_pax));
    setRoomRate(String(reservation.room_rate));
    setNightlyValues(
      Object.fromEntries(
        (reservation.nightly_rates ?? []).map((entry) => [entry.date, String(entry.rate)]),
      ),
    );
    setNightlyExpanded(false);
    setSegment(reservation.segment);
    setSource(reservation.source);
    setOtaName(reservation.ota_name ?? "");
    setGuaranteeType(reservation.guarantee_type);
    setAdults(String(reservation.adults));
    setChildren(String(reservation.children));
    setNotes(reservation.notes ?? "");
    setReason("");
    setGuestName(guest.full_name);
    setGuestPhone(guest.phone ?? "");
    setGuestIdNumber(guest.id_number ?? "");
    setGuestAddress(guest.address ?? "");
    setGuestNationality(guest.nationality);
    setIdCardData("");
    setKtpNotice(null);
  }, [open, reservation, guest]);

  // Active plans for new assignments, plus the historical plan already stored on
  // this reservation so an inactive plan never silently disappears.
  const ratePlanChoices = useMemo(
    () => eligibleRatePlans(ratePlans, roomTypeId, { keepPlanId: reservation.rate_plan_id }),
    [ratePlans, roomTypeId, reservation.rate_plan_id],
  );
  const mealPlanChoices = useMemo(
    () =>
      mealPlans.filter(
        (plan) => plan.is_active || plan.code === reservation.meal_plan_code,
      ),
    [mealPlans, reservation.meal_plan_code],
  );
  const selectedMealPlan = mealPlans.find((plan) => plan.code === mealPlanCode) ?? null;
  const includesBreakfast = Boolean(selectedMealPlan?.includes_breakfast);
  const selectedRoomType = roomTypes.find((type) => type.id === roomTypeId) ?? null;
  const breakfastPaxNumber = Math.max(0, Math.round(Number(breakfastPax) || 0));
  const breakfastOverCapacity = Boolean(
    includesBreakfast && selectedRoomType && breakfastPaxNumber > selectedRoomType.capacity,
  );
  const currentRoomNumber = rooms.find((room) => room.id === roomId)?.room_number ?? null;

  // Per-night pricing: any night still equal to the base rate follows the
  // "Tarif per Malam" field, so editing the base re-prices the untouched nights.
  // Nights Night Audit already closed keep their stored price and never move.
  const stayNights = nightsBetween(checkIn, checkOut);
  const nightDates = stayDates(checkIn, checkOut);
  const baseNightRate = Math.max(0, Math.round(Number(roomRate) || 0));
  const storedNightlyRates = parseNightlyRatesPayload(reservation.nightly_rates);
  const storedNightRate = (date: string) => {
    const stored = storedNightlyRates?.find((entry) => entry.date === date);
    return stored ? stored.rate : Number(reservation.room_rate);
  };
  const lockedNightList = lockedNightSet(
    nightDates,
    property.current_business_date,
    postedNightDates,
  );
  const lockedNightCount = nightDates.filter((date) => lockedNightList.has(date)).length;
  const allNightsLocked = nightDates.length > 0 && lockedNightCount === nightDates.length;
  // Locked nights of the stored stay window: the checkout cannot cut them off.
  const storedLockedNights = lockedNightDates(
    stayDates(reservation.check_in, reservation.check_out).slice(
      0,
      Math.max(1, reservation.nights),
    ),
    property.current_business_date,
    postedNightDates,
  );
  const lastStoredLockedNight = storedLockedNights[storedLockedNights.length - 1] ?? null;
  const minCheckOut =
    lastStoredLockedNight && addDays(lastStoredLockedNight, 1) > addDays(checkIn, 1)
      ? addDays(lastStoredLockedNight, 1)
      : addDays(checkIn, 1);

  const typedNightRates = nightDates.map((date) => {
    const typed = nightlyValues[date];
    return { date, rate: typed === undefined || typed === "" ? baseNightRate : Number(typed) || 0 };
  });
  const nightRates = nightDates.map((date, index) =>
    lockedNightList.has(date) ? { date, rate: storedNightRate(date) } : typedNightRates[index],
  );
  // The flat field conflicts once the per-night list is open or the typed nights
  // differ; a locked night that keeps its old price is not a conflict on its own.
  const perNightMode = nightlyExpanded || (stayNights > 1 && hasVaryingNightlyRates(typedNightRates));
  const editorValues: Record<string, string> = { ...nightlyValues };
  for (const date of nightDates) {
    if (lockedNightList.has(date)) editorValues[date] = String(storedNightRate(date));
  }
  const nightlyPricing = resolveNightlyPricing(nightRates, baseNightRate, stayNights);
  const rateChanged =
    Math.round(nightlyPricing.roomRate * 100) !== Math.round(Number(reservation.room_rate) * 100) ||
    nightlyRatesSignature(nightlyPricing.nightly) !== nightlyRatesSignature(storedNightlyRates);

  const availableRooms = useMemo(() => {
    if (!isConfirmed) return [];
    return rooms
      .filter(
        (room) =>
          room.room_type_id === roomTypeId &&
          (room.status !== "OUT_OF_ORDER" || room.id === reservation.room_id),
      )
      .filter(
        (room) =>
          room.id === reservation.room_id ||
          !reservationBlocks.some(
            (block) =>
              block.roomId === room.id && block.checkIn < checkOut && block.checkOut > checkIn,
          ),
      )
      .sort((a, b) => a.room_number.localeCompare(b.room_number, "id", { numeric: true }));
  }, [rooms, roomTypeId, reservation.room_id, reservationBlocks, checkIn, checkOut, isConfirmed]);

  const changeRoomType = (value: string) => {
    setRoomTypeId(value);
    const current = rooms.find((room) => room.id === roomId);
    if (current && current.room_type_id !== value) setRoomId("");
    const plan = ratePlans.find((item) => item.id === ratePlanId) ?? null;
    if (plan && plan.room_type_id && plan.room_type_id !== value) {
      setRatePlanId("");
      return;
    }
    const nextType = roomTypes.find((type) => type.id === value) ?? null;
    if (plan && nextType) {
      setRoomRate(String(applyRatePlanModifier(nextType.base_rate, plan)));
    }
  };

  const changeRatePlan = (value: string) => {
    setRatePlanId(value);
    const plan = ratePlans.find((item) => item.id === value) ?? null;
    if (!plan) return;
    // Offer the recalculated rate; the field stays editable and a changed rate
    // still requires the optional override reason below.
    setRoomRate(String(applyRatePlanModifier(selectedRoomType?.base_rate ?? 0, plan)));
    const suggested = ratePlanSegment(plan, activeSegments);
    if (suggested) setSegment(suggested);
  };

  const changeSource = (nextSource: BookingSource) => {
    setSource(nextSource);
    if (nextSource === "OTA") {
      if (activeSegments.includes("OTA")) setSegment("OTA");
      return;
    }
    setOtaName("");
  };

  const changeMealPlan = (value: string) => {
    setMealPlanCode(value);
    const plan = mealPlans.find((item) => item.code === value);
    if (!plan?.includes_breakfast) setBreakfastPax("0");
    else if (Number(breakfastPax) === 0) setBreakfastPax(adults);
  };

  const applyKtpScan = async (outcome: KtpScanOutcome) => {
    // The photo stays in React state only; it is uploaded when the form is saved.
    setIdCardData(outcome.imageBase64);
    if (outcome.fullName) setGuestName(outcome.fullName);
    if (outcome.idNumber) setGuestIdNumber(outcome.idNumber);
    if (outcome.address) setGuestAddress(outcome.address);
    const nationalityCode = toNationalityCode(outcome.nationality);
    if (nationalityCode) setGuestNationality(nationalityCode);
    setKtpEngine(outcome.engine);
    setKtpNotice(null);

    // Guard against duplicates: warn when the NIK already belongs to another guest.
    if (outcome.idNumber) {
      const scanned = outcome.idNumber.replace(/\s/g, "");
      const candidates = await searchGuests(outcome.idNumber);
      const duplicate = candidates.find(
        (candidate) =>
          candidate.id !== guest.id &&
          (candidate.id_number ?? "").replace(/\s/g, "") === scanned,
      );
      if (duplicate) {
        setKtpNotice(
          `NIK ini sudah terdaftar pada tamu lain: ${duplicate.full_name}. Periksa kembali agar tidak terjadi duplikat.`,
        );
      }
    }
  };

  const clearKtpScan = () => {
    setIdCardData("");
    setKtpNotice(null);
    setKtpEngine(null);
  };

  if (isClosed) {
    return (
      <BottomSheet
        open={open}
        onClose={onClose}
        title="Edit Reservasi"
        subtitle="Reservasi ditutup — hanya catatan yang dapat diubah."
      >
        <ActionForm action={updateReservation} submitLabel="Simpan Catatan" pendingLabel="Menyimpan…" onSuccess={onClose}>
          <input type="hidden" name="reservationId" value={reservation.id} />
          <input type="hidden" name="notes" value={notes} />
          <p className="rounded-lg bg-surface-container-high px-3 py-2 text-body-sm text-on-surface-variant">
            Status <strong>{reservation.status.replaceAll("_", " ")}</strong>: jadwal dan keuangan terkunci.
            Hanya catatan operasional yang dapat diperbarui.
          </p>
          <Field label="Catatan Reservasi">
            <textarea
              className={inputClass}
              rows={4}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Catatan operasional…"
            />
          </Field>
          <Field label="Alasan Perubahan (opsional)">
            <input
              className={inputClass}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Opsional untuk catatan"
            />
          </Field>
        </ActionForm>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Edit Reservasi"
      subtitle={
        isConfirmed
          ? "Status Confirmed — jadwal, kamar, tarif, dan tamu dapat diubah."
          : "Status In-House — check-in & kamar terkunci."
      }
    >
      <ActionForm action={updateReservation} submitLabel="Simpan Perubahan" pendingLabel="Menyimpan…" onSuccess={onClose}>
        <input type="hidden" name="reservationId" value={reservation.id} />
        <input type="hidden" name="idCardData" value={idCardData} />
        <input
          type="hidden"
          name="nightlyRates"
          value={nightRates.length > 0 ? JSON.stringify(nightRates) : ""}
        />

        {lockedNightCount > 0 ? (
          <div className="flex items-start gap-2 rounded-lg bg-surface-container-low px-3 py-2 text-body-sm text-on-surface-variant">
            <Lock className="mt-0.5 h-4 w-4 flex-shrink-0 text-outline" />
            <span>
              <strong>{lockedNightCount} malam terkunci</strong> — sudah di-posting Night Audit atau
              masuk tanggal buku yang ditutup. Tarif malam tersebut tidak berubah; hanya tanggal buku
              berjalan dan malam berikutnya yang dapat diubah.
            </span>
          </div>
        ) : null}

        {isInHouse ? (
          <div className="flex items-start gap-2 rounded-lg bg-surface-container-low px-3 py-2 text-body-sm text-on-surface-variant">
            <Lock className="mt-0.5 h-4 w-4 flex-shrink-0 text-outline" />
            <span>
              Check-in <strong>{formatDate(reservation.check_in)}</strong> dan kamar{" "}
              <strong>{reservation.room_id ? "terkunci" : "belum ditentukan"}</strong> tidak dapat diubah
              di sini. Gunakan tombol Pindah Kamar untuk memindahkan tamu.
            </span>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          {isConfirmed ? (
            <Field label="Check-in">
              <input
                type="date"
                className={inputClass}
                name="checkIn"
                value={checkIn}
                onChange={(event) => setCheckIn(event.target.value)}
                required
              />
            </Field>
          ) : (
            <Field label="Check-in (terkunci)">
              <input type="date" className={inputClass} value={checkIn} disabled />
            </Field>
          )}
          <Field label="Check-out">
            <input
              type="date"
              className={inputClass}
              name="checkOut"
              value={checkOut}
              min={minCheckOut}
              onChange={(event) => setCheckOut(event.target.value)}
              required
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {isConfirmed ? (
            <Field label="Kategori Kamar">
              <select
                className={inputClass}
                name="roomTypeId"
                value={roomTypeId}
                onChange={(event) => changeRoomType(event.target.value)}
              >
                {roomTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name} · {formatIDR(type.base_rate)}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label="Kategori Kamar (terkunci)">
              <input className={inputClass} value={selectedRoomType?.name ?? "—"} disabled />
            </Field>
          )}

          {isConfirmed ? (
            <Field label="Nomor Kamar">
              <select
                className={inputClass}
                name="roomId"
                value={roomId}
                onChange={(event) => setRoomId(event.target.value)}
              >
                <option value="">Belum Ditentukan / Unassigned</option>
                {availableRooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.room_number}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label="Nomor Kamar (terkunci)">
              <input className={inputClass} value={currentRoomNumber ?? "Belum ditentukan"} disabled />
            </Field>
          )}
        </div>

        {isInHouse ? (
          <button
            type="button"
            onClick={onOpenMove}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-surface-container text-label-md text-on-surface transition hover:bg-surface-container-high"
          >
            <ArrowLeftRight className="h-[18px] w-[18px] text-secondary" strokeWidth={1.9} />
            Pindah Kamar
          </button>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Dewasa">
            <input
              type="number"
              className={inputClass}
              name="adults"
              min={1}
              step={1}
              value={adults}
              onChange={(event) => setAdults(event.target.value)}
            />
          </Field>
          <Field label="Anak">
            <input
              type="number"
              className={inputClass}
              name="children"
              min={0}
              step={1}
              value={children}
              onChange={(event) => setChildren(event.target.value)}
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Meal Plan">
            <select
              className={inputClass}
              name="mealPlanCode"
              value={mealPlanCode}
              onChange={(event) => changeMealPlan(event.target.value)}
            >
              {mealPlanChoices.map((plan) => (
                <option key={plan.code} value={plan.code}>
                  {plan.code} · {plan.name}
                  {plan.is_active ? "" : " (nonaktif)"}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Breakfast Pax">
            <input
              type="number"
              className={inputClass}
              name="breakfastPax"
              min={0}
              step={1}
              value={breakfastPax}
              onChange={(event) => setBreakfastPax(event.target.value)}
              disabled={!includesBreakfast}
            />
          </Field>
        </div>

        {breakfastOverCapacity ? (
          <p className="rounded-lg bg-tertiary-fixed/60 px-3 py-2 text-body-sm text-on-tertiary-fixed">
            Perhatian: {breakfastPaxNumber} pax sarapan melebihi kapasitas kategori{" "}
            {selectedRoomType?.name} ({selectedRoomType?.capacity} pax). Nilai tetap disimpan — pastikan
            operasional F&B mengetahui tambahan ini.
          </p>
        ) : null}

        <Field
          label="Rate Plan"
          hint="Mengubah rate plan menawarkan tarif hasil modifier; tetap bisa diubah manual."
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
                {plan.code} · {plan.name}
                {plan.is_active ? "" : " (nonaktif)"}
              </option>
            ))}
          </select>
        </Field>

        {allNightsLocked ? (
          <div>
            <span className={labelClass}>Tarif per Malam (terkunci)</span>
            <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl border border-surface-container bg-surface-container px-3 py-2">
              <span className="flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
                <Lock className="h-4 w-4 text-outline" strokeWidth={1.9} />
                Tarif Terkunci
              </span>
              <span className="tnum text-label-md text-on-surface-variant">
                {formatIDR(nightlyPricing.roomRate)}/malam
              </span>
            </div>
            <p className="mt-1 text-label-sm text-outline">
              Semua malam reservasi ini sudah di-posting Night Audit. Gunakan Void / Rebate di folio
              bila tarif harus dikoreksi.
            </p>
            <input type="hidden" name="roomRate" value={String(nightlyPricing.roomRate)} />
          </div>
        ) : perNightMode ? (
          <div>
            <span className={labelClass}>Tarif per Malam</span>
            <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl border border-primary/30 bg-primary-soft/40 px-3 py-2">
              <span className="flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
                <SlidersHorizontal className="h-4 w-4 text-primary" strokeWidth={1.9} />
                Tarif Kustom per Malam
              </span>
              <span className="tnum text-label-md text-on-surface-variant">
                Rata-rata {formatIDR(nightlyPricing.roomRate)}/malam • {stayNights} malam
              </span>
            </div>
            <p className="mt-1 text-label-sm text-outline">
              Ubah harga di daftar Malam 1, Malam 2, … di bawah. Tekan
              <strong> Samakan semua malam</strong> untuk kembali ke satu tarif.
            </p>
            <input type="hidden" name="roomRate" value={String(nightlyPricing.roomRate)} />
          </div>
        ) : (
          <Field label="Tarif per Malam (Rp)" hint={`Tarif saat ini ${formatIDR(reservation.room_rate)}.`}>
            <input
              className={inputClass}
              inputMode="numeric"
              name="roomRate"
              value={roomRate}
              onChange={(event) => setRoomRate(event.target.value.replace(/[^\d]/g, ""))}
              required
            />
          </Field>
        )}

        <NightlyRateEditor
          dates={nightDates}
          values={editorValues}
          baseRate={baseNightRate}
          total={nightlyPricing.roomGross}
          varying={nightlyPricing.varies}
          lockedDates={[...lockedNightList]}
          expanded={nightlyExpanded}
          onExpandedChange={setNightlyExpanded}
          onChange={(date, value) => {
            if (lockedNightList.has(date)) return;
            setNightlyValues((current) => ({ ...current, [date]: value }));
          }}
          onReset={() => {
            // "Samakan semua malam" never touches a posted night.
            setNightlyValues(
              Object.fromEntries(
                nightDates
                  .filter((date) => lockedNightList.has(date))
                  .map((date) => [date, String(storedNightRate(date))]),
              ),
            );
          }}
        />

        {rateChanged ? (
          <p className="rounded-lg bg-error-container px-3 py-2 text-body-sm text-on-error-container">
            Tarif berubah — Alasan Perubahan Tarif wajib diisi dan akan dicatat sebagai RATE_OVERRIDE.
          </p>
        ) : null}

        <Field label={`Alasan Perubahan Tarif${rateChanged ? " (wajib)" : " (opsional)"}`}>
          <textarea
            className={inputClass}
            name="reason"
            rows={2}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Contoh: kompensasi komplain, upgrade berbayar, koreksi tarif…"
            required={rateChanged}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Segmen">
            <select
              className={inputClass}
              name="segment"
              value={segment}
              onChange={(event) => setSegment(event.target.value as GuestSegment)}
            >
              {segments.map((item) => (
                <option key={item} value={item}>
                  {segmentLabel(item)}
                </option>
              ))}
            </select>
          </Field>
          {isConfirmed ? (
            <Field label="Jaminan">
              <select
                className={inputClass}
                name="guaranteeType"
                value={guaranteeType}
                onChange={(event) =>
                  setGuaranteeType(event.target.value as FolioData["reservation"]["guarantee_type"])
                }
              >
                <option value="GUARANTEED">Guaranteed</option>
                <option value="SIX_PM_RELEASE">6 PM Release</option>
                <option value="TENTATIVE">Tentative</option>
              </select>
            </Field>
          ) : null}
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
              placeholder="Traveloka, Agoda, Booking.com…"
              list="edit-ota-name-options"
            />
            <datalist id="edit-ota-name-options">
              {OTA_PRESETS.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </Field>
        ) : null}

        <Field label="Catatan Reservasi">
          <textarea
            className={inputClass}
            name="notes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Permintaan khusus, catatan operasional…"
          />
        </Field>

        <div className="rounded-xl bg-surface-container-low p-3">
          <p className="mb-2 flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
            <UserCog className="h-4 w-4 text-primary" strokeWidth={1.9} /> Profil Tamu
          </p>
          <div className="mb-3">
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
          <div className="space-y-3">
            <Field label="Nama Lengkap">
              <input
                className={inputClass}
                name="guestName"
                value={guestName}
                onChange={(event) => setGuestName(event.target.value)}
                required
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Telepon">
                <input
                  className={inputClass}
                  name="guestPhone"
                  value={guestPhone}
                  onChange={(event) => setGuestPhone(event.target.value)}
                  placeholder="+62…"
                />
              </Field>
              <Field label="KTP / Passport">
                <input
                  className={inputClass}
                  name="guestIdNumber"
                  value={guestIdNumber}
                  onChange={(event) => setGuestIdNumber(event.target.value)}
                  placeholder="Nomor identitas"
                />
              </Field>
            </div>
            <Field label="Alamat" hint="Opsional — terisi otomatis dari e-KTP, tetap bisa diedit.">
              <textarea
                className={inputClass}
                name="guestAddress"
                rows={2}
                value={guestAddress}
                onChange={(event) => setGuestAddress(event.target.value)}
                placeholder="Jl. Kaliurang Km. 5 No. 12, Sleman, Yogyakarta"
              />
            </Field>
            <Field label="Kewarganegaraan" hint="Kode ISO alpha-3, contoh INA / SGP / MYS.">
              <input
                className={inputClass}
                name="guestNationality"
                value={guestNationality}
                maxLength={3}
                onChange={(event) => setGuestNationality(event.target.value.toUpperCase())}
              />
            </Field>
          </div>
        </div>
      </ActionForm>
    </BottomSheet>
  );
}
