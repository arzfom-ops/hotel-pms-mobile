import { addDays, nightsBetween, todayInTz } from "./format";
import { computeChargesFromTotal, taxBreakdown } from "./charges";
import { alignNightlyRates, resolveNightlyPricing } from "./nightly";
import { fallbackMarketSegments } from "./segments";
import type {
  AddonItem,
  DailyAri,
  Dataset,
  FolioCharge,
  Guest,
  HousekeepingLog,
  MealPlan,
  NightAudit,
  OtaReceivable,
  Payment,
  Property,
  RatePlan,
  Reservation,
  ReservationChangeLog,
  Role,
  Room,
  RoomMove,
  RoomType,
  Shift,
  ShiftCashDrop,
  StaffMember,
} from "./types";

const PROPERTY_ID = "11111111-1111-4111-8111-111111111111";

const property: Property = {
  id: PROPERTY_ID,
  name: "Hotel Melina Nusantara",
  legal_name: "PT Melina Nusantara Hospitality",
  address: "Jl. Kaliurang Km. 5 No. 88, Sleman, Yogyakarta",
  city: "Yogyakarta",
  phone: "+62 274 881 234",
  email: "frontdesk@melinanusantara.id",
  timezone: "Asia/Jakarta",
  currency: "IDR",
  pb1_rate: 10,
  service_charge_enabled: true,
  service_charge_rate: 5,
  tax_mode: "EXCLUSIVE",
  cm_api_key: "demo-cm-api-key",
  current_business_date: todayInTz("Asia/Jakarta"),
  night_audit_mode: "MANUAL",
  active_segments: [
    "WALK_IN",
    "INDIVIDUAL",
    "CORPORATE",
    "GOVERNMENT",
    "OTA",
    "TRAVEL_AGENT",
    "VIP",
  ],
  default_segment: "WALK_IN",
  // null keeps the six built-in hospitality defaults visible in Demo Mode.
  house_rules: null,
  show_house_rules_on_confirmation: false,
  // Demo Mode never runs through the subscription gate (the layout skips
  // demo viewers) and has no expiry, so the seeded workspace stays usable.
  subscription_plan: "PRO",
  extra_rooms: 0,
  subscription_status: "ACTIVE",
  trial_ends_at: null,
  subscription_ends_at: null,
};

const roles: Role[] = [
  {
    id: "role-owner",
    property_id: PROPERTY_ID,
    name: "Owner",
    description: "Full access to every module. System role, cannot be deleted.",
    is_system_owner: true,
    permissions: [
      "today",
      "rooms",
      "finance",
      "reports",
      "settings",
      "fo.actions",
      "hk.actions",
      "finance.verify",
      "settings.manage",
      "reports.export",
      "night_audit",
    ],
  },
  {
    id: "role-fo",
    property_id: PROPERTY_ID,
    name: "Front Office",
    description: "Arrivals, departures, walk-in bookings and folio cashiering.",
    is_system_owner: false,
    permissions: [
      "today",
      "rooms",
      "finance",
      "reports",
      "fo.actions",
      "reports.export",
      "night_audit",
    ],
  },
  {
    id: "role-hk",
    property_id: PROPERTY_ID,
    name: "Housekeeping",
    description: "Room cleaning, OOO reporting and housekeeping history.",
    is_system_owner: false,
    permissions: ["today", "rooms", "hk.actions"],
  },
  {
    id: "role-fin",
    property_id: PROPERTY_ID,
    name: "Finance",
    description: "Shift handover verification, OTA receivables and financial reports.",
    is_system_owner: false,
    permissions: ["finance", "reports", "finance.verify", "reports.export", "night_audit"],
  },
  {
    id: "role-night",
    property_id: PROPERTY_ID,
    name: "Night Auditor",
    description: "Overnight front desk with blind cash count access.",
    is_system_owner: false,
    permissions: [
      "today",
      "rooms",
      "finance",
      "reports",
      "fo.actions",
      "reports.export",
      "night_audit",
    ],
  },
];

const staff: StaffMember[] = [
  {
    id: "staff-owner",
    property_id: PROPERTY_ID,
    role_id: "role-owner",
    full_name: "Rani Puspita",
    email: "rani@melinanusantara.id",
    is_active: true,
  },
  {
    id: "staff-fo",
    property_id: PROPERTY_ID,
    role_id: "role-fo",
    full_name: "Dewi Anggraini",
    email: "dewi@melinanusantara.id",
    is_active: true,
  },
  {
    id: "staff-hk",
    property_id: PROPERTY_ID,
    role_id: "role-hk",
    full_name: "Siti Aminah",
    email: "siti@melinanusantara.id",
    is_active: true,
  },
  {
    id: "staff-hk2",
    property_id: PROPERTY_ID,
    role_id: "role-hk",
    full_name: "Bambang Wibowo",
    email: "bambang@melinanusantara.id",
    is_active: true,
  },
];

const roomTypes: RoomType[] = [
  {
    id: "rt-std",
    property_id: PROPERTY_ID,
    name: "Standard",
    code: "STD",
    capacity: 2,
    base_rate: 350000,
    description: "Queen bed, 18 m², garden view",
  },
  {
    id: "rt-sup",
    property_id: PROPERTY_ID,
    name: "Superior",
    code: "SUP",
    capacity: 2,
    base_rate: 450000,
    description: "King bed, 22 m², pool view",
  },
  {
    id: "rt-dlx",
    property_id: PROPERTY_ID,
    name: "Deluxe",
    code: "DLX",
    capacity: 3,
    base_rate: 600000,
    description: "King bed + sofa, 26 m², balcony",
  },
];

