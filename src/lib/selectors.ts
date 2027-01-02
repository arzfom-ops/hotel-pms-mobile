import { addDays, detectShiftType, eachDate, formatIDR, formatNumber, localDateOf, nightsBetween, todayInTz } from "./format";
import { sum, taxBreakdown } from "./charges";
import { balanceDueOf, chargesTotalOfRows, creditTotals as creditTotalsOf, type CreditTotals } from "./folio";
import { formatBookingSource } from "./booking-sources";
import { segmentLabel } from "./segments";
import { buildShiftCashReference } from "./shift";
import { nightAuditModeOf } from "./timezones";
import type {
  DashboardData,
  Dataset,
  FinanceData,
  FolioData,
  FolioTimelineEntry,
  FolioWindow,
  FolioWindowSummary,
  Guest,
  GuestSegment,
  HousekeepingReadinessRow,
  HousekeepingStaffRow,
  HousekeepingSummary,
  MoveTargetRoom,
  NightAuditChecklist,
  Payment,
  PreAuditReservation,
  ReportData,
  ReportModule,
  Reservation,
  ReservationCard,
  Room,
  RoomWithType,
  RoomsData,
  SegmentSummaryRow,
  SettingsData,
} from "./types";

const round2 = (value: number) => Math.round(value * 100) / 100;

const taxConfig = (property: Dataset["property"]) => ({
  pb1Rate: property.pb1_rate,
  serviceChargeEnabled: property.service_charge_enabled,
  serviceChargeRate: property.service_charge_rate,
  taxMode: property.tax_mode,
});

export function guestOf(dataset: Dataset, guestId: string): Guest | undefined {
  return dataset.guests.find((guest) => guest.id === guestId);
}

export function roomOf(dataset: Dataset, roomId: string | null): Room | undefined {
  if (!roomId) return undefined;
  return dataset.rooms.find((room) => room.id === roomId);
}

export function chargesOf(dataset: Dataset, reservationId: string) {
  return dataset.charges.filter((charge) => charge.reservation_id === reservationId);
}

export function paymentsOf(dataset: Dataset, reservationId: string) {
  return dataset.payments.filter((payment) => payment.reservation_id === reservationId);
}

export function creditTotals(payments: Payment[]): CreditTotals {
  return creditTotalsOf(payments);
}

export function chargesTotalOf(dataset: Dataset, reservationId: string) {
  return chargesTotalOfRows(chargesOf(dataset, reservationId));
}

export function cardFor(dataset: Dataset, reservation: Reservation): ReservationCard {
  const guest = guestOf(dataset, reservation.guest_id);
  const room = roomOf(dataset, reservation.room_id);
  const roomType = dataset.roomTypes.find((type) => type.id === reservation.room_type_id);
  const chargesTotal = chargesTotalOf(dataset, reservation.id);
  const { credits, paymentsReceived, hasOtaCollect } = creditTotals(paymentsOf(dataset, reservation.id));

  return {
    id: reservation.id,
    code: reservation.code,
    guestName: guest?.full_name ?? "Guest",
    guestPhone: guest?.phone ?? null,
    guestIdNumber: guest?.id_number ?? null,
    source: reservation.source,
    otaName: reservation.ota_name,
    roomId: reservation.room_id,
    roomNumber: room?.room_number ?? "—",
    roomTypeName: roomType?.name ?? "—",
    checkIn: reservation.check_in,
    checkOut: reservation.check_out,
    nights: reservation.nights,
    guests: reservation.adults + reservation.children,
    totalAmount: chargesTotal,
    paidAmount: paymentsReceived,
    totalCredits: credits,
    balanceDue: balanceDueOf(chargesTotal, credits),
    status: reservation.status,
    guaranteeType: reservation.guarantee_type ?? "GUARANTEED",
    segment: reservation.segment ?? "WALK_IN",
    notes: reservation.notes,
    hasOtaCollect,
    ratePlanCode: reservation.rate_plan_code ?? null,
    mealPlanCode: reservation.meal_plan_code || "RO",
    breakfastPax: reservation.breakfast_pax ?? 0,
    totalRate: Number(reservation.total_amount ?? 0),
    signaturePath: reservation.signature_path ?? null,
    signedAt: reservation.signed_at ?? null,
  };
}

export interface DashboardFilters {
  arrivals: { date: string; upcoming: boolean };
  inHouse: { date: string };
  departures: { date: string };
}

export function defaultDashboardFilters(today: string): DashboardFilters {
  return {
    arrivals: { date: today, upcoming: false },
    inHouse: { date: today },
    departures: { date: today },
  };
}

