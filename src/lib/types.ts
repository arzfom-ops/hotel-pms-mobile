import type { SubscriptionPlan, SubscriptionStatus } from "./billing";

export type RoomStatus = "CLEAN" | "OCCUPIED" | "DIRTY" | "CLEANING" | "OUT_OF_ORDER";
export type ReservationStatus = "CONFIRMED" | "IN_HOUSE" | "CHECKED_OUT" | "CANCELLED" | "NO_SHOW";
export type BookingSource =
  | "WALK_IN"
  | "PHONE_WA"
  | "EMAIL"
  | "WEBSITE"
  | "SOCIAL_MEDIA"
  | "SALES"
  | "TRAVEL_AGENT"
  | "OTA";
export type PaymentMethod =
  | "CASH"
  | "TRANSFER"
  | "QRIS"
  | "EDC"
  /** Company / corporate / OTA AR: settled later by Finance, never drawer cash. */
  | "CITY_LEDGER"
  | "OTA_COLLECT"
  | "DEPOSIT"
  | "DEPOSIT_REFUND";
export type ShiftStatus = "OPEN" | "PENDING_VERIFICATION" | "VERIFIED";
export type ShiftType = "MORNING" | "AFTERNOON" | "NIGHT" | "LONG_SHIFT";

export interface ShiftDenominations {
  counts?: Record<string, number>;
  coins?: number;
  total?: number;
}
export type ReceivableStatus = "UNSETTLED" | "SETTLED";
export type ChargeCategory =
  | "ROOM"
  | "EXTRA_BED"
  | "EARLY_CHECKOUT"
  | "LATE_CHECKOUT"
  | "FNB"
  | "MINIBAR"
  | "LAUNDRY"
  | "OTHER";
export type AddonCategory = "EXTRA_BED" | "FNB" | "LAUNDRY" | "OTHER";
export type AddonTaxBehavior = "NETT" | "FOLLOW_PROPERTY";
export type TaxMode = "INCLUSIVE" | "EXCLUSIVE";
export type GuestTitle = "Mr." | "Mrs." | "Ms.";
export type GuaranteeType = "GUARANTEED" | "SIX_PM_RELEASE" | "TENTATIVE";
/**
 * Market segment code. v1.14 opens the vocabulary to Owner-defined segments, so
 * this is an uppercase slug backed by `public.market_segments` rather than a
 * closed union; the seven defaults still live in `SEGMENT_OPTIONS`.
 */
export type GuestSegment = string;

/** Row of `public.market_segments` — per-property segment master data. */
export interface MarketSegment {
  id: string;
  property_id: string;
  code: GuestSegment;
  label: string;
  hint: string | null;
  /** Allows a Rp 0 room rate (complimentary / house use). */
  allow_zero_rate: boolean;
  is_active: boolean;
  is_default: boolean;
  sort_order: number;
}
export type FolioWindow = "A" | "B";
export type ModuleKey = "today" | "rooms" | "finance" | "reports" | "settings";
/** MANUAL: staff close the day by hand. AUTO: the business date rolls itself at local midnight. */
export type NightAuditMode = "MANUAL" | "AUTO";
/** Indonesia's three official zones: WIB, WITA and WIT. */
export type IndonesianTimezone = "Asia/Jakarta" | "Asia/Makassar" | "Asia/Jayapura";

export type Permission =
  | ModuleKey
  | "fo.actions"
  | "hk.actions"
  | "finance.verify"
  | "settings.manage"
  | "reports.export"
  | "night_audit";

export interface Property {
  id: string;
  name: string;
  legal_name: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  timezone: string;
  currency: string;
  pb1_rate: number;
  service_charge_enabled: boolean;
  service_charge_rate: number;
  tax_mode: TaxMode;
  cm_api_key?: string;
  current_business_date: string;
  night_audit_mode: NightAuditMode;
  active_segments: GuestSegment[];
  default_segment: GuestSegment;
  /** Ordered guest house rules; null means the six built-in hospitality defaults. */
  house_rules: string[] | null;
  /** Print the compact Ketentuan Menginap block on the Reservation Confirmation PDF. */
  show_house_rules_on_confirmation: boolean;
  subscription_plan: SubscriptionPlan;
  extra_rooms: number;
  subscription_status: SubscriptionStatus;
  trial_ends_at: string | null;
  subscription_ends_at: string | null;
}