const ratePlans: RatePlan[] = [
  {
    id: "rp-rack",
    property_id: PROPERTY_ID,
    room_type_id: null,
    name: "Rack Rate",
    code: "RACK",
    modifier_type: "PERCENT",
    modifier_value: 0,
    default_segment: null,
    is_active: true,
  },
  {
    id: "rp-walkin",
    property_id: PROPERTY_ID,
    room_type_id: null,
    name: "Walk-in Lobby",
    code: "WI",
    modifier_type: "PERCENT",
    modifier_value: -5,
    default_segment: "WALK_IN",
    is_active: true,
  },
  {
    id: "rp-corp",
    property_id: PROPERTY_ID,
    room_type_id: null,
    name: "Corporate",
    code: "CORP",
    modifier_type: "PERCENT",
    modifier_value: -12,
    default_segment: "CORPORATE",
    is_active: true,
  },
  {
    id: "rp-ota",
    property_id: PROPERTY_ID,
    room_type_id: null,
    name: "OTA Net Rate",
    code: "OTA",
    modifier_type: "AMOUNT",
    modifier_value: -25000,
    default_segment: "OTA",
    is_active: true,
  },
];

const mealPlans: MealPlan[] = [
  {
    id: "mp-ro",
    property_id: PROPERTY_ID,
    code: "RO",
    name: "Room Only",
    includes_breakfast: false,
    breakfast_rate_per_pax: 0,
    is_default: true,
    is_active: true,
  },
  {
    id: "mp-rb",
    property_id: PROPERTY_ID,
    code: "RB",
    name: "Room Breakfast",
    includes_breakfast: true,
    breakfast_rate_per_pax: 35000,
    is_default: false,
    is_active: true,
  },
];

const addonItems: AddonItem[] = [
  {
    id: "addon-extra-bed",
    property_id: PROPERTY_ID,
    name: "Extra Bed",
    category: "EXTRA_BED",
    unit_price: 150000,
    tax_behavior: "FOLLOW_PROPERTY",
    is_active: true,
    created_at: `${addDays(todayInTz(property.timezone), -30)}T02:00:00.000Z`,
    updated_at: `${addDays(todayInTz(property.timezone), -30)}T02:00:00.000Z`,
  },
  {
    id: "addon-late-checkout",
    property_id: PROPERTY_ID,
    name: "Late Check-Out",
    category: "OTHER",
    unit_price: 150000,
    tax_behavior: "FOLLOW_PROPERTY",
    is_active: true,
    created_at: `${addDays(todayInTz(property.timezone), -30)}T02:00:00.000Z`,
    updated_at: `${addDays(todayInTz(property.timezone), -30)}T02:00:00.000Z`,
  },
  {
    id: "addon-laundry",
    property_id: PROPERTY_ID,
    name: "Laundry",
    category: "LAUNDRY",
    unit_price: 25000,
    tax_behavior: "FOLLOW_PROPERTY",
    is_active: true,
    created_at: `${addDays(todayInTz(property.timezone), -30)}T02:00:00.000Z`,
    updated_at: `${addDays(todayInTz(property.timezone), -30)}T02:00:00.000Z`,
  },
  {
    id: "addon-air-mineral",
    property_id: PROPERTY_ID,
    name: "Air Mineral",
    category: "FNB",
    unit_price: 15000,
    tax_behavior: "NETT",
    is_active: true,
    created_at: `${addDays(todayInTz(property.timezone), -30)}T02:00:00.000Z`,
    updated_at: `${addDays(todayInTz(property.timezone), -30)}T02:00:00.000Z`,
  },
  {
    id: "addon-minibar",
    property_id: PROPERTY_ID,
    name: "Minibar",
    category: "FNB",
    unit_price: 35000,
    tax_behavior: "FOLLOW_PROPERTY",
    is_active: true,
    created_at: `${addDays(todayInTz(property.timezone), -30)}T02:00:00.000Z`,
    updated_at: `${addDays(todayInTz(property.timezone), -30)}T02:00:00.000Z`,
  },
];

function buildRooms(): Room[] {
  const rooms: Room[] = [];
  const config: [string, number, string][] = [
    ["rt-std", 1, "10"],
    ["rt-sup", 2, "20"],
    ["rt-dlx", 3, "30"],
  ];
  for (const [typeId, floor, prefix] of config) {
    for (let i = 1; i <= 8; i += 1) {
      rooms.push({
        id: `room-${prefix}${i}`,
        property_id: PROPERTY_ID,
        room_number: `${prefix}${i}`,
        floor,
        room_type_id: typeId,
        status: "CLEAN",
        notes: null,
        ooo_reason: null,
      });
    }
  }
  return rooms;
}

function guest(
  id: string,
  name: string,
  phone: string,
  email: string | null = null,
  extra: Partial<Guest> = {},
): Guest {
  return {
    id,
    property_id: PROPERTY_ID,
    title: extra.title ?? "Mr.",
    nationality: extra.nationality ?? "INA",
    full_name: name,
    phone,
    email,
    id_number: extra.id_number ?? null,
    address: extra.address ?? null,
    is_blacklisted: extra.is_blacklisted ?? false,
    blacklist_reason: extra.blacklist_reason ?? null,
    notes: extra.notes ?? null,
    id_card_path: extra.id_card_path ?? null,
  };
}