export function buildDashboard(
  dataset: Dataset,
  today: string,
  filters: DashboardFilters = defaultDashboardFilters(today),
): DashboardData {
  const sellableRooms = dataset.rooms.filter((room) => room.status !== "OUT_OF_ORDER");
  // Same night-of-stay rule as Rooms → Forecast: a room is sold for date D only
  // when the stay covers that night. Departures (check_out === D) are excluded.
  const occupied = dataset.reservations.filter(
    (reservation) =>
      (reservation.status === "CONFIRMED" || reservation.status === "IN_HOUSE") &&
      reservation.check_in <= today &&
      reservation.check_out > today,
  ).length;

  const byCheckIn = (a: ReservationCard, b: ReservationCard) =>
    a.checkIn.localeCompare(b.checkIn) || a.guestName.localeCompare(b.guestName);
  const byCheckOut = (a: ReservationCard, b: ReservationCard) =>
    a.checkOut.localeCompare(b.checkOut) || a.guestName.localeCompare(b.guestName);

  // Arrivals keep overdue confirmed bookings on the desk's radar (`check_in <= date`)
  // so a no-show from yesterday is never silently forgotten.
  const arrivalCards = (date: string, upcoming: boolean) =>
    dataset.reservations
      .filter(
        (reservation) =>
          reservation.status === "CONFIRMED" &&
          (upcoming ? reservation.check_in >= date : reservation.check_in <= date),
      )
      .map((reservation) => cardFor(dataset, reservation))
      .sort(byCheckIn);

  const inHouseCards = (date: string) =>
    dataset.reservations
      .filter(
        (reservation) =>
          reservation.status === "IN_HOUSE" &&
          reservation.check_in <= date &&
          reservation.check_out > date,
      )
      .map((reservation) => cardFor(dataset, reservation))
      .sort(byCheckOut);

  const departureCards = (date: string) =>
    dataset.reservations
      .filter((reservation) => reservation.status === "IN_HOUSE" && reservation.check_out <= date)
      .map((reservation) => cardFor(dataset, reservation))
      .sort(byCheckOut);

  const tabs = {
    arrivals: {
      date: filters.arrivals.date,
      upcoming: filters.arrivals.upcoming,
      cards: arrivalCards(filters.arrivals.date, filters.arrivals.upcoming),
    },
    inHouse: { date: filters.inHouse.date, upcoming: false, cards: inHouseCards(filters.inHouse.date) },
    departures: {
      date: filters.departures.date,
      upcoming: false,
      cards: departureCards(filters.departures.date),
    },
  };

  const arrivals = arrivalCards(today, false);
  const inHouse = inHouseCards(today);
  const departures = departureCards(today);

  // Anti-overlap room filter source: every stay that still holds a room.
  const reservationBlocks = dataset.reservations
    .filter(
      (reservation) =>
        reservation.room_id !== null &&
        (reservation.status === "CONFIRMED" || reservation.status === "IN_HOUSE"),
    )
    .map((reservation) => ({
      reservationId: reservation.id,
      roomId: reservation.room_id as string,
      checkIn: reservation.check_in,
      checkOut: reservation.check_out,
    }));
  const dirtyRooms = dataset.rooms
    .filter((room) => room.status === "DIRTY" || room.status === "CLEANING")
    .map((room) => ({
      id: room.id,
      roomNumber: room.room_number,
      floor: room.floor,
      roomTypeName: dataset.roomTypes.find((type) => type.id === room.room_type_id)?.name ?? "—",
    }));
  const breakfastList = dataset.reservations
    .filter(
      (reservation) =>
        (reservation.status === "IN_HOUSE" || reservation.status === "CHECKED_OUT") &&
        reservation.breakfast_pax > 0 &&
        reservation.check_in < today &&
        reservation.check_out >= today,
    )
    .map((reservation) => ({
      id: reservation.id,
      roomNumber: roomOf(dataset, reservation.room_id)?.room_number ?? "—",
      guestName: guestOf(dataset, reservation.guest_id)?.full_name ?? "Guest",
      mealPlanCode: reservation.meal_plan_code || "RO",
      breakfastPax: reservation.breakfast_pax,
      status:
        reservation.status === "CHECKED_OUT"
          ? ("CHECKED_OUT" as const)
          : reservation.check_out === today
            ? ("DEPARTURE" as const)
            : ("IN_HOUSE" as const),
    }))
    .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true }));
  const breakfastPaxToday = breakfastList.reduce((total, row) => total + row.breakfastPax, 0);

  return {
    today,
    activeShift: dataset.shifts.find((shift) => shift.status === "OPEN") ?? null,
    property: dataset.property,
    marketSegments: dataset.marketSegments,
    staffName: dataset.currentStaff.full_name,
    roleName: dataset.roles.find((role) => role.id === dataset.currentStaff.role_id)?.name ?? "Staff",
    occupancy: {
      occupied,
      total: sellableRooms.length,
      rate: sellableRooms.length ? Math.round((occupied / sellableRooms.length) * 1000) / 10 : 0,
    },
    counts: {
      arrivals: arrivals.length,
      inHouse: inHouse.length,
      departures: departures.length,
      dirty: dirtyRooms.length,
    },
    arrivals,
    inHouse,
    departures,
    tabs,
    reservationBlocks,
    dirtyRooms,
    rooms: buildRoomRows(dataset, today),
    roomTypes: dataset.roomTypes,
    ratePlans: dataset.ratePlans.filter((plan) => plan.is_active),
    mealPlans: dataset.mealPlans.filter((plan) => plan.is_active),
    breakfastList,
    breakfastPaxToday,
  };
}

export function buildRoomRows(dataset: Dataset, today: string): RoomWithType[] {
  return dataset.rooms
    .map((room) => {
      const roomType = dataset.roomTypes.find((type) => type.id === room.room_type_id);
      const active = dataset.reservations.find(
        (reservation) =>
          reservation.room_id === room.id &&
          (reservation.status === "IN_HOUSE" ||
            (reservation.status === "CONFIRMED" && reservation.check_in <= today && reservation.check_out > today)),
      );
      const logs = dataset.housekeeping
        .filter((log) => log.room_id === room.id)
        .sort((a, b) => b.started_at.localeCompare(a.started_at));
      return {
        ...room,
        roomType: roomType ?? dataset.roomTypes[0],
        activeReservation: active ? cardFor(dataset, active) : null,
        lastCleanedAt: logs.find((log) => log.completed_at)?.completed_at ?? null,
        cleaningStartedAt: logs.find((log) => !log.completed_at)?.started_at ?? null,
      };
    })
    .sort((a, b) => a.floor - b.floor || a.room_number.localeCompare(b.room_number));
}

export function buildRoomsData(dataset: Dataset, today: string): RoomsData {
  const rooms = buildRoomRows(dataset, today);
  const counts = {
    CLEAN: 0,
    OCCUPIED: 0,
    DIRTY: 0,
    CLEANING: 0,
    OUT_OF_ORDER: 0,
  } as Record<Room["status"], number>;
  for (const room of rooms) counts[room.status] += 1;

  return {
    today,
    rooms,
    roomTypes: dataset.roomTypes,
    floors: [...new Set(rooms.map((room) => room.floor))].sort((a, b) => a - b),
    counts,
    forecastBlocks: dataset.reservations
      .filter(
        (reservation) =>
          (reservation.status === "CONFIRMED" || reservation.status === "IN_HOUSE") &&
          reservation.check_out > today,
      )
      .map((reservation) => ({
        roomTypeId: reservation.room_type_id,
        checkIn: reservation.check_in,
        checkOut: reservation.check_out,
      })),
  };
}