/** Row returned by the platform owner RPC admin_list_properties(). */
export interface PlatformProperty {
  id: string;
  name: string;
  city: string | null;
  subscription_plan: SubscriptionPlan;
  extra_rooms: number;
  subscription_status: SubscriptionStatus;
  trial_ends_at: string | null;
  subscription_ends_at: string | null;
  activeRooms: number;
  monthlyReservations: number;
  currentBusinessDate: string | null;
}

export interface Role {
  id: string;
  property_id: string;
  name: string;
  description: string | null;
  is_system_owner: boolean;
  permissions: string[];
}

export interface StaffMember {
  id: string;
  property_id: string;
  role_id: string;
  full_name: string;
  email: string;
  is_active: boolean;
}

export interface RoomType {
  id: string;
  property_id: string;
  name: string;
  code: string;
  capacity: number;
  base_rate: number;
  description: string | null;
}

export interface Room {
  id: string;
  property_id: string;
  room_number: string;
  floor: number;
  room_type_id: string;
  status: RoomStatus;
  notes: string | null;
  ooo_reason: string | null;
}

export interface RatePlan {
  id: string;
  property_id: string;
  room_type_id: string | null;
  name: string;
  code: string;
  modifier_type: "PERCENT" | "AMOUNT";
  modifier_value: number;
  /** Optional Market Segment suggested when this plan is selected. */
  default_segment: GuestSegment | null;
  is_active: boolean;
}

export interface MealPlan {
  id: string;
  property_id: string;
  code: string;
  name: string;
  includes_breakfast: boolean;
  breakfast_rate_per_pax: number;
  is_default: boolean;
  is_active: boolean;
}