const guests: Guest[] = [
  guest("g-1", "Budi Santoso", "+628112345671", "budi.santoso@gmail.com", {
    address: "Jl. Kaliurang Km. 5 No. 12, Sleman, Yogyakarta",
  }),
  guest("g-2", "Siti Rahma", "+628112345672"),
  guest("g-3", "Andi Wijaya", "+628112345673", "andi.w@corp.co.id", {
    title: "Mr.",
    nationality: "SGP",
  }),
  guest("g-4", "Maya Kartika", "+628112345674", null, { title: "Mrs.", nationality: "INA" }),
  guest("g-5", "Rizky Pratama", "+628112345675"),
  guest("g-6", "Nadia Islami", "+628112345676"),
  guest("g-7", "Hendra Gunawan", "+628112345677"),
  guest("g-8", "Larasati Dewi", "+628112345678"),
  guest("g-9", "Yusuf Maulana", "+628112345679"),
  guest("g-10", "Putri Ayu", "+628112345680"),
  guest("g-11", "Fajar Nugroho", "+628112345681"),
  guest("g-12", "Intan Permata", "+628112345682"),
  guest("g-13", "Agus Salim", "+628112345683"),
  guest("g-14", "Tania Sari", "+628112345684"),
  guest("g-15", "Dimas Saputra", "+628112345685", null, {
    id_number: "3404123456780001",
    is_blacklisted: true,
    blacklist_reason: "Meninggalkan tagihan Rp 1.850.000 pada kunjungan sebelumnya.",
  }),
  guest("g-17", "Sari Wulandari", "+628112345686", null, {
    title: "Ms.",
    nationality: "INA",
  }),
  guest("g-16", "Budi Santoso", "+628119988771", "budi.s@gmail.com", {
    id_number: "3404123456780099",
    address: "Jl. Magelang Km. 7 No. 3, Sleman, Yogyakarta",
    notes: "Prefer high floor, allergic to feather pillows.",
  }),
];

interface Seed {
  id: string;
  code: string;
  guestId: string;
  roomId: string | null;
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
  source: Reservation["source"];
  otaName?: string;
  status: Reservation["status"];
  guaranteeType?: Reservation["guarantee_type"];
  segment?: Reservation["segment"];
  rate: number;
  /** Optional per-night prices, in order, when the stay is not flat-rated. */
  nightlyRates?: number[];
  adults?: number;
  notes?: string;
  checkedInAt?: string;
  deposit?: number;
  externalRef?: string;
  mealPlanCode?: string;
  /** Guest signed the registration card on this stay (repeater signature source). */
  signed?: boolean;
}

function reservationFromSeed(seed: Seed): Reservation {
  const nights = nightsBetween(seed.checkIn, seed.checkOut);
  const nightly = seed.nightlyRates?.length
    ? alignNightlyRates(
        seed.nightlyRates.slice(0, nights).map((rate, index) => ({
          date: addDays(seed.checkIn, index),
          rate,
        })),
        { checkIn: seed.checkIn, checkOut: seed.checkOut, nights, fallbackRate: seed.rate },
      )
    : [];
  const pricing = resolveNightlyPricing(nightly, seed.rate, nights);
  const charges = computeChargesFromTotal(pricing.roomGross, {
    pb1Rate: property.pb1_rate,
    serviceChargeEnabled: property.service_charge_enabled,
    serviceChargeRate: property.service_charge_rate,
    taxMode: property.tax_mode,
  });
  const adults = seed.adults ?? 2;
  const mealPlan =
    mealPlans.find((plan) => plan.code === (seed.mealPlanCode ?? (seed.status === "IN_HOUSE" ? "RB" : "RO"))) ??
    mealPlans[0];
  const breakfastPax = mealPlan.includes_breakfast ? adults : 0;
  const breakfastRatePerPax = mealPlan.includes_breakfast ? mealPlan.breakfast_rate_per_pax : 0;
  const breakfastAllocation = mealPlan.includes_breakfast
    ? Math.min(charges.total, Math.round(breakfastRatePerPax * adults * nights * 100) / 100)
    : 0;
  return {
    id: seed.id,
    property_id: PROPERTY_ID,
    code: seed.code,
    guest_id: seed.guestId,
    room_id: seed.roomId,
    room_type_id: seed.roomTypeId,
    rate_plan_id: seed.source === "OTA" ? "rp-ota" : seed.source === "WALK_IN" ? "rp-walkin" : "rp-rack",
    rate_plan_code: seed.source === "OTA" ? "OTA" : seed.source === "WALK_IN" ? "WI" : "RACK",
    meal_plan_id: mealPlan.id,
    meal_plan_code: mealPlan.code,
    breakfast_pax: breakfastPax,
    breakfast_rate_per_pax: breakfastRatePerPax,
    breakfast_allocation: breakfastAllocation,
    check_in: seed.checkIn,
    check_out: seed.checkOut,
    nights,
    adults,
    children: 0,
    source: seed.source,
    ota_name: seed.otaName ?? null,
    status: seed.status,
    guarantee_type: seed.guaranteeType ?? "GUARANTEED",
    segment: seed.segment ?? (seed.source === "OTA" ? "OTA" : "WALK_IN"),
    room_rate: pricing.roomRate,
    room_total: charges.roomTotal,
    nightly_rates: pricing.nightly,
    service_charge: charges.serviceCharge,
    pb1: charges.pb1,
    total_amount: charges.total,
    deposit_amount: seed.deposit ?? 0,
    notes: seed.notes ?? null,
    external_ref: seed.externalRef ?? null,
    checked_in_at: seed.checkedInAt ?? null,
    checked_out_at: null,
    force_checkout_reason: null,
    force_checked_out_by: null,
    force_checked_out_at: null,
    signature_path: seed.signed ? `guest-signatures/${PROPERTY_ID}/${seed.id}.png` : null,
    signed_at: seed.signed ? `${seed.checkIn}T08:35:00.000Z` : null,
    signature_reused_from: null,
    signature_verified_by: null,
    created_by: "staff-fo",
    created_at: `${addDays(seed.checkIn, -3)}T04:00:00.000Z`,
  };
}