export function buildFolio(dataset: Dataset, reservationId: string): FolioData | null {
  const reservation = dataset.reservations.find((item) => item.id === reservationId);
  if (!reservation) return null;
  const guest = guestOf(dataset, reservation.guest_id);
  if (!guest) return null;
  const charges = chargesOf(dataset, reservation.id).sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  // Voided rows stay visible for the audit trail but never move a balance.
  const liveCharges = charges.filter((charge) => !charge.is_voided);
  const payments = paymentsOf(dataset, reservation.id).sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const chargesTotal = sum(liveCharges.map((charge) => charge.amount + charge.tax_amount));
  const roomCharges = sum(
    liveCharges.filter((charge) => charge.category === "ROOM").map((charge) => charge.amount),
  );
  const addOnCharges = sum(
    liveCharges.filter((charge) => charge.category !== "ROOM").map((charge) => charge.amount),
  );
  const taxTotal = sum(liveCharges.map((charge) => charge.tax_amount));
  const { depositLiability, paymentsReceived, credits, hasOtaCollect } = creditTotals(payments);

  const windowSummary = (window: FolioWindow): FolioWindowSummary => {
    const windowCharges = liveCharges.filter((charge) => charge.folio_window === window);
    const windowPayments = payments.filter((payment) => payment.folio_window === window);
    const windowChargesTotal = sum(windowCharges.map((charge) => charge.amount + charge.tax_amount));
    const windowCredits = creditTotals(windowPayments).credits;
    return {
      window,
      chargesTotal: windowChargesTotal,
      paymentsTotal: windowCredits,
      balanceDue: balanceDueOf(windowChargesTotal, windowCredits),
      chargeCount: windowCharges.length,
      paymentCount: windowPayments.length,
    };
  };

  const businessDate = dataset.property.current_business_date;
  const roomNightCharges = liveCharges.filter((charge) => charge.is_room_night_charge);

  const reservationBlocks = dataset.reservations
    .filter(
      (item) =>
        item.room_id !== null &&
        item.id !== reservation.id &&
        (item.status === "CONFIRMED" || item.status === "IN_HOUSE"),
    )
    .map((item) => ({
      reservationId: item.id,
      roomId: item.room_id as string,
      checkIn: item.check_in,
      checkOut: item.check_out,
    }));

  const moveTargets: MoveTargetRoom[] = dataset.rooms
    .filter((candidate) => candidate.status === "CLEAN" && candidate.id !== reservation.room_id)
    .filter(
      (candidate) =>
        !dataset.reservations.some(
          (item) =>
            item.id !== reservation.id &&
            item.room_id === candidate.id &&
            (item.status === "CONFIRMED" || item.status === "IN_HOUSE") &&
            item.check_in < reservation.check_out &&
            item.check_out > businessDate,
        ),
    )
    .map((candidate) => {
      const type = dataset.roomTypes.find((item) => item.id === candidate.room_type_id);
      return {
        id: candidate.id,
        roomNumber: candidate.room_number,
        roomTypeId: candidate.room_type_id,
        roomTypeName: type?.name ?? "—",
        baseRate: type?.base_rate ?? 0,
        floor: candidate.floor,
      };
    })
    .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, "id", { numeric: true }));

  const staffName = (staffId: string | null) =>
    dataset.staff.find((member) => member.id === staffId)?.full_name ?? "Sistem";

  const timeline: FolioTimelineEntry[] = [
    ...(dataset.roomMoves ?? [])
      .filter((move) => move.reservation_id === reservation.id)
      .map((move) => ({
        id: `move-${move.id}`,
        kind: "ROOM_MOVE" as const,
        actionType: "ROOM_MOVE" as const,
        changes: {},
        reason: move.reason,
        businessDate: move.business_date,
        createdAt: move.created_at,
        actorName: staffName(move.moved_by),
        oldRoomNumber: roomOf(dataset, move.from_room_id)?.room_number ?? "—",
        newRoomNumber: roomOf(dataset, move.to_room_id)?.room_number ?? "—",
        oldRoomStatus: move.old_room_status,
        rateAction: move.rate_action,
        oldRate: move.old_rate,
        newRate: move.new_rate,
      })),
    ...(dataset.changeLogs ?? [])
      .filter((log) => log.reservation_id === reservation.id)
      .map((log) => ({
        id: `log-${log.id}`,
        kind: "CHANGE" as const,
        actionType: log.action_type,
        changes: log.changes ?? {},
        reason: log.reason,
        businessDate: log.business_date,
        createdAt: log.created_at,
        actorName: staffName(log.changed_by),
      })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    reservation,
    guest,
    room: roomOf(dataset, reservation.room_id) ?? null,
    roomType:
      dataset.roomTypes.find((type) => type.id === reservation.room_type_id) ?? dataset.roomTypes[0],
    property: dataset.property,
    charges,
    payments,
    addonItems: dataset.addonItems.filter((item) => item.is_active),
    rooms: dataset.rooms,
    roomTypes: dataset.roomTypes,
    ratePlans: dataset.ratePlans,
    mealPlans: dataset.mealPlans,
    reservationBlocks,
    moveTargets,
    timeline,
    summary: {
      chargesTotal,
      roomCharges,
      addOnCharges,
      taxTotal,
      depositLiability,
      paymentsReceived,
      balanceDue: balanceDueOf(chargesTotal, credits),
      hasOtaCollect,
      otaReceivable:
        dataset.receivables.find((item) => item.reservation_id === reservation.id) ?? null,
      folioA: windowSummary("A"),
      folioB: windowSummary("B"),
    },
    postingDate: businessDate,
    verifiedShiftIds: dataset.shifts
      .filter((shift) => shift.status === "VERIFIED")
      .map((shift) => shift.id),
    roomNightChargeCount: roomNightCharges.length,
    hasNightChargeForBusinessDate: roomNightCharges.some(
      (charge) => charge.business_date === businessDate,
    ),
  };
}