export interface AddonItem {
  id: string;
  property_id: string;
  name: string;
  category: AddonCategory;
  unit_price: number;
  tax_behavior: AddonTaxBehavior;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Guest {
  id: string;
  property_id: string;
  title: GuestTitle;
  nationality: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  id_number: string | null;
  address: string | null;
  is_blacklisted: boolean;
  blacklist_reason: string | null;
  notes: string | null;
  /** Object path of the compressed KTP inside the private `guest-ids` bucket. */
  id_card_path: string | null;
}

/** One priced night of a stay. Only stored when nights differ in price. */
export interface NightlyRate {
  /** Stay date (the night starting on this date). */
  date: string;
  rate: number;
}

export interface Reservation {
  id: string;
  property_id: string;
  code: string;
  guest_id: string;
  room_id: string | null;
  room_type_id: string;
  rate_plan_id: string | null;
  /** Snapshot of rate_plans.code so Folio, Invoice and Reports stay readable. */
  rate_plan_code: string | null;
  meal_plan_id: string | null;
  meal_plan_code: string;
  breakfast_pax: number;
  breakfast_rate_per_pax: number;
  breakfast_allocation: number;
  check_in: string;
  check_out: string;
  nights: number;
  adults: number;
  children: number;
  source: BookingSource;
  ota_name: string | null;
  status: ReservationStatus;
  guarantee_type: GuaranteeType;
  segment: GuestSegment;
  room_rate: number;
  room_total: number;
  /** Custom per-night pricing; null means every night costs `room_rate`. */
  nightly_rates?: NightlyRate[] | null;
  service_charge: number;
  pb1: number;
  total_amount: number;
  deposit_amount: number;
  notes: string | null;
  external_ref: string | null;
  checked_in_at: string | null;
  checked_out_at: string | null;
  force_checkout_reason: string | null;
  force_checked_out_by: string | null;
  force_checked_out_at: string | null;
  /** Object path of the guest signature inside the private `guest-signatures` bucket. */
  signature_path: string | null;
  signed_at: string | null;
  /** Reservation whose stored signature was reused (repeater guest, v1.14). */
  signature_reused_from?: string | null;
  /** FO staff member who verified the physical ID before reusing a signature. */
  signature_verified_by?: string | null;
  signature_token?: string | null;
  signature_token_expires_at?: string | null;
  created_by: string | null;
  created_at: string;
}

/** Registration-card snapshot shown to the guest before signing. */
export interface SignatureSummary {
  propertyName: string;
  guestName: string;
  roomNumber: string;
  roomType: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  totalAmount: number;
  /** OTA stays hide the room rate on the guest-facing registration card. */
  ota: boolean;
  /** Property house rules the guest reviews and signs; already resolved to the defaults. */
  houseRules: string[];
}

export interface FolioCharge {
  id: string;
  property_id: string;
  reservation_id: string;
  category: ChargeCategory;
  description: string;
  quantity: number;
  unit_price: number;
  amount: number;
  tax_amount: number;
  folio_window: FolioWindow;
  business_date: string | null;
  is_room_night_charge: boolean;
  /** Voided same-day charge: kept for audit, excluded from every folio total. */
  is_voided: boolean;
  voided_at: string | null;
  voided_by: string | null;
  void_reason: string | null;
  /** Original charge this negative adjustment row rebates. */
  rebate_of_charge_id: string | null;
  is_rebate: boolean;
  created_at: string;
}

export interface Payment {
  id: string;
  property_id: string;
  reservation_id: string | null;
  shift_id: string | null;
  method: PaymentMethod;
  amount: number;
  reference: string | null;
  notes: string | null;
  received_by: string | null;
  folio_window: FolioWindow;
  business_date: string | null;
  /** Money paid back to the guest (deposit return / overpayment). Never an inflow. */
  is_refund: boolean;
  created_at: string;
}

/** One mid-shift cash drop (Setor Brankas) recorded inside an open shift. */
export interface ShiftCashDrop {
  id: string;
  property_id: string;
  shift_id: string;
  amount: number;
  envelope_number: string | null;
  notes: string | null;
  dropped_by: string | null;
  witness_name: string | null;
  created_at: string;
}

/** 5-point Front Office closing SOP stored in `shifts.closing_checklist`. */
export interface ShiftClosingChecklist {
  items?: Record<string, boolean>;
  all_checked?: boolean;
  submitted_at?: string;
}

export interface Shift {
  id: string;
  property_id: string;
  opened_by: string | null;
  opened_at: string;
  closed_at: string | null;
  opening_cash: number;
  expected_cash: number | null;
  actual_cash: number | null;
  variance: number | null;
  status: ShiftStatus;
  closing_notes: string | null;
  verified_by: string | null;
  verified_at: string | null;
  audit_notes: string | null;
  shift_type: ShiftType;
  business_date: string | null;
  cash_float: number;
  cash_drop: number;
  expected_qris: number;
  expected_transfer: number;
  expected_edc: number;
  denominations: ShiftDenominations;
  /** Petty cash left in the drawer for the next shift (v1.15 SOP). */
  cash_float_retained?: number;
  /** Sealed envelope handed to Finance at close. */
  remittance_amount?: number;
  /** Sum of every mid-shift cash drop recorded during the shift. */
  cash_drop_total?: number;
  /** Over/short of the drawer against the system expectation. */
  variance_amount?: number;
  variance_note?: string | null;
  closing_checklist?: ShiftClosingChecklist | null;
}

export interface ShiftCashReference {
  shiftId: string;
  cashFloat: number;
  systemCashSales: number;
  /** Refunds paid out of the drawer (cash outflow). */
  cashRefunds: number;
  /** Every refund of the shift, whatever the method. */
  refundTotal: number;
  /** Mid-shift drops already sealed into the safe. */
  midShiftDrops: number;
  expectedDrawerTotal: number;
  targetDeposit: number;
  nonCash: {
    QRIS: number;
    TRANSFER: number;
    EDC: number;
    CITY_LEDGER: number;
  };
  paymentCount: number;
}

/** One payment row of a shift, resolved for the Income Audit report. */
export interface ShiftReportTransaction {
  id: string;
  createdAt: string | null;
  bookingCode: string;
  roomNumber: string;
  guestName: string;
  method: string;
  methodLabel: string;
  reference: string;
  amount: number;
  /** Refund / deposit return: an outflow, never counted as an inflow. */
  isRefund: boolean;
}

export interface ShiftReportMethodTotal {
  method: string;
  label: string;
  count: number;
  /** Gross inflow of this method (refunds excluded). */
  subtotal: number;
  refundCount: number;
  refundSubtotal: number;
  /** subtotal - refundSubtotal. */
  net: number;
}

export interface ShiftReportReconciliation {
  cashFloat: number;
  systemCashSales: number;
  expectedDrawerTotal: number;
  actualCash: number | null;
  targetDeposit: number;
  variance: number | null;
  cashRefunds: number;
  midShiftDrops: number;
  remittance: number;
}

/** Non-voided charges posted during the shift, grouped by charge category. */
export interface ShiftReportSalesRow {
  category: ChargeCategory;
  label: string;
  count: number;
  /** Nett amount (before tax). */
  net: number;
  tax: number;
  gross: number;
}

/** Internal audit trail of same-day voids and negative rebate rows. */
export interface ShiftReportVoidRebate {
  voidCount: number;
  voidTotal: number;
  rebateCount: number;
  rebateTotal: number;
}

export interface ShiftReportSalesSummary {
  rows: ShiftReportSalesRow[];
  netTotal: number;
  taxTotal: number;
  grossTotal: number;
  voidRebate: ShiftReportVoidRebate;
}

export interface ShiftReportCashDrop {
  id: string;
  amount: number;
  envelopeNumber: string | null;
  witnessName: string | null;
  notes: string | null;
  createdAt: string;
}

export interface ShiftReportChecklistItem {
  key: string;
  label: string;
  checked: boolean;
}

/** Full cashier shift report consumed by `ShiftReportSheet` and its CSV export. */
export interface ShiftReport {
  shiftId: string;
  propertyName: string;
  propertyTimezone: string;
  cashierName: string;
  shiftLabel: string;
  shiftType: ShiftType;
  businessDate: string;
  openedAt: string;
  closedAt: string | null;
  status: ShiftStatus;
  notes: string | null;
  auditNotes: string | null;
  reconciliation: ShiftReportReconciliation;
  methods: ShiftReportMethodTotal[];
  transactions: ShiftReportTransaction[];
  transactionCount: number;
  transactionTotal: number;
  sales: ShiftReportSalesSummary;
  cashDrops: ShiftReportCashDrop[];
  cashDropTotal: number;
  refundTotal: number;
  cityLedgerTotal: number;
  varianceNote: string | null;
  checklist: ShiftReportChecklistItem[];
  checklistComplete: boolean;
}

/** One shift inside the Night Audit End-of-Day bundle. */
export interface EodBundleShift {
  shiftId: string;
  shiftLabel: string;
  cashierName: string;
  status: ShiftStatus;
  openedAt: string;
  closedAt: string | null;
  methods: ShiftReportMethodTotal[];
  reconciliation: ShiftReportReconciliation;
  cashDrops: ShiftReportCashDrop[];
  cashDropTotal: number;
  varianceNote: string | null;
}

/** Accounting-ready consolidated day report (all shifts of one business date). */
export interface EodBundle {
  propertyName: string;
  propertyTimezone: string;
  businessDate: string;
  sales: ShiftReportSalesSummary;
  methods: ShiftReportMethodTotal[];
  reconciliation: {
    cashFloat: number;
    cashSales: number;
    cashRefunds: number;
    midShiftDrops: number;
    expectedDrawerTotal: number;
    /** null when no shift of the day has been counted yet. */
    actualCash: number | null;
    remittance: number;
    variance: number | null;
  };
  shifts: EodBundleShift[];
  nightAudit: NightAudit | null;
}

export interface OtaReceivable {
  id: string;
  property_id: string;
  reservation_id: string;
  ota_name: string;
  amount: number;
  status: ReceivableStatus;
  bank_reference: string | null;
  settled_at: string | null;
  created_at: string;
}

export interface HousekeepingLog {
  id: string;
  property_id: string;
  room_id: string;
  staff_id: string | null;
  started_at: string;
  completed_at: string | null;
  duration_minutes: number | null;
  notes: string | null;
}

export interface DailyAri {
  id: string;
  property_id: string;
  room_type_id: string;
  date: string;
  available_count: number;
  rate: number;
  closed: boolean;
  min_stay: number;
}

export interface NightAudit {
  id: string;
  property_id: string;
  business_date: string;
  rooms_posted: number;
  no_shows_marked: number;
  total_available_rooms: number;
  occupied_rooms: number;
  occupancy_rate: number;
  room_revenue_nett: number;
  breakfast_revenue_nett: number;
  arr: number;
  revpar: number;
  cashier_summary: Record<string, number>;
  created_by: string | null;
  created_at: string;
  /** 'Manual' or 'Auto System' — absent on databases before migration 0021. */
  run_by_label?: string | null;
}

export interface PreAuditReservation {
  id: string;
  code: string;
  guestName: string;
  roomNumber: string;
  roomTypeName: string;
  checkIn: string;
  checkOut: string;
  ratePerNight: number;
  notes: string | null;
}

export interface NightAuditChecklist {
  pendingCheckOut: PreAuditReservation[];
  pendingArrival: PreAuditReservation[];
  zeroRate: PreAuditReservation[];
  unassigned: PreAuditReservation[];
}

export interface Dataset {
  property: Property;
  marketSegments: MarketSegment[];
  roles: Role[];
  staff: StaffMember[];
  currentStaff: StaffMember;
  roomTypes: RoomType[];
  rooms: Room[];
  ratePlans: RatePlan[];
  mealPlans: MealPlan[];
  guests: Guest[];
  reservations: Reservation[];
  addonItems: AddonItem[];
  charges: FolioCharge[];
  payments: Payment[];
  shifts: Shift[];
  /** Mid-shift cash drops (v1.15). Empty on databases before migration 0026. */
  cashDrops: ShiftCashDrop[];
  receivables: OtaReceivable[];
  housekeeping: HousekeepingLog[];
  ari: DailyAri[];
  nightAudits: NightAudit[];
  roomMoves?: RoomMove[];
  changeLogs?: ReservationChangeLog[];
}

export interface ReservationCard {
  id: string;
  code: string;
  guestName: string;
  guestPhone: string | null;
  guestIdNumber: string | null;
  source: BookingSource;
  otaName: string | null;
  roomId: string | null;
  roomNumber: string;
  roomTypeName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  totalAmount: number;
  paidAmount: number;
  totalCredits: number;
  balanceDue: number;
  status: ReservationStatus;
  guaranteeType: GuaranteeType;
  segment: GuestSegment;
  notes: string | null;
  hasOtaCollect: boolean;
  ratePlanCode: string | null;
  mealPlanCode: string;
  breakfastPax: number;
  /** Reservation total before night audit posts the room charges. */
  totalRate: number;
  signaturePath: string | null;
  signedAt: string | null;
}

export type BreakfastStatus = "IN_HOUSE" | "DEPARTURE" | "CHECKED_OUT";

export interface BreakfastRow {
  id: string;
  roomNumber: string;
  guestName: string;
  mealPlanCode: string;
  breakfastPax: number;
  status: BreakfastStatus;
}

export interface ReservationBlock {
  reservationId: string;
  roomId: string;
  checkIn: string;
  checkOut: string;
}

export interface DashboardTab {
  date: string;
  upcoming: boolean;
  cards: ReservationCard[];
}

export interface DashboardTabs {
  arrivals: DashboardTab;
  inHouse: DashboardTab;
  departures: DashboardTab;
}

export interface DashboardData {
  today: string;
  activeShift: Shift | null;
  property: Property;
  marketSegments: MarketSegment[];
  staffName: string;
  roleName: string;
  occupancy: { occupied: number; total: number; rate: number };
  counts: { arrivals: number; inHouse: number; departures: number; dirty: number };
  arrivals: ReservationCard[];
  inHouse: ReservationCard[];
  departures: ReservationCard[];
  tabs: DashboardTabs;
  reservationBlocks: ReservationBlock[];
  dirtyRooms: { id: string; roomNumber: string; floor: number; roomTypeName: string }[];
  rooms: RoomWithType[];
  roomTypes: RoomType[];
  ratePlans: RatePlan[];
  mealPlans: MealPlan[];
  breakfastList: BreakfastRow[];
  breakfastPaxToday: number;
}

export interface RoomWithType extends Room {
  roomType: RoomType;
  activeReservation: ReservationCard | null;
  lastCleanedAt: string | null;
  cleaningStartedAt: string | null;
}

export interface ForecastBlock {
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
}

export interface RoomsData {
  today: string;
  rooms: RoomWithType[];
  roomTypes: RoomType[];
  floors: number[];
  counts: Record<RoomStatus, number>;
  forecastBlocks: ForecastBlock[];
}

export interface FolioWindowSummary {
  window: FolioWindow;
  chargesTotal: number;
  paymentsTotal: number;
  balanceDue: number;
  chargeCount: number;
  paymentCount: number;
}

export interface FolioSummary {
  chargesTotal: number;
  roomCharges: number;
  addOnCharges: number;
  taxTotal: number;
  depositLiability: number;
  paymentsReceived: number;
  balanceDue: number;
  hasOtaCollect: boolean;
  otaReceivable: OtaReceivable | null;
  folioA: FolioWindowSummary;
  folioB: FolioWindowSummary;
}

export type RateAction = "KEEP_OLD" | "USE_NEW" | "CUSTOM";
export type ReservationChangeAction =
  | "EDIT_RESERVATION"
  | "RATE_OVERRIDE"
  | "ROOM_MOVE"
  | "GUEST_UPDATE";

export type ChangeDiff = Record<string, { old: unknown; new: unknown }>;

export interface RoomMove {
  id: string;
  property_id: string;
  reservation_id: string;
  from_room_id: string | null;
  to_room_id: string;
  from_room_type_id: string | null;
  to_room_type_id: string | null;
  old_room_status: string;
  rate_action: RateAction;
  old_rate: number;
  new_rate: number;
  reason: string | null;
  business_date: string;
  moved_by: string | null;
  created_at: string;
}

export interface ReservationChangeLog {
  id: string;
  property_id: string;
  reservation_id: string;
  action_type: ReservationChangeAction;
  changes: ChangeDiff;
  reason: string | null;
  business_date: string;
  changed_by: string | null;
  created_at: string;
}

export interface MoveTargetRoom {
  id: string;
  roomNumber: string;
  roomTypeId: string;
  roomTypeName: string;
  baseRate: number;
  floor: number;
}

export interface FolioTimelineEntry {
  id: string;
  kind: "ROOM_MOVE" | "CHANGE";
  actionType: ReservationChangeAction;
  changes: ChangeDiff;
  reason: string | null;
  businessDate: string;
  createdAt: string;
  actorName: string;
  oldRoomNumber?: string;
  newRoomNumber?: string;
  oldRoomStatus?: string;
  rateAction?: RateAction;
  oldRate?: number;
  newRate?: number;
}

export interface FolioData {
  reservation: Reservation;
  guest: Guest;
  room: Room | null;
  roomType: RoomType;
  property: Property;
  charges: FolioCharge[];
  payments: Payment[];
  addonItems: AddonItem[];
  rooms: Room[];
  roomTypes: RoomType[];
  ratePlans: RatePlan[];
  mealPlans: MealPlan[];
  reservationBlocks: ReservationBlock[];
  moveTargets: MoveTargetRoom[];
  timeline: FolioTimelineEntry[];
  summary: FolioSummary;
  postingDate: string;
  verifiedShiftIds: string[];
  roomNightChargeCount: number;
  hasNightChargeForBusinessDate: boolean;
}

export interface FinanceData {
  activeShift: Shift | null;
  activeShiftCashReference: ShiftCashReference | null;
  activeShiftPaymentCount: number;
  /** Mid-shift drops recorded inside the active shift (v1.15). */
  activeShiftCashDrops: ShiftCashDrop[];
  activeShiftCashDropTotal: number;
  shifts: Shift[];
  staffNames: Record<string, string>;
  receivables: {
    id: string;
    reservationId: string;
    reservationCode: string;
    guestName: string;
    otaName: string;
    amount: number;
    status: ReceivableStatus;
    bankReference: string | null;
    settledAt: string | null;
    checkOut: string;
  }[];
  otaNames: string[];
  hangingBills: HangingBill[];
  permissions: string[];
  propertyName: string;
  propertyTimezone: string;
  currentStaffName: string;
  autoShiftType: ShiftType;
  currentBusinessDate: string;
  wallClockDate: string;
  canNightAudit: boolean;
  nightAuditMode: NightAuditMode;
  nightAudits: NightAudit[];
  preAudit: NightAuditChecklist;
}

export interface HangingBill {
  id: string;
  reservationId: string;
  reservationCode: string;
  guestName: string;
  roomNumber: string;
  checkOut: string;
  balanceDue: number;
  forceCheckoutReason: string | null;
  forceCheckedOutAt: string | null;
  forceCheckedOutBy: string | null;
}

export interface GuestMatch {
  id: string;
  title: GuestTitle;
  nationality: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  id_number: string | null;
  address: string | null;
  is_blacklisted: boolean;
  blacklist_reason: string | null;
  stayCount: number;
}

export interface SettingsData {
  property: Property;
  marketSegments: MarketSegment[];
  roles: (Role & { staffCount: number })[];
  roomTypes: RoomType[];
  rooms: (Room & { roomTypeName: string })[];
  ratePlans: RatePlan[];
  mealPlans: MealPlan[];
  addonItems: AddonItem[];
  staff: StaffMember[];
}

export type ReportModule =
  | "occupancy"
  | "revenue"
  | "receivables"
  | "tax"
  | "housekeeping";

export interface Metric {
  label: string;
  value: string;
  hint?: string;
}

export interface ReportTable {
  title: string;
  columns: string[];
  rows: (string | number)[][];
}

export interface ReportTrendPoint {
  label: string;
  value: number;
}

export interface SegmentSummaryRow {
  segment: GuestSegment;
  label: string;
  reservations: number;
  roomNights: number;
  revenue: number;
  share: number;
}

/** One housekeeping staff member's workload for the selected report range. */
export interface HousekeepingStaffRow {
  staffId: string | null;
  staffName: string;
  roomsCleaned: number;
  roomsInspected: number;
  /** Percentage of the period's cleaned rooms handled by this staff member. */
  share: number;
}

/** Room readiness grouped by floor (`byFloor`) or by room category (`byType`). */
export interface HousekeepingReadinessRow {
  key: string;
  label: string;
  total: number;
  clean: number;
  dirty: number;
  ooo: number;
  /** Clean rooms over sellable rooms (total minus OOO). */
  readyPct: number;
}

/** A room that is out of order now and/or was reported OOO during the range. */
export interface HousekeepingOooRow {
  roomId: string;
  roomNumber: string;
  roomTypeName: string;
  active: boolean;
  reason: string;
  frequency: number;
}

export interface HousekeepingSummary {
  staff: HousekeepingStaffRow[];
  readiness: {
    byFloor: HousekeepingReadinessRow[];
    byType: HousekeepingReadinessRow[];
  };
  ooo: HousekeepingOooRow[];
}

export interface ReportData {
  module: ReportModule;
  from: string;
  to: string;
  metrics: Metric[];
  tables: ReportTable[];
  trend?: ReportTrendPoint[];
  segmentSummary?: SegmentSummaryRow[];
  /** Operational housekeeping blocks, only populated for the housekeeping module. */
  housekeeping?: HousekeepingSummary;
}