export function createDemoDataset(): Dataset {
  const today = todayInTz(property.timezone);
  const rooms = buildRooms();

  const seeds: Seed[] = [
    // Arrivals today
    {
      id: "res-1",
      code: "BKG-TVL-88219",
      guestId: "g-1",
      roomId: "room-102",
      roomTypeId: "rt-std",
      checkIn: today,
      checkOut: addDays(today, 2),
      source: "OTA",
      otaName: "Traveloka",
      status: "CONFIRMED",
      rate: 350000,
      notes: "High floor requested, honeymoon cake.",
      externalRef: "TVL-88219",
    },
    {
      id: "res-2",
      code: "BKG-WI-0412",
      guestId: "g-2",
      roomId: "room-105",
      roomTypeId: "rt-std",
      checkIn: today,
      checkOut: addDays(today, 1),
      source: "WALK_IN",
      status: "CONFIRMED",
      guaranteeType: "SIX_PM_RELEASE",
      rate: 332500,
      adults: 1,
      notes: "Walk-in from lobby, asking for late check-out.",
    },
    {
      id: "res-3",
      code: "BKG-WA-0413",
      guestId: "g-3",
      roomId: "room-203",
      roomTypeId: "rt-sup",
      checkIn: today,
      checkOut: addDays(today, 3),
      source: "PHONE_WA",
      status: "CONFIRMED",
      segment: "CORPORATE",
      rate: 427500,
      // Weekday + weekend mix: exercises the v1.13 per-night rate editor and the
      // per-night breakdown on the guest bill.
      nightlyRates: [427500, 499000, 380000],
      notes: "Corporate rate, invoice to PT Sinar Abadi.",
    },
    {
      id: "res-4",
      code: "BKG-BKG-0414",
      guestId: "g-4",
      roomId: "room-303",
      roomTypeId: "rt-dlx",
      checkIn: today,
      checkOut: addDays(today, 2),
      source: "OTA",
      otaName: "Booking.com",
      status: "CONFIRMED",
      segment: "VIP",
      rate: 575000,
      externalRef: "BDC-7712034",
    },
    {
      id: "res-5",
      code: "BKG-SM-0415",
      guestId: "g-5",
      roomId: "room-106",
      roomTypeId: "rt-std",
      checkIn: today,
      checkOut: addDays(today, 1),
      source: "SOCIAL_MEDIA",
      status: "CONFIRMED",
      segment: "INDIVIDUAL",
      rate: 332500,
      adults: 1,
    },
    // In-house
    {
      id: "res-6",
      code: "BKG-TVL-88120",
      guestId: "g-6",
      roomId: "room-101",
      roomTypeId: "rt-std",
      checkIn: addDays(today, -2),
      checkOut: addDays(today, 1),
      source: "OTA",
      otaName: "Traveloka",
      status: "IN_HOUSE",
      rate: 350000,
      checkedInAt: `${addDays(today, -2)}T06:30:00.000Z`,
      externalRef: "TVL-88120",
    },
    {
      id: "res-7",
      code: "BKG-WA-0409",
      guestId: "g-7",
      roomId: "room-201",
      roomTypeId: "rt-sup",
      checkIn: addDays(today, -1),
      checkOut: addDays(today, 2),
      source: "PHONE_WA",
      status: "IN_HOUSE",
      segment: "GOVERNMENT",
      rate: 450000,
      checkedInAt: `${addDays(today, -1)}T08:15:00.000Z`,
      deposit: 500000,
    },
    {
      id: "res-8",
      code: "BKG-AIR-0408",
      guestId: "g-8",
      roomId: "room-202",
      roomTypeId: "rt-sup",
      checkIn: addDays(today, -3),
      checkOut: addDays(today, 1),
      source: "OTA",
      otaName: "Airbnb",
      status: "IN_HOUSE",
      segment: "TRAVEL_AGENT",
      rate: 430000,
      checkedInAt: `${addDays(today, -3)}T09:00:00.000Z`,
      externalRef: "ABB-33921",
    },
    {
      id: "res-9",
      code: "BKG-SL-0407",
      guestId: "g-9",
      roomId: "room-301",
      roomTypeId: "rt-dlx",
      checkIn: addDays(today, -1),
      checkOut: addDays(today, 1),
      source: "SALES",
      status: "IN_HOUSE",
      segment: "VIP",
      rate: 540000,
      checkedInAt: `${addDays(today, -1)}T10:20:00.000Z`,
    },
    {
      id: "res-10",
      code: "BKG-AGD-0406",
      guestId: "g-10",
      roomId: "room-302",
      roomTypeId: "rt-dlx",
      checkIn: addDays(today, -2),
      checkOut: addDays(today, 2),
      source: "OTA",
      otaName: "Agoda",
      status: "IN_HOUSE",
      rate: 585000,
      checkedInAt: `${addDays(today, -2)}T11:00:00.000Z`,
      externalRef: "AGD-55210",
    },
    {
      id: "res-11",
      code: "BKG-WB-0405",
      guestId: "g-11",
      roomId: "room-103",
      roomTypeId: "rt-std",
      checkIn: addDays(today, -1),
      checkOut: addDays(today, 2),
      source: "WEBSITE",
      status: "IN_HOUSE",
      rate: 350000,
      checkedInAt: `${addDays(today, -1)}T12:00:00.000Z`,
    },
    {
      id: "res-12",
      code: "BKG-TA-0404",
      guestId: "g-12",
      roomId: "room-205",
      roomTypeId: "rt-sup",
      checkIn: addDays(today, -1),
      checkOut: addDays(today, 3),
      source: "TRAVEL_AGENT",
      status: "IN_HOUSE",
      rate: 427500,
      checkedInAt: `${addDays(today, -1)}T13:30:00.000Z`,
    },
    {
      id: "res-13",
      code: "BKG-WA-0403",
      guestId: "g-13",
      roomId: "room-306",
      roomTypeId: "rt-dlx",
      checkIn: addDays(today, -2),
      checkOut: addDays(today, 2),
      source: "PHONE_WA",
      status: "IN_HOUSE",
      rate: 570000,
      checkedInAt: `${addDays(today, -2)}T15:00:00.000Z`,
    },
    // Departures today
    {
      id: "res-14",
      code: "BKG-TVL-88101",
      guestId: "g-14",
      roomId: "room-104",
      roomTypeId: "rt-std",
      checkIn: addDays(today, -2),
      checkOut: today,
      source: "OTA",
      otaName: "Traveloka",
      status: "IN_HOUSE",
      rate: 350000,
      checkedInAt: `${addDays(today, -2)}T07:45:00.000Z`,
      externalRef: "TVL-88101",
    },
    {
      id: "res-15",
      code: "BKG-WI-0401",
      guestId: "g-2",
      roomId: "room-204",
      roomTypeId: "rt-sup",
      checkIn: addDays(today, -3),
      checkOut: today,
      source: "WALK_IN",
      status: "IN_HOUSE",
      rate: 450000,
      checkedInAt: `${addDays(today, -3)}T08:20:00.000Z`,
      deposit: 300000,
      signed: true,
    },
    {
      id: "res-16",
      code: "BKG-BKG-0399",
      guestId: "g-6",
      roomId: "room-304",
      roomTypeId: "rt-dlx",
      checkIn: addDays(today, -4),
      checkOut: today,
      source: "OTA",
      otaName: "Booking.com",
      status: "IN_HOUSE",
      rate: 600000,
      checkedInAt: `${addDays(today, -4)}T06:10:00.000Z`,
      externalRef: "BDC-7711980",
    },
    // 6 PM Release no-show from yesterday: the desk can release the room.
    {
      id: "res-19",
      code: "BKG-WI-0397",
      guestId: "g-17",
      roomId: "room-206",
      roomTypeId: "rt-sup",
      checkIn: addDays(today, -1),
      checkOut: addDays(today, 1),
      source: "WALK_IN",
      status: "CONFIRMED",
      guaranteeType: "SIX_PM_RELEASE",
      rate: 427500,
      notes: "Tamu belum tiba sampai 18:00 — kamar dapat dirilis.",
    },
    // Advance booking without a physical room yet (Unassigned).
    {
      id: "res-18",
      code: "BKG-WA-0416",
      guestId: "g-16",
      roomId: null,
      roomTypeId: "rt-dlx",
      checkIn: addDays(today, 4),
      checkOut: addDays(today, 7),
      source: "PHONE_WA",
      status: "CONFIRMED",
      segment: "VIP",
      guaranteeType: "TENTATIVE",
      rate: 585000,
      notes: "Advance booking via WhatsApp — assign room closer to arrival.",
    },
    // Unpaid check-out left as Tagihan Gantung for Finance.
    {
      id: "res-17",
      code: "BKG-EM-0398",
      guestId: "g-15",
      roomId: "room-108",
      roomTypeId: "rt-std",
      checkIn: addDays(today, -3),
      checkOut: addDays(today, -1),
      source: "EMAIL",
      status: "CHECKED_OUT",
      rate: 350000,
      checkedInAt: `${addDays(today, -3)}T08:00:00.000Z`,
      notes: "Tamu meninggalkan kamar sebelum melunasi tagihan.",
    },
  ];

  const reservations = seeds.map(reservationFromSeed);

  const forced = reservations.find((reservation) => reservation.id === "res-17");
  if (forced) {
    forced.force_checkout_reason = "Tamu kabur sebelum pelunasan, disetujui Owner.";
    forced.force_checked_out_by = "staff-owner";
    forced.force_checked_out_at = `${addDays(today, -1)}T05:00:00.000Z`;
  }

  // Physical room status follows the live reservation state.
  const inHouseRoomIds = new Set(
    reservations.filter((r) => r.status === "IN_HOUSE").map((r) => r.room_id),
  );
  for (const room of rooms) {
    if (inHouseRoomIds.has(room.id)) room.status = "OCCUPIED";
  }
  const setRoom = (id: string, status: Room["status"], reason: string | null = null) => {
    const room = rooms.find((r) => r.id === id);
    if (room) {
      room.status = status;
      room.ooo_reason = reason;
    }
  };
  setRoom("room-107", "DIRTY");
  setRoom("room-108", "DIRTY");
  setRoom("room-206", "DIRTY");
  setRoom("room-305", "DIRTY");
  setRoom("room-207", "CLEANING");
  setRoom("room-308", "OUT_OF_ORDER", "AC compressor leak — technician scheduled 14:00");
  {
    const room = rooms.find((r) => r.id === "room-107");
    if (room) room.notes = "Bathroom drain slow";
  }

  const charges: FolioCharge[] = [];
  const payments: Payment[] = [];
  const receivables: OtaReceivable[] = [];
  let chargeSeq = 1;
  let paymentSeq = 1;

  for (const reservation of reservations) {
    // v1.3 posts room revenue night by night. A future CONFIRMED advance
    // booking therefore has no room charge yet, which also demos Pro-Forma.
    const isFutureAdvance =
      reservation.status === "CONFIRMED" && reservation.check_in > today;
    if (!isFutureAdvance) {
      charges.push({
        id: `chg-${chargeSeq++}`,
        property_id: PROPERTY_ID,
        reservation_id: reservation.id,
        category: "ROOM",
        description: `Room charge ${reservation.nights} night(s) — ${reservation.meal_plan_code}${
          reservation.breakfast_pax > 0 ? ` (${reservation.breakfast_pax} pax)` : ""
        }`,
        quantity: reservation.nights,
        unit_price: reservation.room_rate,
        amount: reservation.room_total,
        tax_amount: reservation.service_charge + reservation.pb1,
        folio_window: "A",
        business_date: reservation.check_in,
        is_room_night_charge: false,
        is_voided: false,
        voided_at: null,
        voided_by: null,
        void_reason: null,
        rebate_of_charge_id: null,
        is_rebate: false,
        created_at: `${reservation.check_in}T04:00:00.000Z`,
      });
    }

    if (reservation.source === "OTA") {
      payments.push({
        id: `pay-${paymentSeq++}`,
        property_id: PROPERTY_ID,
        reservation_id: reservation.id,
        shift_id: null,
        method: "OTA_COLLECT",
        amount: reservation.total_amount,
        reference: reservation.ota_name,
        notes: "Collected by channel — awaiting settlement",
        received_by: null,
        folio_window: "A",
        business_date: reservation.check_in,
        is_refund: false,
        created_at: `${reservation.check_in}T04:00:00.000Z`,
      });
      const settled = reservation.external_ref === "TVL-88101" || reservation.external_ref === "BDC-7711980";
      receivables.push({
        id: `rcv-${reservation.id}`,
        property_id: PROPERTY_ID,
        reservation_id: reservation.id,
        ota_name: reservation.ota_name ?? "OTA",
        amount: reservation.total_amount,
        status: settled ? "SETTLED" : "UNSETTLED",
        bank_reference: settled ? `BR-${reservation.external_ref}` : null,
        settled_at: settled ? `${today}T03:00:00.000Z` : null,
        created_at: `${reservation.check_in}T04:00:00.000Z`,
      });
    }

    if ((reservation.deposit_amount ?? 0) > 0) {
      payments.push({
        id: `pay-${paymentSeq++}`,
        property_id: PROPERTY_ID,
        reservation_id: reservation.id,
        shift_id: "shift-open",
        method: "DEPOSIT",
        amount: reservation.deposit_amount,
        reference: "Deposit at check-in",
        notes: null,
        received_by: "staff-owner",
        folio_window: "A",
        business_date: (reservation.checked_in_at ?? reservation.check_in).slice(0, 10),
        is_refund: false,
        created_at: `${(reservation.checked_in_at ?? reservation.check_in).slice(0, 10)}T05:00:00.000Z`,
      });
    }
  }

  // One settled cash payment inside the active shift (blind count source of truth).
  payments.push({
    id: `pay-${paymentSeq++}`,
    property_id: PROPERTY_ID,
    reservation_id: "res-15",
    shift_id: "shift-open",
    method: "CASH",
    amount: 1350000,
    reference: "Settlement room 204",
    notes: "Guest paid remaining balance in cash",
    received_by: "staff-owner",
    folio_window: "A",
    business_date: today,
    is_refund: false,
    created_at: `${today}T02:30:00.000Z`,
  });
  payments.push({
    id: `pay-${paymentSeq++}`,
    property_id: PROPERTY_ID,
    reservation_id: "res-11",
    shift_id: "shift-open",
    method: "QRIS",
    amount: 402500,
    reference: "QRIS-882031",
    notes: null,
    received_by: "staff-owner",
    folio_window: "A",
    business_date: today,
    is_refund: false,
    created_at: `${today}T03:10:00.000Z`,
  });

  // v1.15 cashier SOP demo rows: one mid-shift drop, one corporate City Ledger
  // settlement and one cash refund inside the active shift.
  payments.push({
    id: `pay-${paymentSeq++}`,
    property_id: PROPERTY_ID,
    reservation_id: "res-9",
    shift_id: "shift-open",
    method: "CITY_LEDGER",
    amount: 750000,
    reference: "PO-CORP-2291",
    notes: "Invoice perusahaan — ditagih Finance",
    received_by: "staff-owner",
    folio_window: "A",
    business_date: today,
    is_refund: false,
    created_at: `${today}T03:40:00.000Z`,
  });
  payments.push({
    id: `pay-${paymentSeq++}`,
    property_id: PROPERTY_ID,
    reservation_id: "res-11",
    shift_id: "shift-open",
    method: "CASH",
    amount: 100000,
    reference: "Kelebihan bayar dikembalikan",
    notes: "Refund tunai ke tamu",
    received_by: "staff-owner",
    folio_window: "A",
    business_date: today,
    is_refund: true,
    created_at: `${today}T04:05:00.000Z`,
  });

  const addOns: [string, FolioCharge["category"], string, number, number][] = [
    ["res-6", "MINIBAR", "Minibar — 2 sparkling water", 60000, 2],
    ["res-6", "FNB", "Room service dinner", 95000, 1],
    ["res-7", "LAUNDRY", "Express laundry 3 pcs", 75000, 1],
    ["res-9", "EXTRA_BED", "Extra bed", 150000, 1],
    ["res-10", "EARLY_CHECKOUT", "Early check-out fee", 200000, 1],
    ["res-13", "FNB", "Breakfast x2", 70000, 2],
  ];
  for (const [reservationId, category, description, unitPrice, quantity] of addOns) {
    const amount = unitPrice * quantity;
    const tax = taxBreakdown(amount, {
      pb1Rate: property.pb1_rate,
      serviceChargeEnabled: property.service_charge_enabled,
      serviceChargeRate: property.service_charge_rate,
      taxMode: property.tax_mode,
    });
    charges.push({
      id: `chg-${chargeSeq++}`,
      property_id: PROPERTY_ID,
      reservation_id: reservationId,
      category,
      description,
      quantity,
      unit_price: unitPrice,
      amount,
      tax_amount: tax.serviceCharge + tax.pb1,
      folio_window: category === "ROOM" ? "A" : "B",
      business_date: addDays(today, -1),
      is_room_night_charge: false,
      is_voided: false,
      voided_at: null,
      voided_by: null,
      void_reason: null,
      rebate_of_charge_id: null,
      is_rebate: false,
      created_at: `${addDays(today, -1)}T12:00:00.000Z`,
    });
  }

  // Same-day add-on so the split-bill move action is visible (not posting-locked).
  {
    const amount = 85000;
    const tax = taxBreakdown(amount, {
      pb1Rate: property.pb1_rate,
      serviceChargeEnabled: property.service_charge_enabled,
      serviceChargeRate: property.service_charge_rate,
      taxMode: property.tax_mode,
    });
    charges.push({
      id: `chg-${chargeSeq++}`,
      property_id: PROPERTY_ID,
      reservation_id: "res-6",
      category: "FNB",
      description: "Room service lunch (same day)",
      quantity: 1,
      unit_price: amount,
      amount,
      tax_amount: tax.serviceCharge + tax.pb1,
      folio_window: "B",
      business_date: today,
      is_room_night_charge: false,
      is_voided: false,
      voided_at: null,
      voided_by: null,
      void_reason: null,
      rebate_of_charge_id: null,
      is_rebate: false,
      created_at: `${today}T05:00:00.000Z`,
    });
  }

  // v1.14 Void & Rebate samples: a same-day charge voided by Finance, and a
  // rebate on a charge posted on a closed business date.
  {
    const voidedAmount = 120000;
    const voidedTax = taxBreakdown(voidedAmount, {
      pb1Rate: property.pb1_rate,
      serviceChargeEnabled: property.service_charge_enabled,
      serviceChargeRate: property.service_charge_rate,
      taxMode: property.tax_mode,
    });
    charges.push({
      id: `chg-${chargeSeq++}`,
      property_id: PROPERTY_ID,
      reservation_id: "res-6",
      category: "OTHER",
      description: "Broken glassware (voided)",
      quantity: 1,
      unit_price: voidedAmount,
      amount: voidedAmount,
      tax_amount: voidedTax.serviceCharge + voidedTax.pb1,
      folio_window: "A",
      business_date: today,
      is_room_night_charge: false,
      is_voided: true,
      voided_at: `${today}T06:10:00.000Z`,
      voided_by: "staff-owner",
      void_reason: "Salah input kamar — tagihan dipindah ke folio tamu lain.",
      rebate_of_charge_id: null,
      is_rebate: false,
      created_at: `${today}T05:45:00.000Z`,
    });

    const rebateAmount = 50000;
    const rebateTax = Math.round(
      (-1 * rebateAmount * (voidedTax.serviceCharge + voidedTax.pb1)) / voidedAmount * 100,
    ) / 100;
    charges.push({
      id: `chg-${chargeSeq++}`,
      property_id: PROPERTY_ID,
      reservation_id: "res-7",
      category: "LAUNDRY",
      description: "Rebate: Express laundry 3 pcs — goodwill tamu VIP",
      quantity: 1,
      unit_price: Math.round((-1 * rebateAmount - rebateTax) * 100) / 100,
      amount: Math.round((-1 * rebateAmount - rebateTax) * 100) / 100,
      tax_amount: rebateTax,
      folio_window: "B",
      business_date: today,
      is_room_night_charge: false,
      is_voided: false,
      voided_at: null,
      voided_by: null,
      void_reason: null,
      rebate_of_charge_id:
        charges.find((charge) => charge.reservation_id === "res-7" && charge.category === "LAUNDRY")
          ?.id ?? null,
      is_rebate: true,
      created_at: `${today}T06:20:00.000Z`,
    });
  }

  const cashDrops: ShiftCashDrop[] = [
    {
      id: "drop-1",
      property_id: PROPERTY_ID,
      shift_id: "shift-open",
      amount: 500000,
      envelope_number: "ENV-001",
      notes: "Setor brankas jam 10:00",
      dropped_by: "staff-owner",
      witness_name: "Supervisor FO",
      created_at: `${today}T03:00:00.000Z`,
    },
  ];

  const shifts: Shift[] = [
    {
      id: "shift-verified",
      property_id: PROPERTY_ID,
      opened_by: "staff-fo",
      opened_at: `${addDays(today, -2)}T00:00:00.000Z`,
      closed_at: `${addDays(today, -2)}T08:00:00.000Z`,
      opening_cash: 300000,
      expected_cash: 2750000,
      actual_cash: 2750000,
      variance: 0,
      status: "VERIFIED",
      closing_notes: "Serah terima shift pagi",
      verified_by: "staff-owner",
      verified_at: `${addDays(today, -1)}T02:00:00.000Z`,
      audit_notes: "Cash counted with Finance, no discrepancy.",
      shift_type: "MORNING",
      business_date: addDays(today, -2),
      cash_float: 300000,
      cash_drop: 2450000,
      expected_qris: 1250000,
      expected_transfer: 800000,
      expected_edc: 450000,
      denominations: {
        counts: { "100000": 20, "50000": 12, "20000": 5, "10000": 4, "5000": 2 },
        coins: 0,
        total: 2750000,
      },
    },
    {
      id: "shift-pending",
      property_id: PROPERTY_ID,
      opened_by: "staff-fo",
      opened_at: `${addDays(today, -1)}T00:00:00.000Z`,
      closed_at: `${addDays(today, -1)}T08:00:00.000Z`,
      opening_cash: 300000,
      expected_cash: 3185000,
      actual_cash: 3150000,
      variance: -35000,
      status: "PENDING_VERIFICATION",
      closing_notes: "Kurang Rp 35.000, kemungkinan kembalian tamu.",
      verified_by: null,
      verified_at: null,
      audit_notes: null,
      shift_type: "AFTERNOON",
      business_date: addDays(today, -1),
      cash_float: 300000,
      cash_drop: 2850000,
      expected_qris: 1500000,
      expected_transfer: 900000,
      expected_edc: 600000,
      denominations: {
        counts: { "100000": 25, "50000": 10, "20000": 5, "10000": 4, "5000": 2 },
        coins: 0,
        total: 3150000,
      },
      cash_float_retained: 300000,
      remittance_amount: 2850000,
      cash_drop_total: 0,
      variance_amount: -35000,
      variance_note: "Kurang Rp 35.000 — kembalian tamu tidak tercatat, sudah dilaporkan ke supervisor.",
      closing_checklist: {
        items: {
          sales_summary: true,
          edc_settlement: true,
          cash_float: true,
          remittance_envelope: true,
          logout_ready: true,
        },
        all_checked: true,
      },
    },
    {
      id: "shift-open",
      property_id: PROPERTY_ID,
      opened_by: "staff-owner",
      opened_at: `${today}T00:00:00.000Z`,
      closed_at: null,
      opening_cash: 350000,
      expected_cash: null,
      actual_cash: null,
      variance: null,
      status: "OPEN",
      closing_notes: null,
      verified_by: null,
      verified_at: null,
      audit_notes: null,
      shift_type: "MORNING",
      business_date: today,
      cash_float: 350000,
      cash_drop: 0,
      expected_qris: 0,
      expected_transfer: 0,
      expected_edc: 0,
      denominations: {},
    },
  ];

  const housekeeping: HousekeepingLog[] = [
    {
      id: "hk-1",
      property_id: PROPERTY_ID,
      room_id: "room-101",
      staff_id: "staff-hk",
      started_at: `${addDays(today, -1)}T01:00:00.000Z`,
      completed_at: `${addDays(today, -1)}T01:32:00.000Z`,
      duration_minutes: 32,
      notes: null,
    },
    {
      id: "hk-2",
      property_id: PROPERTY_ID,
      room_id: "room-201",
      staff_id: "staff-hk",
      started_at: `${addDays(today, -1)}T01:40:00.000Z`,
      completed_at: `${addDays(today, -1)}T02:18:00.000Z`,
      duration_minutes: 38,
      notes: "Deep clean requested",
    },
    {
      id: "hk-3",
      property_id: PROPERTY_ID,
      room_id: "room-301",
      staff_id: "staff-hk2",
      started_at: `${addDays(today, -1)}T02:00:00.000Z`,
      completed_at: `${addDays(today, -1)}T02:45:00.000Z`,
      duration_minutes: 45,
      notes: null,
    },
    {
      id: "hk-4",
      property_id: PROPERTY_ID,
      room_id: "room-207",
      staff_id: "staff-hk2",
      started_at: `${today}T00:30:00.000Z`,
      completed_at: null,
      duration_minutes: null,
      notes: null,
    },
  ];

  const ari: DailyAri[] = [];
  for (let day = 0; day < 30; day += 1) {
    const date = addDays(today, day);
    for (const roomType of roomTypes) {
      ari.push({
        id: `ari-${roomType.id}-${date}`,
        property_id: PROPERTY_ID,
        room_type_id: roomType.id,
        date,
        available_count: Math.max(0, 8 - (day % 5) - (roomType.code === "DLX" ? 1 : 0)),
        rate: roomType.base_rate,
        closed: false,
        min_stay: day % 7 === 5 ? 2 : 1,
      });
    }
  }

  const nightAudits: NightAudit[] = [
    {
      id: "audit-yesterday",
      property_id: PROPERTY_ID,
      business_date: addDays(today, -1),
      rooms_posted: 7,
      no_shows_marked: 1,
      total_available_rooms: 15,
      occupied_rooms: 7,
      occupancy_rate: 46.67,
      room_revenue_nett: 2716000,
      breakfast_revenue_nett: 140000,
      arr: 388000,
      revpar: 181066.67,
      cashier_summary: { CASH: 1350000, QRIS: 402500, TRANSFER: 0, EDC: 0 },
      created_by: "staff-owner",
      created_at: `${addDays(today, -1)}T17:05:00.000Z`,
      run_by_label: "Manual",
    },
  ];

  const roomMoves: RoomMove[] = [
    {
      id: "move-1",
      property_id: PROPERTY_ID,
      reservation_id: "res-6",
      from_room_id: "room-104",
      to_room_id: "room-101",
      from_room_type_id: "rt-std",
      to_room_type_id: "rt-std",
      old_room_status: "DIRTY",
      rate_action: "KEEP_OLD",
      old_rate: 350000,
      new_rate: 350000,
      reason: "AC kamar 104 bocor, tamu dipindahkan ke kamar 101 dengan tarif tetap.",
      business_date: addDays(today, -2),
      moved_by: "staff-fo",
      created_at: `${addDays(today, -2)}T07:15:00.000Z`,
    },
  ];

  const changeLogs: ReservationChangeLog[] = [
    {
      id: "log-1",
      property_id: PROPERTY_ID,
      reservation_id: "res-6",
      action_type: "RATE_OVERRIDE",
      changes: {
        room_rate: { old: 320000, new: 350000 },
        room_total: { old: 960000, new: 1050000 },
        total_amount: { old: 1108800, new: 1212750 },
      },
      reason: "Penyesuaian tarif OTA setelah konfirmasi ulang Traveloka.",
      business_date: addDays(today, -2),
      changed_by: "staff-fo",
      created_at: `${addDays(today, -2)}T07:40:00.000Z`,
    },
  ];

  return {
    property,
    marketSegments: fallbackMarketSegments(property),
    roles,
    staff,
    currentStaff: staff[0],
    roomTypes,
    rooms,
    ratePlans,
    mealPlans,
    guests,
    reservations,
    addonItems,
    charges,
    payments,
    shifts,
    cashDrops,
    receivables,
    housekeeping,
    ari,
    nightAudits,
    roomMoves,
    changeLogs,
  };
}