function preAuditRow(dataset: Dataset, reservation: Reservation): PreAuditReservation {
  return {
    id: reservation.id,
    code: reservation.code,
    guestName: guestOf(dataset, reservation.guest_id)?.full_name ?? "Guest",
    roomNumber: roomOf(dataset, reservation.room_id)?.room_number ?? "—",
    roomTypeName:
      dataset.roomTypes.find((type) => type.id === reservation.room_type_id)?.name ?? "—",
    checkIn: reservation.check_in,
    checkOut: reservation.check_out,
    ratePerNight: Number(reservation.room_rate),
    notes: reservation.notes,
  };
}

export function buildNightAuditChecklist(
  dataset: Dataset,
  businessDate: string,
): NightAuditChecklist {
  const inHouse = dataset.reservations.filter((reservation) => reservation.status === "IN_HOUSE");
  const isComplimentary = (notes: string | null) =>
    Boolean(notes && /compliment|complimentary|free of charge|\bcomp\b/i.test(notes));

  return {
    pendingCheckOut: inHouse
      .filter((reservation) => reservation.check_out <= businessDate)
      .map((reservation) => preAuditRow(dataset, reservation))
      .sort((a, b) => a.checkOut.localeCompare(b.checkOut)),
    pendingArrival: dataset.reservations
      .filter(
        (reservation) => reservation.status === "CONFIRMED" && reservation.check_in <= businessDate,
      )
      .map((reservation) => preAuditRow(dataset, reservation))
      .sort((a, b) => a.checkIn.localeCompare(b.checkIn)),
    zeroRate: inHouse
      .filter(
        (reservation) =>
          Number(reservation.room_rate) === 0 && !isComplimentary(reservation.notes),
      )
      .map((reservation) => preAuditRow(dataset, reservation)),
    unassigned: dataset.reservations
      .filter(
        (reservation) =>
          reservation.status === "CONFIRMED" &&
          reservation.check_in === businessDate &&
          !reservation.room_id,
      )
      .map((reservation) => preAuditRow(dataset, reservation)),
  };
}

export function buildFinance(dataset: Dataset, permissions: string[]): FinanceData {
  const activeShift = dataset.shifts.find((shift) => shift.status === "OPEN") ?? null;
  const receivables = dataset.receivables
    .map((receivable) => {
      const reservation = dataset.reservations.find((item) => item.id === receivable.reservation_id);
      const guest = reservation ? guestOf(dataset, reservation.guest_id) : undefined;
      return {
        id: receivable.id,
        reservationId: receivable.reservation_id,
        reservationCode: reservation?.code ?? "—",
        guestName: guest?.full_name ?? "Guest",
        otaName: receivable.ota_name,
        amount: receivable.amount,
        status: receivable.status,
        bankReference: receivable.bank_reference,
        settledAt: receivable.settled_at,
        checkOut: reservation?.check_out ?? "",
      };
    })
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === "UNSETTLED" ? -1 : 1;
      return b.checkOut.localeCompare(a.checkOut);
    });

  const hangingBills = dataset.reservations
    .filter((reservation) => reservation.status === "CHECKED_OUT")
    .map((reservation) => {
      const chargesTotal = chargesTotalOf(dataset, reservation.id);
      const { credits } = creditTotals(paymentsOf(dataset, reservation.id));
      const balanceDue = balanceDueOf(chargesTotal, credits);
      if (balanceDue <= 0) return null;
      return {
        id: reservation.id,
        reservationId: reservation.id,
        reservationCode: reservation.code,
        guestName: guestOf(dataset, reservation.guest_id)?.full_name ?? "Guest",
        roomNumber: roomOf(dataset, reservation.room_id)?.room_number ?? "—",
        checkOut: reservation.check_out,
        balanceDue,
        forceCheckoutReason: reservation.force_checkout_reason,
        forceCheckedOutAt: reservation.force_checked_out_at,
        forceCheckedOutBy: reservation.force_checked_out_by,
      };
    })
    .filter((bill): bill is NonNullable<typeof bill> => bill !== null)
    .sort((a, b) => b.checkOut.localeCompare(a.checkOut));

  const businessDate = dataset.property.current_business_date;
  const isSystemOwner =
    dataset.roles.find((role) => role.id === dataset.currentStaff.role_id)?.is_system_owner ?? false;
  const activeShiftCashDrops = activeShift
    ? dataset.cashDrops
        .filter((drop) => drop.shift_id === activeShift.id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
    : [];
  const activeShiftCashReference = activeShift
    ? buildShiftCashReference(
        activeShift,
        dataset.payments.filter((payment) => payment.shift_id === activeShift.id),
        activeShiftCashDrops,
      )
    : null;

  return {
    activeShift,
    activeShiftCashReference,
    activeShiftPaymentCount: activeShiftCashReference?.paymentCount ?? 0,
    activeShiftCashDrops,
    activeShiftCashDropTotal: Math.round(
      activeShiftCashDrops.reduce((total, drop) => total + Number(drop.amount || 0), 0) * 100,
    ) / 100,
    shifts: [...dataset.shifts].sort((a, b) => b.opened_at.localeCompare(a.opened_at)),
    staffNames: Object.fromEntries(dataset.staff.map((member) => [member.id, member.full_name])),
    receivables,
    otaNames: [...new Set(receivables.map((item) => item.otaName))].sort(),
    hangingBills,
    permissions,
    propertyName: dataset.property.name,
    propertyTimezone: dataset.property.timezone,
    currentStaffName: dataset.currentStaff.full_name,
    autoShiftType: detectShiftType(dataset.property.timezone),
    currentBusinessDate: businessDate,
    wallClockDate: todayInTz(dataset.property.timezone),
    canNightAudit: permissions.includes("night_audit") || isSystemOwner,
    nightAuditMode: nightAuditModeOf(dataset.property.night_audit_mode),
    nightAudits: [...dataset.nightAudits].sort((a, b) =>
      b.business_date.localeCompare(a.business_date),
    ),
    preAudit: buildNightAuditChecklist(dataset, businessDate),
  };
}

export function buildSettings(dataset: Dataset): SettingsData {
  return {
    property: dataset.property,
    marketSegments: dataset.marketSegments,
    roles: dataset.roles.map((role) => ({
      ...role,
      staffCount: dataset.staff.filter((member) => member.role_id === role.id).length,
    })),
    roomTypes: dataset.roomTypes,
    rooms: dataset.rooms.map((room) => ({
      ...room,
      roomTypeName: dataset.roomTypes.find((type) => type.id === room.room_type_id)?.name ?? "—",
    })),
    ratePlans: dataset.ratePlans,
    mealPlans: dataset.mealPlans,
    addonItems: dataset.addonItems,
    staff: dataset.staff,
  };
}

const overlaps = (reservation: Reservation, from: string, to: string) =>
  reservation.status !== "CANCELLED" &&
  reservation.status !== "NO_SHOW" &&
  reservation.check_in < to &&
  reservation.check_out > from;

function nightsInRange(checkIn: string, checkOut: string, from: string, to: string) {
  const start = checkIn > from ? checkIn : from;
  const end = checkOut < to ? checkOut : to;
  if (end <= start) return 0;
  return nightsBetween(start, end);
}

function buildSegmentSummary(
  reservations: Reservation[],
  from: string,
  to: string,
  segments?: Dataset["marketSegments"],
): SegmentSummaryRow[] {
  const map = new Map<GuestSegment, { reservations: number; roomNights: number; revenue: number }>();
  for (const reservation of reservations) {
    const nights = nightsInRange(reservation.check_in, reservation.check_out, from, to);
    if (!nights) continue;
    const segment = reservation.segment ?? "WALK_IN";
    const entry = map.get(segment) ?? { reservations: 0, roomNights: 0, revenue: 0 };
    entry.reservations += 1;
    entry.roomNights += nights;
    entry.revenue += reservation.nights > 0 ? (reservation.total_amount * nights) / reservation.nights : 0;
    map.set(segment, entry);
  }
  const totalRevenue = sum([...map.values()].map((entry) => entry.revenue));
  return [...map.entries()]
    .sort((a, b) => b[1].revenue - a[1].revenue)
    .map(([segment, entry]) => ({
      segment,
      label: segmentLabel(segment, segments),
      reservations: entry.reservations,
      roomNights: entry.roomNights,
      revenue: Math.round(entry.revenue * 100) / 100,
      share: totalRevenue > 0 ? Math.round((entry.revenue / totalRevenue) * 1000) / 10 : 0,
    }));
}

const OOO_NOTE_PATTERN = /\b(ooo|out\s+of\s+order)\b/i;

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

/**
 * Operational housekeeping blocks (v1.10.4): staff productivity, room readiness
 * per floor/category, and the OOO incident list. Read-only over `housekeeping_logs`,
 * `rooms`, `room_types`, and `staff` — no migration, no new table.
 */
export function buildHousekeepingSummary(
  dataset: Dataset,
  from: string,
  to: string,
): HousekeepingSummary {
  const timezone = dataset.property.timezone;
  const logs = dataset.housekeeping.filter((log) => {
    const day = localDateOf(log.started_at, timezone);
    return day >= from && day <= to;
  });

  const staffMap = new Map<string, HousekeepingStaffRow>();
  for (const log of logs) {
    const key = log.staff_id ?? "unassigned";
    const row = staffMap.get(key) ?? {
      staffId: log.staff_id,
      staffName: dataset.staff.find((member) => member.id === log.staff_id)?.full_name ?? "Tanpa staf",
      roomsCleaned: 0,
      // housekeeping_logs stores no separate inspection action, so inspected stays 0.
      roomsInspected: 0,
      share: 0,
    };
    if (log.completed_at) row.roomsCleaned += 1;
    staffMap.set(key, row);
  }
  const cleanedTotal = sum([...staffMap.values()].map((row) => row.roomsCleaned));
  const staff = [...staffMap.values()]
    .map((row) => ({ ...row, share: percent(row.roomsCleaned, cleanedTotal) }))
    .sort((a, b) => b.roomsCleaned - a.roomsCleaned || a.staffName.localeCompare(b.staffName));

  const readinessOf = (groupOf: (room: Room) => { key: string; label: string; order: number }) => {
    const groups = new Map<string, HousekeepingReadinessRow & { order: number }>();
    for (const room of dataset.rooms) {
      const { key, label, order } = groupOf(room);
      const row = groups.get(key) ?? { key, label, order, total: 0, clean: 0, dirty: 0, ooo: 0, readyPct: 0 };
      row.total += 1;
      if (room.status === "CLEAN") row.clean += 1;
      else if (room.status === "DIRTY" || room.status === "CLEANING") row.dirty += 1;
      else if (room.status === "OUT_OF_ORDER") row.ooo += 1;
      groups.set(key, row);
    }
    return [...groups.values()]
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
      .map((row) => ({
        key: row.key,
        label: row.label,
        total: row.total,
        clean: row.clean,
        dirty: row.dirty,
        ooo: row.ooo,
        readyPct: percent(row.clean, row.total - row.ooo),
      }));
  };

  const oooLogs = logs.filter((log) => log.notes !== null && OOO_NOTE_PATTERN.test(log.notes));
  const oooRooms = new Map<string, Room>();
  for (const room of dataset.rooms) {
    if (room.status === "OUT_OF_ORDER") oooRooms.set(room.id, room);
  }
  for (const log of oooLogs) {
    const room = dataset.rooms.find((item) => item.id === log.room_id);
    if (room) oooRooms.set(room.id, room);
  }
  const ooo = [...oooRooms.values()]
    .map((room) => {
      const roomLogs = oooLogs
        .filter((log) => log.room_id === room.id)
        .sort((a, b) => b.started_at.localeCompare(a.started_at));
      const active = room.status === "OUT_OF_ORDER";
      return {
        roomId: room.id,
        roomNumber: room.room_number,
        roomTypeName: dataset.roomTypes.find((type) => type.id === room.room_type_id)?.name ?? "—",
        active,
        reason: roomLogs[0]?.notes ?? room.ooo_reason ?? room.notes ?? "—",
        frequency: roomLogs.length || (active ? 1 : 0),
      };
    })
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) ||
        b.frequency - a.frequency ||
        a.roomNumber.localeCompare(b.roomNumber, "id", { numeric: true }),
    );

  return {
    staff,
    readiness: {
      byFloor: readinessOf((room) => ({ key: `floor-${room.floor}`, label: `Lantai ${room.floor}`, order: room.floor })),
      byType: readinessOf((room) => {
        const index = dataset.roomTypes.findIndex((type) => type.id === room.room_type_id);
        return {
          key: `type-${room.room_type_id}`,
          label: dataset.roomTypes[index]?.name ?? "Tanpa Kategori",
          order: index === -1 ? dataset.roomTypes.length : index,
        };
      }),
    },
    ooo,
  };
}

export function buildReport(
  dataset: Dataset,
  module: ReportModule,
  from: string,
  to: string,
): ReportData {
  const days = eachDate(from, to).length;
  const timezone = dataset.property.timezone;
  const inRange = (iso: string) => iso.slice(0, 10) >= from && iso.slice(0, 10) <= to;
  const inLocalRange = (iso: string) => {
    const day = localDateOf(iso, timezone);
    return day >= from && day <= to;
  };
  // Ledger rows carry the hotel business date. Legacy rows without it fall
  // back to the property-timezone calendar date, never the UTC created_at day.
  const inBusinessRange = (row: { business_date: string | null; created_at: string }) => {
    const day = row.business_date ?? localDateOf(row.created_at, timezone);
    return day >= from && day <= to;
  };

  if (module === "occupancy") {
    const sellableRooms = dataset.rooms.filter((room) => room.status !== "OUT_OF_ORDER").length;
    const availableNights = sellableRooms * days;
    const reservations = dataset.reservations.filter((reservation) => overlaps(reservation, from, to));
    const soldNights = sum(
      reservations.map((reservation) => nightsInRange(reservation.check_in, reservation.check_out, from, to)),
    );
    const roomRevenueOf = (reservation: Reservation) => {
      const nights = nightsInRange(reservation.check_in, reservation.check_out, from, to);
      if (!nights || !reservation.nights) return 0;
      return (reservation.room_total * nights) / reservation.nights;
    };
    const roomRevenue = sum(reservations.map(roomRevenueOf));
    const occupancy = availableNights ? (soldNights / availableNights) * 100 : 0;
    const adr = soldNights ? roomRevenue / soldNights : 0;
    const revpar = availableNights ? roomRevenue / availableNights : 0;

    const trend = eachDate(from, to)
      .slice(-14)
      .map((day) => {
        const sold = sum(
          dataset.reservations
            .filter((reservation) => overlaps(reservation, day, addDays(day, 1)))
            .map((reservation) => nightsInRange(reservation.check_in, reservation.check_out, day, addDays(day, 1))),
        );
        return {
          label: day.slice(8),
          value: sellableRooms ? Math.round((sold / sellableRooms) * 1000) / 10 : 0,
        };
      });

    // "Komposisi Sumber Tamu" — OTA revenue is split per channel name, every
    // other source groups under its formatted label (never the raw key).
    const bySource = new Map<string, { reservations: number; nights: number; revenue: number }>();
    for (const reservation of reservations) {
      const key = formatBookingSource(reservation.source, reservation.ota_name);
      const entry = bySource.get(key) ?? { reservations: 0, nights: 0, revenue: 0 };
      entry.reservations += 1;
      entry.nights += nightsInRange(reservation.check_in, reservation.check_out, from, to);
      entry.revenue += roomRevenueOf(reservation);
      bySource.set(key, entry);
    }

    return {
      module,
      from,
      to,
      metrics: [
        { label: "Occupancy", value: `${formatNumber(occupancy, 1)}%` },
        { label: "ADR", value: formatIDR(adr) },
        { label: "RevPAR", value: formatIDR(revpar) },
        { label: "Room nights sold", value: formatNumber(soldNights) },
        { label: "Available room nights", value: formatNumber(availableNights) },
      ],
      tables: [
        {
          title: "Komposisi Sumber Tamu",
          columns: ["Sumber Booking", "Reservasi", "Room nights", "Revenue"],
          rows: [...bySource.entries()]
            .sort((a, b) => b[1].revenue - a[1].revenue)
            .map(([source, entry]) => [
              source,
              formatNumber(entry.reservations),
              formatNumber(entry.nights),
              formatIDR(entry.revenue),
            ]),
        },
        {
          title: "Reservation detail",
          columns: ["Code", "Guest", "Segment", "Rate Plan", "Sumber Booking", "Room", "Nights", "Total"],
          rows: reservations
            .slice(0, 40)
            .map((reservation) => [
              reservation.code,
              guestOf(dataset, reservation.guest_id)?.full_name ?? "Guest",
              segmentLabel(reservation.segment ?? "WALK_IN"),
              reservation.rate_plan_code ?? "—",
              formatBookingSource(reservation.source, reservation.ota_name),
              roomOf(dataset, reservation.room_id)?.room_number ?? "—",
              formatNumber(nightsInRange(reservation.check_in, reservation.check_out, from, to)),
              formatIDR(reservation.total_amount),
            ]),
        },
      ],
      trend,
      segmentSummary: buildSegmentSummary(reservations, from, to, dataset.marketSegments),
    };
  }

  if (module === "revenue") {
    const charges = dataset.charges.filter((charge) => !charge.is_voided && inBusinessRange(charge));
    const payments = dataset.payments.filter(inBusinessRange);
    const roomGross = sum(
      charges.filter((charge) => charge.category === "ROOM").map((charge) => charge.amount + charge.tax_amount),
    );
    const addOnGross = sum(
      charges.filter((charge) => charge.category !== "ROOM").map((charge) => charge.amount + charge.tax_amount),
    );
    const taxCollected = sum(charges.map((charge) => charge.tax_amount));

    const byCategory = new Map<string, number>();
    for (const charge of charges) {
      byCategory.set(
        charge.category,
        (byCategory.get(charge.category) ?? 0) + charge.amount + charge.tax_amount,
      );
    }
    const byMethod = new Map<string, number>();
    for (const payment of payments) {
      byMethod.set(payment.method, (byMethod.get(payment.method) ?? 0) + payment.amount);
    }

    // Package total already contains breakfast, so the Nett allocation is carved
    // out of total_amount instead of added on top.
    const stayReservations = dataset.reservations.filter(
      (reservation) =>
        inRange(reservation.check_in) &&
        reservation.status !== "CANCELLED" &&
        reservation.status !== "NO_SHOW",
    );
    const segmentReservations = dataset.reservations.filter((reservation) =>
      overlaps(reservation, from, to),
    );
    const packageRevenue = sum(stayReservations.map((reservation) => reservation.total_amount));
    const breakfastRevenue = sum(
      stayReservations.map((reservation) => reservation.breakfast_allocation ?? 0),
    );
    const roomPackageRevenue = sum(
      stayReservations.map(
        (reservation) => reservation.total_amount - (reservation.breakfast_allocation ?? 0),
      ),
    );

    // Rate plan breakdown keeps the commercial mix visible after the booking is
    // closed; rate_plan_code is the snapshot taken at reservation time.
    const byRatePlan = new Map<string, { reservations: number; package: number; breakfast: number }>();
    for (const reservation of stayReservations) {
      const key = reservation.rate_plan_code || "TANPA RATE PLAN";
      const entry = byRatePlan.get(key) ?? { reservations: 0, package: 0, breakfast: 0 };
      entry.reservations += 1;
      entry.package += Number(reservation.total_amount) || 0;
      entry.breakfast += Number(reservation.breakfast_allocation) || 0;
      byRatePlan.set(key, entry);
    }

    return {
      module,
      from,
      to,
      metrics: [
        {
          label: "Total Pendapatan Paket Kamar (Nett)",
          value: formatIDR(packageRevenue),
          hint: "Termasuk alokasi sarapan",
        },
        { label: "Alokasi Pendapatan Kamar (Nett)", value: formatIDR(roomPackageRevenue) },
        {
          label: "Alokasi Pendapatan Sarapan (Nett)",
          value: formatIDR(breakfastRevenue),
          hint: "Sudah termasuk PB1 & service",
        },
        { label: "Total revenue", value: formatIDR(roomGross + addOnGross) },
        { label: "Add-on revenue", value: formatIDR(addOnGross) },
        { label: "Tax & service", value: formatIDR(taxCollected) },
        { label: "Cashier collection", value: formatIDR(sum(payments.map((payment) => payment.amount))) },
      ],
      tables: [
        {
          title: "Revenue by category",
          columns: ["Category", "Gross"],
          rows: [...byCategory.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([category, value]) => [category.replaceAll("_", " "), formatIDR(value)]),
        },
        {
          title: "Revenue by rate plan",
          columns: ["Rate Plan", "Reservations", "Total Package (Nett)", "Alokasi Sarapan (Nett)"],
          rows: [...byRatePlan.entries()]
            .sort((a, b) => b[1].package - a[1].package)
            .map(([code, entry]) => [
              code,
              formatNumber(entry.reservations),
              formatIDR(entry.package),
              formatIDR(entry.breakfast),
            ]),
        },
        {
          title: "Room Revenue Breakdown",
          columns: [
            "Code",
            "Guest",
            "Segment",
            "Rate Plan",
            "Sumber Booking",
            "meal_plan_code",
            "breakfast_pax",
            "breakfast_allocation",
            "Room Allocation (Nett)",
            "Total Package (Nett)",
          ],
          rows: stayReservations.map((reservation) => [
            reservation.code,
            guestOf(dataset, reservation.guest_id)?.full_name ?? "Guest",
            segmentLabel(reservation.segment ?? "WALK_IN"),
            reservation.rate_plan_code ?? "—",
            formatBookingSource(reservation.source, reservation.ota_name),
            reservation.meal_plan_code || "RO",
            reservation.breakfast_pax ?? 0,
            formatIDR(reservation.breakfast_allocation ?? 0),
            formatIDR(reservation.total_amount - (reservation.breakfast_allocation ?? 0)),
            formatIDR(reservation.total_amount),
          ]),
        },
        {
          title: "Payments by method",
          columns: ["Method", "Amount"],
          rows: [...byMethod.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([method, value]) => [method.replaceAll("_", " "), formatIDR(value)]),
        },
        {
          title: "Shift handover history",
          columns: ["Opened", "Closed", "Expected", "Actual", "Variance", "Status"],
          rows: dataset.shifts
            .filter((shift) => {
              const day = shift.business_date ?? localDateOf(shift.opened_at, timezone);
              return day >= from && day <= to;
            })
            .map((shift) => [
              shift.opened_at.slice(0, 16).replace("T", " "),
              shift.closed_at ? shift.closed_at.slice(0, 16).replace("T", " ") : "—",
              shift.expected_cash === null ? "—" : formatIDR(shift.expected_cash),
              shift.actual_cash === null ? "—" : formatIDR(shift.actual_cash),
              shift.variance === null ? "—" : formatIDR(shift.variance),
              shift.status.replaceAll("_", " "),
            ]),
        },
      ],
      segmentSummary: buildSegmentSummary(segmentReservations, from, to),
    };
  }

  if (module === "receivables") {
    const rows = dataset.receivables.filter((receivable) => inLocalRange(receivable.created_at));
    const unsettled = rows.filter((receivable) => receivable.status === "UNSETTLED");
    const settled = rows.filter((receivable) => receivable.status === "SETTLED");

    return {
      module,
      from,
      to,
      metrics: [
        { label: "Unsettled", value: formatIDR(sum(unsettled.map((item) => item.amount))) },
        { label: "Settled", value: formatIDR(sum(settled.map((item) => item.amount))) },
        { label: "Open items", value: formatNumber(unsettled.length) },
        { label: "Settled items", value: formatNumber(settled.length) },
      ],
      tables: [
        {
          title: "OTA receivable ledger",
          columns: ["OTA", "Reservation", "Guest", "Segment", "Amount", "Status", "Bank ref"],
          rows: rows.map((receivable) => {
            const reservation = dataset.reservations.find((item) => item.id === receivable.reservation_id);
            return [
              receivable.ota_name,
              reservation?.code ?? "—",
              reservation ? guestOf(dataset, reservation.guest_id)?.full_name ?? "Guest" : "Guest",
              segmentLabel(reservation?.segment ?? "OTA"),
              formatIDR(receivable.amount),
              receivable.status,
              receivable.bank_reference ?? "—",
            ];
          }),
        },
      ],
      segmentSummary: buildSegmentSummary(
        dataset.reservations.filter((reservation) => overlaps(reservation, from, to)),
        from,
        to,
        dataset.marketSegments,
      ),
    };
  }

  if (module === "tax") {
    const charges = dataset.charges.filter((charge) => !charge.is_voided && inBusinessRange(charge));
    const config = taxConfig(dataset.property);
    // Stored tax_amount is authoritative: NETT add-ons are zero-rated and must
    // not be taxed again. Only legacy rows with a null tax_amount use the formula.
    const taxOf = (charge: Dataset["charges"][number]) => {
      if (charge.tax_amount === null || charge.tax_amount === undefined) {
        const formula = taxBreakdown(charge.amount, config);
        return {
          serviceCharge: formula.serviceCharge,
          pb1: formula.pb1,
          total: round2(formula.serviceCharge + formula.pb1),
        };
      }
      const total = round2(Number(charge.tax_amount));
      if (total === 0) return { serviceCharge: 0, pb1: 0, total: 0 };
      const formula = taxBreakdown(charge.amount, config);
      const formulaTotal = round2(formula.serviceCharge + formula.pb1);
      if (formulaTotal <= 0) return { serviceCharge: 0, pb1: total, total };
      const serviceCharge = round2((total * formula.serviceCharge) / formulaTotal);
      return { serviceCharge, pb1: round2(total - serviceCharge), total };
    };
    const serviceCharge = sum(charges.map((charge) => taxOf(charge).serviceCharge));
    const pb1 = sum(charges.map((charge) => taxOf(charge).pb1));
    const base = sum(charges.map((charge) => charge.amount));

    const byCategory = new Map<string, { base: number; tax: number }>();
    for (const charge of charges) {
      const tax = taxOf(charge);
      const entry = byCategory.get(charge.category) ?? { base: 0, tax: 0 };
      entry.base += charge.amount;
      entry.tax += tax.total;
      byCategory.set(charge.category, entry);
    }

    return {
      module,
      from,
      to,
      metrics: [
        { label: "Service charge", value: formatIDR(serviceCharge) },
        { label: `PB1 (${formatNumber(dataset.property.pb1_rate)}%)`, value: formatIDR(pb1) },
        { label: "Total tax", value: formatIDR(serviceCharge + pb1) },
        { label: "Taxable base", value: formatIDR(base) },
        { label: "Tax mode", value: dataset.property.tax_mode },
      ],
      tables: [
        {
          title: "Tax by category",
          columns: ["Category", "Base", "Service + PB1"],
          rows: [...byCategory.entries()]
            .sort((a, b) => b[1].base - a[1].base)
            .map(([category, entry]) => [
              category.replaceAll("_", " "),
              formatIDR(entry.base),
              formatIDR(entry.tax),
            ]),
        },
      ],
      segmentSummary: buildSegmentSummary(
        dataset.reservations.filter((reservation) => overlaps(reservation, from, to)),
        from,
        to,
        dataset.marketSegments,
      ),
    };
  }

  const logs = dataset.housekeeping.filter((log) => inLocalRange(log.started_at));
  const completed = logs.filter((log) => log.completed_at);
  const durations = completed.map((log) => log.duration_minutes ?? 0);
  const average = durations.length ? sum(durations) / durations.length : 0;

  const oooRooms = dataset.rooms.filter((room) => room.status === "OUT_OF_ORDER");

  return {
    module,
    from,
    to,
    metrics: [
      { label: "Rooms cleaned", value: formatNumber(completed.length) },
      { label: "Avg duration", value: `${formatNumber(average, 1)} min` },
      { label: "Open tasks", value: formatNumber(logs.filter((log) => !log.completed_at).length) },
      { label: "OOO rooms", value: formatNumber(oooRooms.length) },
    ],
    tables: [
      {
        title: "Cleaning log",
        columns: ["Room", "Staff", "Started", "Duration", "Notes"],
        rows: logs.map((log) => [
          roomOf(dataset, log.room_id)?.room_number ?? "—",
          dataset.staff.find((member) => member.id === log.staff_id)?.full_name ?? "—",
          log.started_at.slice(0, 16).replace("T", " "),
          log.duration_minutes === null ? "In progress" : `${log.duration_minutes} min`,
          log.notes ?? "—",
        ]),
      },
      {
        title: "Room notes",
        columns: ["Room", "Status", "Notes"],
        rows: dataset.rooms
          .filter((room) => room.status !== "OUT_OF_ORDER" && room.notes)
          .map((room) => [room.room_number, room.status, room.notes ?? "—"]),
      },
    ],
    // Market segment & net revenue are commercial reporting; housekeeping only
    // carries operational blocks (v1.10.4).
    housekeeping: buildHousekeepingSummary(dataset, from, to),
  };
}
