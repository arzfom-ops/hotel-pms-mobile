"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  Ban,
  Banknote,
  BedDouble,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock3,
  CreditCard,
  FileText,
  History,
  Hotel,
  IdCard,
  Info,
  KeyRound,
  Landmark,
  Lock,
  LockKeyhole,
  LogOut,
  MessageCircle,
  PencilLine,
  PenLine,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
  Undo2,
  UserCog,
  Wallet,
  Wine,
  Wrench,
  X,
} from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import type { ActionState } from "@/app/actions/_context";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/primitives";
import { inputClass, labelClass, primaryButton } from "@/components/styles";
import { can } from "@/lib/permissions";
import { formatBookingSource } from "@/lib/booking-sources";
import { segmentLabel } from "@/lib/segments";
import { addDays, formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { addOnTax, type ChargeConfig } from "@/lib/charges";
import { isPostingLocked, postingDateOf } from "@/lib/posting";
import { isOtaReservation } from "@/lib/ota";
import { resolveHouseRules } from "@/lib/house-rules";
import { buildReceiptText, buildWhatsAppLink } from "@/lib/receipt";
import type {
  AddonCategory,
  AddonItem,
  AddonTaxBehavior,
  ChargeCategory,
  FolioCharge,
  FolioData,
  FolioWindow,
  FolioWindowSummary,
  Payment,
  PaymentMethod,
} from "@/lib/types";
import { InvoiceSheet, PaymentReceiptSheet } from "./invoice-sheet";
import { RegistrationCardSheet } from "./registration-card-sheet";
import { ReservationConfirmationSheet } from "./reservation-confirmation-sheet";
import { EditReservationSheet } from "@/components/reservations/edit-reservation-sheet";
import { CheckInSignatureModal } from "@/components/reservations/checkin-signature-modal";
import { ReservationTimeline } from "@/components/reservations/reservation-timeline";
import { RoomMoveSheet } from "@/components/reservations/room-move-sheet";
import { getGuestIdCardUrl } from "@/app/actions/guest-id";
import { getGuestSignatureUrl } from "@/app/actions/signature";
import {
  addCharge,
  checkIn,
  rebateFolioCharge,
  voidFolioCharge,
  checkOut,
  forceCheckOut,
  moveCharge,
  movePayment,
  postRoomNightAndCheckOut,
  recordPayment,
  toggleGuestBlacklist,
  updateCheckOut,
} from "@/app/actions/bookings";

const ADDON_CATEGORY_LABEL: Record<AddonCategory, string> = {
  EXTRA_BED: "Extra Bed",
  FNB: "F&B",
  LAUNDRY: "Laundry",
  OTHER: "Lainnya",
};

const MANUAL_CATEGORIES: { key: ChargeCategory; label: string }[] = [
  { key: "EXTRA_BED", label: "Extra Bed" },
  { key: "EARLY_CHECKOUT", label: "Early Check-out" },
  { key: "LATE_CHECKOUT", label: "Late Check-out" },
  { key: "FNB", label: "F&B" },
  { key: "MINIBAR", label: "Minibar" },
  { key: "LAUNDRY", label: "Laundry" },
  { key: "OTHER", label: "Lainnya" },
];

const PAYMENT_METHODS: { key: PaymentMethod; label: string }[] = [
  { key: "CASH", label: "Cash" },
  { key: "TRANSFER", label: "Transfer" },
  { key: "QRIS", label: "QRIS" },
  { key: "EDC", label: "EDC" },
  { key: "CITY_LEDGER", label: "City Ledger" },
  { key: "OTA_COLLECT", label: "OTA Collect" },
  { key: "DEPOSIT", label: "Deposit" },
  { key: "DEPOSIT_REFUND", label: "Refund" },
];

/** Refunds leave the drawer / bank account, so they use the four real channels. */
const REFUND_METHODS: PaymentMethod[] = ["CASH", "TRANSFER", "QRIS", "EDC"];

const CATEGORY_ICON: Record<string, typeof Hotel> = {
  ROOM: Hotel,
  EXTRA_BED: BedDouble,
  EARLY_CHECKOUT: Clock3,
  LATE_CHECKOUT: Clock3,
  FNB: Wine,
  MINIBAR: Wine,
  LAUNDRY: Wrench,
  OTHER: ReceiptText,
};

const CATEGORY_TONE: Record<string, string> = {
  ROOM: "text-primary",
  EXTRA_BED: "text-secondary",
  EARLY_CHECKOUT: "text-error",
  LATE_CHECKOUT: "text-error",
  FNB: "text-tertiary",
  MINIBAR: "text-tertiary",
  LAUNDRY: "text-secondary",
  OTHER: "text-on-surface-variant",
};

const METHOD_ICON: Record<string, typeof Hotel> = {
  CASH: Banknote,
  TRANSFER: Landmark,
  QRIS: QrCode,
  EDC: CreditCard,
  CITY_LEDGER: Building2,
  OTA_COLLECT: Building2,
  DEPOSIT: ShieldCheck,
  DEPOSIT_REFUND: Undo2,
};

const METHOD_LABEL: Record<string, string> = {
  CASH: "Tunai",
  TRANSFER: "Transfer Bank",
  QRIS: "QRIS",
  EDC: "Kartu EDC",
  CITY_LEDGER: "City Ledger",
  OTA_COLLECT: "OTA Collect",
  DEPOSIT: "Deposit Jaminan",
  DEPOSIT_REFUND: "Pengembalian Deposit",
};

const WINDOW_LABEL: Record<FolioWindow, string> = {
  A: "Folio Utama · Kamar & Sponsor",
  B: "Folio Kedua · Pribadi / Add-on",
};

const WINDOW_NAME: Record<FolioWindow, string> = {
  A: "Folio Utama",
  B: "Folio Kedua",
};

export function FolioClient({
  folio,
  permissions,
  isOwner,
  created,
  checkin,
}: {
  folio: FolioData;
  permissions: string[];
  isOwner: boolean;
  created: boolean;
  checkin: boolean;
}) {
  const [addOnOpen, setAddOnOpen] = useState(false);
  const [addOnPreset, setAddOnPreset] = useState<string | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [forceOpen, setForceOpen] = useState(false);
  const [extendOpen, setExtendOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [registrationCardOpen, setRegistrationCardOpen] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);
  const [receiptSequence, setReceiptSequence] = useState(0);
  const [activeWindow, setActiveWindow] = useState<FolioWindow>("A");
  const [folioBRevealed, setFolioBRevealed] = useState(false);
  const [ktpOpen, setKtpOpen] = useState(false);
  const [ktpUrl, setKtpUrl] = useState<string | null>(null);
  const [ktpLoading, setKtpLoading] = useState(false);
  const [ktpError, setKtpError] = useState<string | null>(null);
  const [voidTarget, setVoidTarget] = useState<FolioCharge | null>(null);
  const [rebateTarget, setRebateTarget] = useState<FolioCharge | null>(null);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [signatureViewOpen, setSignatureViewOpen] = useState(false);
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null);
  const [signatureLoading, setSignatureLoading] = useState(false);
  const [signatureError, setSignatureError] = useState<string | null>(null);
  const router = useRouter();

  const { reservation, guest, room, roomType, summary, charges, payments, postingDate } = folio;
  const timezone = folio.property.timezone;

  const canCashier = can(permissions, "fo.actions");
  const canForceCheckout = isOwner || can(permissions, "settings.manage");
  const canFinanceVerify =
    isOwner || can(permissions, "finance.verify") || can(permissions, "settings.manage");
  const isCheckedOut = reservation.status === "CHECKED_OUT";
  const canMoveFolio = canCashier && !isCheckedOut;
  const folioBItemCount = summary.folioB.chargeCount + summary.folioB.paymentCount;
  const folioBEmpty = folioBItemCount === 0;
  // Folio Kedua stays hidden until it holds an item or the cashier asks for it.
  const showFolioB = folioBItemCount > 0 || folioBRevealed;
  const revealFolioB = () => {
    setFolioBRevealed(true);
    setActiveWindow("B");
  };
  const closeFolioB = () => {
    setFolioBRevealed(false);
    setActiveWindow("A");
  };
  const totalRemaining = Math.round((summary.folioA.balanceDue + summary.folioB.balanceDue) * 100) / 100;
  const checkoutBlocked = totalRemaining > 0;
  const canCheckout = canCashier && reservation.status === "IN_HOUSE";
  const needsSameDayNightCharge = canCheckout && folio.roomNightChargeCount === 0;

  const windowCharges = charges.filter((charge) => charge.folio_window === activeWindow);
  const windowPayments = payments.filter((payment) => payment.folio_window === activeWindow);
  const activeSummary = activeWindow === "A" ? summary.folioA : summary.folioB;

  const chargeLocked = (charge: FolioCharge) =>
    isPostingLocked(
      charge.business_date ?? postingDateOf(charge.created_at, timezone),
      postingDate,
    );
  // Nights Night Audit already posted: the Edit Reservation sheet keeps their
  // price read-only and the server action re-applies it.
  const postedNightDates = Array.from(
    new Set(
      charges
        .filter((charge) => charge.is_room_night_charge && !charge.is_voided)
        .map((charge) => charge.business_date)
        .filter((value): value is string => Boolean(value)),
    ),
  );
  const paymentLocked = (payment: Payment) =>
    isPostingLocked(
      payment.business_date ?? postingDateOf(payment.created_at, timezone),
      postingDate,
      payment.shift_id ? folio.verifiedShiftIds.includes(payment.shift_id) : false,
    );

  const paidPercent =
    summary.chargesTotal > 0
      ? Math.min(100, Math.round((summary.paymentsReceived / summary.chargesTotal) * 1000) / 10)
      : 0;

  const receiptText = useMemo(() => buildReceiptText(folio), [folio]);
  const waLink = useMemo(() => buildWhatsAppLink(guest.phone, receiptText), [guest.phone, receiptText]);
  const statusLabel = reservation.status.replaceAll("_", " ");

  const openAddOn = (preset?: string) => {
    setAddOnPreset(preset ?? null);
    setAddOnOpen(true);
  };

  const goToDeparturesAfterCheckout = () => {
    const params = new URLSearchParams({ tab: "departures", checkedOutId: reservation.id });
    if (room?.room_number) params.set("checkedOutRoom", room.room_number);
    router.replace(`/dashboard?${params.toString()}`);
  };

  const openKtpPreview = async () => {
    setKtpOpen(true);
    if (ktpUrl || ktpLoading) return;
    setKtpError(null);
    setKtpLoading(true);
    const result = await getGuestIdCardUrl(guest.id);
    setKtpLoading(false);
    if (!result.ok || !result.url) {
      setKtpError(result.message ?? "Foto KTP tidak dapat dibuka.");
      return;
    }
    setKtpUrl(result.url);
  };

  const openSignature = async () => {
    setSignatureViewOpen(true);
    if (signatureUrl || signatureLoading) return;
    setSignatureError(null);
    setSignatureLoading(true);
    const result = await getGuestSignatureUrl(reservation.id);
    setSignatureLoading(false);
    if (!result.ok || !result.url) {
      setSignatureError(result.message ?? "Tanda tangan tidak dapat dibuka.");
      return;
    }
    setSignatureUrl(result.url);
  };

  useEffect(() => {
    if (!showFolioB && activeWindow === "B") setActiveWindow("A");
  }, [showFolioB, activeWindow]);

  useEffect(() => {
    if (!checkin) return;
    if (reservation.status === "CONFIRMED" && canCashier) setSignatureOpen(true);
  }, [checkin, reservation.status, canCashier]);

  return (
    <div className="pb-32 lg:pb-12">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-space-md">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-space-md pt-space-md">
          <div className="flex min-w-0 items-start gap-2">
            <Link
              href="/dashboard"
              aria-label="Kembali"
              className="-ml-1 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container-low hover:text-on-surface"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-headline-md tracking-tight text-on-surface lg:text-headline-lg">
                  Folio • Kamar {room?.room_number ?? "—"}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-container-high px-2.5 py-0.5 text-label-sm uppercase tracking-wide text-primary">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
                  {statusLabel}
                </span>
                {reservation.signed_at ? (
                  <Badge tone="emerald">
                    TTD Tamu ✓ · {formatDateTime(reservation.signed_at, timezone)}
                  </Badge>
                ) : null}
                {reservation.signature_reused_from ? (
                  <span
                    title="Tanda tangan tamu repeater dipakai ulang — tidak ada file baru diunggah"
                    className="inline-flex items-center gap-1 rounded-full bg-tertiary-fixed px-2 py-0.5 text-label-sm font-semibold text-on-tertiary-fixed"
                  >
                    <History className="h-3 w-3" /> TTD Reuse
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-body-sm text-on-surface-variant lg:text-body-md">
                <span className="truncate">
                  {guest.full_name} • {roomType.name} •{" "}
                  <span className="font-mono text-label-md">{reservation.code}</span>
                </span>
                {reservation.rate_plan_code ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary-fixed px-2 py-0.5 text-label-sm font-semibold text-on-primary-fixed">
                    Rate Plan {reservation.rate_plan_code}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-container-high px-2 py-0.5 text-label-sm font-semibold text-on-surface">
                  Paket {reservation.meal_plan_code}
                  {reservation.breakfast_pax > 0 ? ` · ${reservation.breakfast_pax} pax` : ""}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-container-high px-2 py-0.5 text-label-sm font-semibold text-on-surface">
                  Segmen {segmentLabel(reservation.segment)}
                </span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmationOpen(true)}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-primary-container px-3.5 text-label-md text-on-primary shadow-sm transition hover:bg-primary"
            >
              <FileText className="h-[18px] w-[18px]" strokeWidth={1.9} /> Konfirmasi Reservasi
            </button>
            {waLink ? (
              <a
                href={waLink}
                target="_blank"
                rel="noreferrer"
                className="flex h-10 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-md text-tertiary shadow-sm transition hover:bg-surface-container"
              >
                <MessageCircle className="h-[18px] w-[18px]" strokeWidth={1.9} /> Kirim Bill (WA)
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => setInvoiceOpen(true)}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-md text-on-surface shadow-sm transition hover:bg-surface-container"
            >
              <Printer className="h-[18px] w-[18px]" strokeWidth={1.9} /> Cetak / PDF Invoice
            </button>
            <button
              type="button"
              onClick={() => setRegistrationCardOpen(true)}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-md text-on-surface shadow-sm transition hover:bg-surface-container"
            >
              <IdCard className="h-[18px] w-[18px] text-primary" strokeWidth={1.9} /> Cetak Reg. Card
            </button>
            {canCashier ? (
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="flex h-10 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-md text-on-surface shadow-sm transition hover:bg-surface-container"
              >
                <PencilLine className="h-[18px] w-[18px] text-primary" strokeWidth={1.9} /> Edit Reservasi
              </button>
            ) : null}
            {canCashier && reservation.status === "IN_HOUSE" ? (
              <button
                type="button"
                onClick={() => setMoveOpen(true)}
                className="flex h-10 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-md text-on-surface shadow-sm transition hover:bg-surface-container"
              >
                <ArrowLeftRight className="h-[18px] w-[18px] text-secondary" strokeWidth={1.9} /> Pindah Kamar
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => openAddOn()}
              disabled={!canCashier || isCheckedOut}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-primary-container px-3.5 text-label-md text-on-primary shadow-sm transition hover:bg-primary disabled:opacity-50"
            >
              <Plus className="h-[18px] w-[18px]" /> Tambah Tagihan
            </button>
            <button
              type="button"
              onClick={() => setPaymentOpen(true)}
              disabled={!canCashier || isCheckedOut}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-md text-on-surface shadow-sm transition hover:bg-surface-container disabled:opacity-50"
            >
              <Wallet className="h-[18px] w-[18px] text-primary" strokeWidth={1.9} /> Catat Bayar
            </button>
          </div>
        </div>

        {created ? (
          <div className="flex flex-col gap-2 rounded-xl bg-tertiary-fixed px-3 py-2.5 text-label-md text-on-tertiary-fixed sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>
                <strong>Reservasi berhasil dibuat.</strong> Deposit (jika ada) tercatat; kamar diposting
                per malam saat Night Audit.
              </span>
            </p>
            <button
              type="button"
              onClick={() => setConfirmationOpen(true)}
              className="inline-flex h-9 flex-shrink-0 items-center justify-center gap-1.5 rounded-lg bg-on-tertiary-fixed/10 px-3 text-label-sm text-on-tertiary-fixed transition hover:bg-on-tertiary-fixed/20"
            >
              <FileText className="h-[18px] w-[18px]" strokeWidth={1.9} /> Konfirmasi Reservasi
            </button>
          </div>
        ) : null}

        {reservation.status === "CONFIRMED" ? (
          <p className="flex items-center gap-2 rounded-xl bg-surface-container-high px-3 py-2 text-label-md text-on-surface-variant">
            <Info className="h-4 w-4 flex-shrink-0 text-primary" /> Tamu belum check-in — proses dari Today →
            Arrivals.
          </p>
        ) : null}

        {reservation.force_checked_out_at ? (
          <p className="flex items-start gap-2 rounded-xl bg-error-container px-3 py-2 text-label-md text-on-error-container">
            <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span>
              <strong>Force Check-Out (Tagihan Gantung)</strong> — {reservation.force_checkout_reason}
              <br />
              <span className="text-label-sm">
                {formatDateTime(reservation.force_checked_out_at)} • sisa tagihan tercatat di Finance →
                Tagihan Gantung.
              </span>
            </span>
          </p>
        ) : null}

        {/* Split bill summary */}
        <div
          className={`grid grid-cols-2 gap-2.5 lg:gap-space-md ${showFolioB ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}
        >
          <div className="flex flex-col gap-1.5">
            <WindowKpi
              window="A"
              data={summary.folioA}
              active={activeWindow === "A"}
              onSelect={() => setActiveWindow("A")}
            />
            {showFolioB ? null : (
              <button
                type="button"
                onClick={revealFolioB}
                disabled={isCheckedOut}
                title={isCheckedOut ? "Reservasi sudah check-out" : "Aktifkan Folio Kedua"}
                className="flex h-7 items-center justify-center gap-1 rounded-lg border border-dashed border-outline-variant bg-surface-container-lowest text-[10px] font-bold uppercase tracking-wide text-primary transition hover:bg-surface-container-low disabled:opacity-50"
              >
                <Plus className="h-3 w-3" /> Folio Kedua
              </button>
            )}
          </div>
          {showFolioB ? (
            <WindowKpi
              window="B"
              data={summary.folioB}
              active={activeWindow === "B"}
              onSelect={() => setActiveWindow("B")}
            />
          ) : null}
          <div className="rounded-xl bg-surface-container-lowest p-3 shadow-sm lg:p-space-md">
            <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">Total Sisa</span>
            <p
              className={`tnum mt-1 text-headline-sm font-bold lg:text-headline-md ${
                totalRemaining > 0 ? "text-error" : "text-tertiary"
              }`}
            >
              {formatIDR(totalRemaining)}
            </p>
            <p className="mt-0.5 text-label-sm text-outline">Folio Utama + Folio Kedua</p>
          </div>
          <div className="rounded-xl bg-surface-container-lowest p-3 shadow-sm lg:p-space-md">
            <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">Terbayar</span>
            <p className="tnum mt-1 text-headline-sm font-bold text-tertiary lg:text-headline-md">
              {formatIDR(summary.paymentsReceived)}
            </p>
            <p className="mt-0.5 text-label-sm text-outline">{Math.round(paidPercent)}% dari tagihan</p>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-space-md lg:grid-cols-12 lg:gap-space-lg">
          <div className="flex flex-col gap-space-md lg:col-span-8">
            {/* Split bill detail */}
            <section className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-md">
              <div className="flex gap-1 border-b border-surface-container bg-surface-container-low p-1.5">
                <FolioWindowTab
                  window="A"
                  data={summary.folioA}
                  active={activeWindow === "A"}
                  onSelect={() => setActiveWindow("A")}
                />
                {showFolioB ? (
                  <FolioWindowTab
                    window="B"
                    data={summary.folioB}
                    active={activeWindow === "B"}
                    onSelect={() => setActiveWindow("B")}
                    onClose={closeFolioB}
                    closeDisabled={!folioBEmpty}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={revealFolioB}
                    disabled={isCheckedOut}
                    title={isCheckedOut ? "Reservasi sudah check-out" : "Aktifkan Folio Kedua"}
                    className="flex w-[104px] flex-shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-outline-variant px-2 text-label-sm font-bold text-primary transition hover:bg-surface-container-lowest disabled:opacity-50"
                  >
                    <span className="flex items-center gap-1">
                      <Plus className="h-3.5 w-3.5" /> Folio Kedua
                    </span>
                    <span className="text-[10px] font-normal text-on-surface-variant">Opsional</span>
                  </button>
                )}
              </div>

              <header className="flex flex-wrap items-center justify-between gap-2 px-space-md py-3">
                <div>
                  <h2 className="text-headline-sm text-on-surface">{WINDOW_LABEL[activeWindow]}</h2>
                  <p className="text-label-sm text-on-surface-variant">
                    {activeSummary.chargeCount} tagihan • {activeSummary.paymentCount} pembayaran
                  </p>
                  {activeWindow === "B" && folioBEmpty ? (
                    <p className="mt-1 text-label-sm text-on-surface-variant">
                      Folio Kedua kosong — pindahkan tagihan atau pembayaran ke sini, atau tutup dengan ×.
                    </p>
                  ) : null}
                </div>
                {canCashier && !isCheckedOut ? (
                  <button
                    type="button"
                    onClick={() => openAddOn()}
                    className="flex h-8 items-center gap-1 rounded-lg bg-surface-container-low px-2.5 text-label-sm text-primary transition hover:bg-surface-container"
                  >
                    <Plus className="h-4 w-4" /> Item Baru
                  </button>
                ) : null}
              </header>

              <div className="divide-y divide-surface-container">
                {windowCharges.map((charge) => {
                  const Icon = CATEGORY_ICON[charge.category] ?? ReceiptText;
                  const tone = CATEGORY_TONE[charge.category] ?? "text-on-surface-variant";
                  const locked = chargeLocked(charge);
                  const target: FolioWindow = charge.folio_window === "A" ? "B" : "A";
                  const voided = charge.is_voided;
                  const rebate = charge.is_rebate;
                  const postedDate =
                    charge.business_date ?? postingDateOf(charge.created_at, timezone);
                  const canVoid = canFinanceVerify && !voided && !rebate && postedDate === postingDate;
                  const canRebate = canFinanceVerify && !voided && !rebate;
                  return (
                    <div
                      key={charge.id}
                      className={`flex flex-wrap items-center gap-2 px-space-md py-2.5 hover:bg-surface-container-low/50 ${
                        voided ? "opacity-60" : ""
                      }`}
                    >
                      <span className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-surface-container ${tone}`}>
                        <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-label-lg ${
                            voided ? "text-on-surface-variant line-through" : "text-on-surface"
                          }`}
                        >
                          {charge.description}
                        </p>
                        <p className="flex flex-wrap items-center gap-1 truncate text-label-sm text-outline">
                          <span>
                            {charge.quantity} × {formatIDR(charge.unit_price)} •{" "}
                            {formatDateTime(charge.created_at)}
                          </span>
                          {voided ? (
                            <span
                              title={
                                charge.void_reason
                                  ? `Void: ${charge.void_reason}`
                                  : "Tagihan di-void"
                              }
                              className="inline-flex items-center gap-0.5 rounded-full bg-error-container px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-on-error-container"
                            >
                              <Ban className="h-3 w-3" /> VOID
                            </span>
                          ) : null}
                          {rebate ? (
                            <span
                              title={charge.description}
                              className="inline-flex items-center gap-0.5 rounded-full bg-error-container px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-on-error-container"
                            >
                              <Undo2 className="h-3 w-3" /> REBATE
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <div className="flex-shrink-0 text-right">
                        <p
                          className={`tnum text-label-lg font-semibold ${
                            voided
                              ? "text-on-surface-variant line-through"
                              : rebate
                                ? "text-error"
                                : "text-on-surface"
                          }`}
                        >
                          {formatIDR(charge.amount + charge.tax_amount)}
                        </p>
                        {charge.tax_amount > 0 ? (
                          <p className="text-[10px] text-outline">incl. {formatIDR(charge.tax_amount)} pajak</p>
                        ) : null}
                      </div>
                      <div className="flex w-full flex-shrink-0 items-center justify-end gap-1.5 lg:w-auto">
                        {locked && !voided ? (
                          <span
                            title="Posting hari lalu — hanya pemindahan folio yang diizinkan"
                            className="inline-flex items-center gap-1 rounded-full bg-surface-container px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-on-surface-variant"
                          >
                            <Lock className="h-3 w-3" /> Terkunci
                          </span>
                        ) : null}
                        {canVoid ? (
                          <button
                            type="button"
                            onClick={() => setVoidTarget(charge)}
                            title="Void tagihan hari ini (wajib alasan)"
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-error-container px-2 text-[10px] font-bold uppercase tracking-wide text-on-error-container transition hover:opacity-80"
                          >
                            <Ban className="h-3 w-3" /> Void
                          </button>
                        ) : null}
                        {canRebate ? (
                          <button
                            type="button"
                            onClick={() => setRebateTarget(charge)}
                            title="Rebate — potongan negatif dengan alasan"
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-surface-container px-2 text-[10px] font-bold uppercase tracking-wide text-on-surface transition hover:bg-surface-container-high"
                          >
                            <Undo2 className="h-3 w-3" /> Rebate
                          </button>
                        ) : null}
                        {canMoveFolio && !voided ? (
                          <FolioMoveButton
                            action={moveCharge}
                            field="chargeId"
                            id={charge.id}
                            target={target}
                          />
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                {windowCharges.length === 0 ? (
                  <p className="px-space-md py-8 text-center text-body-sm text-on-surface-variant">
                    Belum ada tagihan di {WINDOW_NAME[activeWindow]}.
                  </p>
                ) : null}
              </div>

              <div className="flex items-center justify-between border-t border-surface-container bg-surface-container-low px-space-md py-3">
                <span className="text-label-md text-on-surface">Subtotal {WINDOW_NAME[activeWindow]}</span>
                <span className="tnum text-headline-sm font-bold text-on-surface">
                  {formatIDR(activeSummary.chargesTotal)}
                </span>
              </div>
            </section>

            {/* Payments for active window */}
            <section className="rounded-xl bg-surface-container-lowest p-space-md shadow-md">
              <div className="mb-space-sm flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-headline-sm text-on-surface">Pembayaran {WINDOW_NAME[activeWindow]}</h2>
                  <span className="rounded-full bg-surface-container px-2 py-0.5 text-label-sm text-on-surface-variant">
                    {windowPayments.length} transaksi
                  </span>
                </div>
                <span className="flex items-center gap-0.5 text-label-sm text-tertiary">
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.9} /> Ledger
                </span>
              </div>
              <div className="flex flex-col gap-2">
                {windowPayments.map((payment) => {
                  const Icon = METHOD_ICON[payment.method] ?? CreditCard;
                  const refund = payment.is_refund || payment.method === "DEPOSIT_REFUND";
                  const locked = paymentLocked(payment);
                  const movable = payment.method !== "OTA_COLLECT";
                  const target: FolioWindow = payment.folio_window === "A" ? "B" : "A";
                  const sequence = payments.findIndex((item) => item.id === payment.id) + 1;
                  return (
                    <div
                      key={payment.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-container-low p-space-sm"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full ${
                            refund ? "bg-error-container text-error" : "bg-tertiary-container/20 text-tertiary"
                          }`}
                        >
                          <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-label-lg text-on-surface">
                            {METHOD_LABEL[payment.method] ?? payment.method}
                            {locked ? <Lock className="ml-1 inline h-3 w-3 text-outline" /> : null}
                          </p>
                          <p className="truncate text-label-sm text-on-surface-variant">
                            {payment.reference ? `Ref: ${payment.reference} • ` : ""}
                            {formatDateTime(payment.created_at)}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-2">
                        <span className={`tnum text-body-lg font-bold ${refund ? "text-error" : "text-tertiary"}`}>
                          -{formatIDR(payment.amount)}
                        </span>
                        {canMoveFolio && movable ? (
                          <FolioMoveButton
                            action={movePayment}
                            field="paymentId"
                            id={payment.id}
                            target={target}
                          />
                        ) : null}
                        {canMoveFolio && !movable ? (
                          <span
                            title="Pembayaran OTA Collect terkunci di Folio Utama"
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-surface-container px-2 text-[10px] font-bold uppercase tracking-wide text-on-surface-variant"
                          >
                            <Lock className="h-3 w-3" /> OTA
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => {
                            setReceiptPayment(payment);
                            setReceiptSequence(sequence);
                          }}
                          aria-label={`Cetak kwitansi pembayaran ${formatIDR(payment.amount)}`}
                          title="Cetak kwitansi / DP"
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-container-lowest text-on-surface-variant shadow-sm transition hover:bg-surface-container hover:text-primary"
                        >
                          <Printer className="h-4 w-4" strokeWidth={1.9} />
                        </button>
                      </div>
                    </div>
                  );
                })}
                {windowPayments.length === 0 ? (
                  <p className="rounded-lg bg-surface-container-low px-3 py-6 text-center text-body-sm text-on-surface-variant">
                    Belum ada pembayaran di {WINDOW_NAME[activeWindow]}.
                  </p>
                ) : null}
              </div>
              <div className="mt-3 flex items-center justify-between rounded-lg bg-surface-container-low p-2.5">
                <span className="text-label-md text-on-surface">Sisa {WINDOW_NAME[activeWindow]}</span>
                <span
                  className={`tnum text-body-lg font-bold ${
                    activeSummary.balanceDue > 0 ? "text-error" : "text-tertiary"
                  }`}
                >
                  {formatIDR(activeSummary.balanceDue)}
                </span>
              </div>
              {summary.depositLiability > 0 ? (
                <div className="mt-2 flex items-start gap-3 rounded-lg bg-surface-container p-3">
                  <ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-secondary" strokeWidth={1.9} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-label-md font-bold text-on-secondary-container">Titipan Deposit Fisik</span>
                      <span className="tnum text-body-md font-bold text-secondary">
                        {formatIDR(summary.depositLiability)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-body-sm text-on-surface-variant">
                      Disimpan di laci kasir dan dikembalikan penuh saat penyerahan kunci.
                    </p>
                  </div>
                </div>
              ) : null}
            </section>

            {summary.otaReceivable ? (
              <p className="rounded-xl bg-surface-container-highest px-3 py-2 text-label-md text-secondary">
                Piutang OTA · {summary.otaReceivable.ota_name} · {formatIDR(summary.otaReceivable.amount)} ·{" "}
                {summary.otaReceivable.status}
              </p>
            ) : null}

            <ReservationTimeline entries={folio.timeline} timezone={timezone} />

            <section className="rounded-xl bg-surface-container-low p-space-md">
              <div className="mb-1.5 flex items-center gap-2">
                <Info className="h-[18px] w-[18px] text-primary" strokeWidth={1.9} />
                <h3 className="text-label-md font-bold text-on-surface">Catatan Operasional Resepsionis</h3>
              </div>
              <p className="text-body-sm leading-relaxed text-on-surface-variant">
                {reservation.notes ??
                  `Tamu dijadwalkan check-out ${formatDate(reservation.check_out)} pukul 12:00. Minta housekeeping memeriksa kelengkapan handuk dan kondisi minibar sebelum pengembalian deposit.`}
              </p>
            </section>
          </div>

          <aside className="flex flex-col gap-space-md lg:col-span-4 lg:sticky lg:top-20">
            {/* Cashier */}
            <section className="flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-md">
              <div className="flex items-center gap-1.5">
                <Wallet className="h-5 w-5 text-primary" strokeWidth={1.9} />
                <h2 className="text-headline-sm text-on-surface">Kasir &amp; Pelunasan</h2>
              </div>
              <div className="rounded-xl bg-surface-container-low p-space-md text-center">
                <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">
                  Total Sisa Harus Bayar
                </span>
                <p
                  className={`tnum mt-1 text-headline-lg font-extrabold tracking-tight ${
                    totalRemaining > 0 ? "text-error" : "text-tertiary"
                  }`}
                >
                  {formatIDR(totalRemaining)}
                </p>
                <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-surface-container">
                  <div className="h-full rounded-l-full bg-tertiary" style={{ width: `${paidPercent}%` }} />
                  <div className="h-full flex-1 rounded-r-full bg-error" />
                </div>
                <p className="mt-1 text-label-sm text-on-surface-variant">
                  Terbayar {Math.round(paidPercent)}% • {totalRemaining > 0 ? "Belum lunas" : "Lunas"}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setPaymentOpen(true)}
                disabled={!canCashier || isCheckedOut}
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-primary-container text-label-lg text-on-primary shadow-sm transition hover:bg-primary disabled:opacity-50"
              >
                <Wallet className="h-[18px] w-[18px]" strokeWidth={1.9} /> Catat Pembayaran
              </button>

              {reservation.status === "CONFIRMED" && canCashier ? (
                reservation.signature_path ? (
                  <ActionForm
                    action={checkIn}
                    submitLabel="Check-In Tamu"
                    submitIcon={<KeyRound className="h-[18px] w-[18px]" />}
                    pendingLabel="Check-in…"
                    submitClassName="flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-tertiary text-label-lg text-on-tertiary shadow-sm transition hover:bg-tertiary-container"
                  >
                    <input type="hidden" name="reservationId" value={reservation.id} />
                  </ActionForm>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSignatureOpen(true)}
                    className="flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-tertiary text-label-lg text-on-tertiary shadow-sm transition hover:bg-tertiary-container"
                  >
                    <PenLine className="h-[18px] w-[18px]" /> Tanda Tangan &amp; Check-In
                  </button>
                )
              ) : null}

              {reservation.status === "CONFIRMED" && canCashier && !reservation.signature_path ? (
                <p className="rounded-lg bg-secondary-fixed/50 px-3 py-2 text-center text-label-sm text-on-secondary-fixed-variant">
                  Tanda tangan tamu wajib diisi sebelum Check-In.
                </p>
              ) : null}

              {needsSameDayNightCharge ? (
                <div className="rounded-xl border border-secondary/30 bg-secondary-fixed/50 p-3">
                  <p className="text-label-md font-bold text-on-secondary-fixed-variant">
                    Belum ada posting malam
                  </p>
                  <p className="mt-0.5 text-body-sm text-on-surface-variant">
                    Tamu check-out sebelum Night Audit. Posting 1 malam kamar (buku{" "}
                    {formatDate(postingDate)}) lalu selesaikan check-out.
                  </p>
                  <ActionForm
                    action={postRoomNightAndCheckOut}
                    className="mt-2"
                    submitLabel="Posting 1 Malam & Check-Out"
                    submitIcon={<LogOut className="h-[18px] w-[18px]" />}
                    pendingLabel="Memproses…"
                    submitClassName="flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-secondary text-label-lg text-on-secondary shadow-sm transition hover:opacity-90"
                    onSuccess={goToDeparturesAfterCheckout}
                  >
                    <input type="hidden" name="reservationId" value={reservation.id} />
                  </ActionForm>
                </div>
              ) : null}

              {canCheckout ? (
                checkoutBlocked ? (
                  <div className="rounded-lg bg-error-container px-3 py-2 text-center text-label-sm text-on-error-container">
                    <LockKeyhole className="mx-auto mb-1 h-4 w-4" />
                    Sisa tagihan {formatIDR(totalRemaining)} belum lunas. Check-out standar terkunci.
                  </div>
                ) : (
                  <ActionForm
                    action={checkOut}
                    submitLabel="Check-out Tamu"
                    submitIcon={<LogOut className="h-[18px] w-[18px]" />}
                    pendingLabel="Check-out…"
                    submitClassName="flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-tertiary text-label-lg text-on-tertiary shadow-sm transition hover:bg-tertiary-container"
                    onSuccess={goToDeparturesAfterCheckout}
                  >
                    <input type="hidden" name="reservationId" value={reservation.id} />
                  </ActionForm>
                )
              ) : null}

              {canCheckout && checkoutBlocked && canForceCheckout ? (
                <button
                  type="button"
                  onClick={() => setForceOpen(true)}
                  className="flex h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-error/40 bg-surface-container-lowest text-label-md text-error transition hover:bg-error-container/40"
                >
                  <ShieldAlert className="h-[18px] w-[18px]" /> Force Check-Out (Tagihan Gantung)
                </button>
              ) : null}

              {canCheckout ? (
                <p className="text-center text-label-sm text-on-surface-variant">
                  {checkoutBlocked
                    ? "* Lunasi kedua folio atau gunakan Force Check-Out atas persetujuan Owner."
                    : `* Check-out menandai kamar ${room?.room_number ?? "—"} sebagai Kotor`}
                </p>
              ) : null}
            </section>

            {/* Guest profile & blacklist */}
            <section className="flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-md">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <UserCog className="h-5 w-5 text-primary" strokeWidth={1.9} />
                  <h2 className="text-headline-sm text-on-surface">Profil Tamu</h2>
                </div>
                {guest.is_blacklisted ? <Badge tone="rose">BLACKLIST</Badge> : <Badge tone="emerald">Clear</Badge>}
              </div>
              <dl className="space-y-1 text-body-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-on-surface-variant">Nama</dt>
                  <dd className="truncate text-on-surface">{guest.full_name}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-on-surface-variant">Telepon</dt>
                  <dd className="text-on-surface">{guest.phone ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="flex-shrink-0 text-on-surface-variant">Alamat</dt>
                  <dd className="min-w-0 text-right text-on-surface">{guest.address ?? "—"}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-on-surface-variant">TTD Tamu</dt>
                  <dd className="flex min-w-0 items-center gap-2">
                    {reservation.signed_at ? (
                      <>
                        <span className="truncate text-tertiary">
                          ✓ {formatDateTime(reservation.signed_at, timezone)}
                        </span>
                        {reservation.signature_path && canCashier ? (
                          <button
                            type="button"
                            onClick={() => void openSignature()}
                            className="flex-shrink-0 rounded-md bg-surface-container-low px-2 py-0.5 text-label-sm text-primary transition hover:bg-surface-container"
                          >
                            Lihat TTD
                          </button>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-on-surface-variant">Belum ditandatangani</span>
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-on-surface-variant">KTP / Passport</dt>
                  <dd className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-on-surface">{guest.id_number ?? "—"}</span>
                    {guest.id_card_path && canCashier ? (
                      <button
                        type="button"
                        onClick={openKtpPreview}
                        className="flex-shrink-0 rounded-md bg-surface-container-low px-2 py-0.5 text-label-sm text-primary transition hover:bg-surface-container"
                      >
                        Lihat KTP
                      </button>
                    ) : null}
                  </dd>
                </div>
              </dl>
              {guest.is_blacklisted ? (
                <p className="rounded-lg bg-error-container px-3 py-2 text-body-sm text-on-error-container">
                  {guest.blacklist_reason ?? "Tanpa alasan tercatat."}
                </p>
              ) : null}
              {canForceCheckout ? (
                <ActionForm
                  action={toggleGuestBlacklist}
                  submitLabel={guest.is_blacklisted ? "Cabut Blacklist" : "Tandai Blacklist"}
                  submitClassName={
                    guest.is_blacklisted
                      ? "inline-flex h-9 w-full items-center justify-center rounded-lg bg-surface-container-low px-3 text-label-md text-on-surface transition hover:bg-surface-container"
                      : "inline-flex h-9 w-full items-center justify-center rounded-lg bg-error-container px-3 text-label-md text-on-error-container transition hover:opacity-90"
                  }
                >
                  <input type="hidden" name="guestId" value={guest.id} />
                  <input type="hidden" name="reservationId" value={reservation.id} />
                  <input type="hidden" name="blacklisted" value={guest.is_blacklisted ? "0" : "1"} />
                  {guest.is_blacklisted ? null : (
                    <Field label="Alasan blacklist">
                      <textarea
                        className={inputClass}
                        name="blacklistReason"
                        rows={2}
                        placeholder="Contoh: meninggalkan tagihan, merusak properti…"
                        required
                      />
                    </Field>
                  )}
                </ActionForm>
              ) : (
                <p className="text-label-sm text-on-surface-variant">
                  Hanya Owner / staf dengan izin Settings yang dapat mengubah blacklist.
                </p>
              )}
            </section>

            <section className="flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-md">
              <h2 className="text-headline-sm text-on-surface">Posting Biaya Baru</h2>
              <div className="grid grid-cols-2 gap-2">
                {folio.addonItems.slice(0, 6).map((item) => {
                  const Icon = CATEGORY_ICON[item.category] ?? ReceiptText;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openAddOn(item.id)}
                      disabled={!canCashier || isCheckedOut}
                      className="flex flex-col gap-1 rounded-lg bg-surface-container-low p-2.5 text-left transition hover:bg-surface-container disabled:opacity-50"
                    >
                      <Icon className="h-4 w-4 text-on-surface-variant" strokeWidth={1.9} />
                      <span className="truncate text-label-md text-on-surface">{item.name}</span>
                      <span className="text-label-sm text-on-surface-variant">
                        {formatIDR(item.unit_price)}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => openAddOn()}
                  disabled={!canCashier || isCheckedOut}
                  className="flex flex-col gap-1 rounded-lg border border-dashed border-outline-variant bg-surface-container-lowest p-2.5 text-left transition hover:bg-surface-container-low disabled:opacity-50"
                >
                  <Plus className="h-4 w-4 text-on-surface-variant" strokeWidth={1.9} />
                  <span className="text-label-md text-on-surface">Input Manual</span>
                  <span className="text-label-sm text-on-surface-variant">Biaya insidental</span>
                </button>
              </div>
              <p className="text-label-sm text-on-surface-variant">
                Katalog aktif dikelola di Settings → Katalog Add-On.
              </p>
            </section>

            <section className="rounded-xl bg-surface-container-low p-space-md">
              <div className="mb-1.5 flex items-center gap-2">
                <Building2 className="h-[18px] w-[18px] text-primary" strokeWidth={1.9} />
                <h3 className="text-label-md font-bold text-on-surface">Informasi Reservasi</h3>
              </div>
              <dl className="space-y-1 text-body-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-on-surface-variant">Check-in</dt>
                  <dd className="text-on-surface">{formatDate(reservation.check_in)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-on-surface-variant">Check-out</dt>
                  <dd className="text-on-surface">{formatDate(reservation.check_out)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-on-surface-variant">Malam</dt>
                  <dd className="text-on-surface">{reservation.nights}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-on-surface-variant">Sumber</dt>
                  <dd className="text-on-surface">
                    {formatBookingSource(reservation.source, reservation.ota_name)}
                  </dd>
                </div>
              </dl>
              {canCashier && reservation.status !== "CHECKED_OUT" ? (
                <button
                  type="button"
                  onClick={() => setExtendOpen(true)}
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-surface-container text-label-md text-on-surface transition hover:bg-surface-container-high"
                >
                  <CalendarClock className="h-[18px] w-[18px] text-primary" strokeWidth={1.9} />
                  Extend / Ubah Check-out
                </button>
              ) : null}
            </section>
          </aside>
        </div>
      </div>

      {/* Sticky mobile checkout bar */}
      {reservation.status === "IN_HOUSE" ? (
        <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 bg-surface-container-lowest/95 px-margin-mobile py-2.5 shadow-[0_-4px_16px_rgba(11,28,48,0.06)] backdrop-blur-md lg:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-shrink-0">
              <span className="block text-label-sm uppercase tracking-wider text-on-surface-variant">
                Sisa Harus Bayar
              </span>
              <span className="tnum block truncate text-headline-sm font-bold tracking-tight text-error">
                {formatIDR(totalRemaining)}
              </span>
            </div>
            <div className="flex flex-1 items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setPaymentOpen(true)}
                disabled={!canCashier}
                className="flex h-11 flex-shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-surface-container px-2.5 text-label-sm text-on-surface transition active:bg-surface-container-high disabled:opacity-50"
              >
                <Wallet className="h-4 w-4 text-primary" strokeWidth={1.9} /> Catat Bayar
              </button>
              {needsSameDayNightCharge ? (
                <ActionForm
                  action={postRoomNightAndCheckOut}
                  className="flex-1"
                  submitLabel="1 Malam & Check-Out"
                  submitIcon={<LogOut className="h-[18px] w-[18px]" />}
                  pendingLabel="Memproses…"
                  submitClassName="flex h-11 w-full items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-secondary px-2.5 text-label-sm text-on-secondary"
                  onSuccess={goToDeparturesAfterCheckout}
                >
                  <input type="hidden" name="reservationId" value={reservation.id} />
                </ActionForm>
              ) : canCheckout ? (
                checkoutBlocked ? (
                  canForceCheckout ? (
                    <button
                      type="button"
                      onClick={() => setForceOpen(true)}
                      className="flex h-11 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-error-container px-2.5 text-label-sm text-on-error-container"
                    >
                      <ShieldAlert className="h-[18px] w-[18px]" /> Force Out
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPaymentOpen(true)}
                      title={`Lunasi sisa ${formatIDR(totalRemaining)} untuk check-out`}
                      className="flex h-11 flex-1 cursor-not-allowed items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-surface-variant px-2.5 text-label-sm text-on-surface-variant opacity-80"
                    >
                      <LockKeyhole className="h-[18px] w-[18px]" /> Check-out
                    </button>
                  )
                ) : (
                  <ActionForm
                    action={checkOut}
                    className="flex-1"
                    submitLabel="Check-out"
                    submitIcon={<LogOut className="h-[18px] w-[18px]" />}
                    pendingLabel="Check-out…"
                    submitClassName={`${primaryButton} h-11 whitespace-nowrap px-2.5 text-label-sm`}
                    onSuccess={goToDeparturesAfterCheckout}
                  >
                    <input type="hidden" name="reservationId" value={reservation.id} />
                  </ActionForm>
                )
              ) : null}
            </div>
          </div>
          <p className="mt-1 text-center text-[10px] text-error">
            {checkoutBlocked
              ? `* Sisa tagihan ${formatIDR(totalRemaining)} belum lunas`
              : `* Check-out akan menandai kamar ${room?.room_number ?? "—"} sebagai Kotor untuk housekeeping`}
          </p>
        </div>
      ) : null}

      <AddOnSheet
        open={addOnOpen}
        onClose={() => setAddOnOpen(false)}
        reservationId={reservation.id}
        defaultWindow={activeWindow}
        showSecondWindow={showFolioB}
        onRevealSecondWindow={revealFolioB}
        addonItems={folio.addonItems}
        presetAddonId={addOnPreset}
        taxConfig={{
          pb1Rate: Number(folio.property.pb1_rate),
          serviceChargeEnabled: folio.property.service_charge_enabled,
          serviceChargeRate: Number(folio.property.service_charge_rate),
          taxMode: folio.property.tax_mode,
        }}
      />
      <ExtendStaySheet
        open={extendOpen}
        onClose={() => setExtendOpen(false)}
        reservationId={reservation.id}
        checkIn={reservation.check_in}
        checkOut={reservation.check_out}
      />
      <RoomMoveSheet
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        reservation={reservation}
        currentRoom={room}
        currentRoomType={roomType}
        targets={folio.moveTargets}
      />
      <EditReservationSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        reservation={reservation}
        guest={guest}
        rooms={folio.rooms}
        roomTypes={folio.roomTypes}
        ratePlans={folio.ratePlans}
        mealPlans={folio.mealPlans}
        property={folio.property}
        reservationBlocks={folio.reservationBlocks}
        postedNightDates={postedNightDates}
        onOpenMove={() => {
          setEditOpen(false);
          setMoveOpen(true);
        }}
      />
      <PaymentSheet
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        reservationId={reservation.id}
        otaName={reservation.ota_name}
        defaultWindow={activeWindow}
        showSecondWindow={showFolioB}
        onRevealSecondWindow={revealFolioB}
        folioA={summary.folioA}
        folioB={summary.folioB}
      />
      <VoidChargeSheet
        open={voidTarget !== null}
        onClose={() => setVoidTarget(null)}
        reservationId={reservation.id}
        charge={voidTarget}
        businessDate={postingDate}
      />

      <RebateChargeSheet
        open={rebateTarget !== null}
        onClose={() => setRebateTarget(null)}
        reservationId={reservation.id}
        charge={rebateTarget}
      />

      <ForceCheckoutSheet
        open={forceOpen}
        onClose={() => setForceOpen(false)}
        reservationId={reservation.id}
        balanceDue={totalRemaining}
      />
      <InvoiceSheet
        open={invoiceOpen}
        onClose={() => setInvoiceOpen(false)}
        folio={folio}
        showSecondWindow={showFolioB}
      />
      <RegistrationCardSheet
        open={registrationCardOpen}
        onClose={() => setRegistrationCardOpen(false)}
        folio={folio}
      />
      <ReservationConfirmationSheet
        open={confirmationOpen}
        onClose={() => setConfirmationOpen(false)}
        folio={folio}
      />
      <PaymentReceiptSheet
        open={receiptPayment !== null}
        onClose={() => setReceiptPayment(null)}
        folio={folio}
        payment={receiptPayment}
        sequence={receiptSequence}
      />

      {reservation.status === "CONFIRMED" ? (
        <CheckInSignatureModal
          open={signatureOpen}
          onClose={() => setSignatureOpen(false)}
          reservationId={reservation.id}
          summary={{
            propertyName: folio.property.name,
            guestName: guest.full_name,
            roomNumber: room?.room_number ?? "—",
            roomType: roomType.name,
            checkIn: reservation.check_in,
            checkOut: reservation.check_out,
            nights: reservation.nights,
            totalAmount: Number(reservation.total_amount),
            ota: isOtaReservation(reservation),
            houseRules: resolveHouseRules(folio.property.house_rules),
          }}
          onCheckedIn={() => router.refresh()}
        />
      ) : null}

      {signatureViewOpen ? (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center lg:items-center lg:p-space-lg"
          role="dialog"
          aria-modal="true"
          aria-label="Tanda tangan tamu"
        >
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => setSignatureViewOpen(false)}
            className="fade-in absolute inset-0 bg-inverse-surface/50 backdrop-blur-[2px]"
          />
          <div className="sheet-in relative flex max-h-[90vh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-2xl bg-surface-container-lowest p-space-md shadow-xl lg:max-w-lg lg:rounded-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="flex items-center gap-1.5 text-headline-sm text-on-surface">
                  <PenLine className="h-5 w-5 text-primary" strokeWidth={1.9} /> Tanda Tangan Tamu
                </h2>
                <p className="truncate text-body-sm text-on-surface-variant">
                  {guest.full_name}
                  {reservation.signed_at
                    ? ` • ${formatDateTime(reservation.signed_at, timezone)}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSignatureViewOpen(false)}
                aria-label="Tutup"
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-space-sm flex-1 overflow-y-auto">
              {signatureLoading ? (
                <p className="rounded-lg bg-surface-container-low px-3 py-6 text-center text-body-sm text-on-surface-variant">
                  Membuka tanda tangan…
                </p>
              ) : signatureError ? (
                <p className="rounded-lg bg-error-container px-3 py-2 text-body-sm text-on-error-container">
                  {signatureError}
                </p>
              ) : signatureUrl ? (
                // Signed URL from the private bucket — next/image cannot optimise it.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={signatureUrl}
                  alt={`Tanda tangan ${guest.full_name}`}
                  className="w-full rounded-xl bg-white object-contain"
                />
              ) : null}
            </div>

            <p className="mt-2 text-label-sm text-outline">
              Tautan privat berlaku 5 menit. Tanda tangan disimpan di bucket privat `guest-signatures`.
            </p>
          </div>
        </div>
      ) : null}

      {ktpOpen ? (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center lg:items-center lg:p-space-lg"
          role="dialog"
          aria-modal="true"
          aria-label="Foto KTP tamu"
        >
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => setKtpOpen(false)}
            className="fade-in absolute inset-0 bg-inverse-surface/50 backdrop-blur-[2px]"
          />
          <div className="sheet-in relative flex max-h-[90vh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-2xl bg-surface-container-lowest p-space-md shadow-xl lg:max-w-lg lg:rounded-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="flex items-center gap-1.5 text-headline-sm text-on-surface">
                  <CreditCard className="h-5 w-5 text-primary" strokeWidth={1.9} /> Foto KTP
                </h2>
                <p className="truncate text-body-sm text-on-surface-variant">{guest.full_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setKtpOpen(false)}
                aria-label="Tutup"
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-space-sm flex-1 overflow-y-auto">
              {ktpLoading ? (
                <p className="rounded-lg bg-surface-container-low px-3 py-6 text-center text-body-sm text-on-surface-variant">
                  Membuka foto KTP…
                </p>
              ) : ktpError ? (
                <p className="rounded-lg bg-error-container px-3 py-2 text-body-sm text-on-error-container">
                  {ktpError}
                </p>
              ) : ktpUrl ? (
                // Signed URL from the private bucket — next/image cannot optimise it.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={ktpUrl}
                  alt={`Foto KTP ${guest.full_name}`}
                  className="w-full rounded-xl bg-surface-container object-contain"
                />
              ) : null}
            </div>

            <p className="mt-2 text-label-sm text-outline">
              Tautan privat berlaku 5 menit. Foto disimpan terkompresi di bucket privat `guest-ids`.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function WindowKpi({
  window,
  data,
  active,
  onSelect,
}: {
  window: FolioWindow;
  data: FolioWindowSummary;
  active: boolean;
  onSelect: (window: FolioWindow) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(window)}
      aria-pressed={active}
      className={`flex-1 rounded-xl p-3 text-left shadow-sm transition lg:p-space-md ${
        active ? "bg-primary-fixed ring-1 ring-primary-container" : "bg-surface-container-lowest hover:bg-surface-container-low"
      }`}
    >
      <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">{WINDOW_NAME[window]}</span>
      <p className={`tnum mt-1 text-headline-sm font-bold lg:text-headline-md ${data.balanceDue > 0 ? "text-error" : "text-tertiary"}`}>
        {formatIDR(data.balanceDue)}
      </p>
      <p className="mt-0.5 text-label-sm text-outline">{data.chargeCount} tagihan • sisa</p>
    </button>
  );
}

function FolioWindowTab({
  window,
  data,
  active,
  onSelect,
  onClose,
  closeDisabled = false,
}: {
  window: FolioWindow;
  data: FolioWindowSummary;
  active: boolean;
  onSelect: () => void;
  onClose?: () => void;
  closeDisabled?: boolean;
}) {
  const closeHint = closeDisabled
    ? "Pindahkan semua item ke Folio Utama terlebih dahulu"
    : "Tutup Folio Kedua";
  return (
    <div
      className={`flex flex-1 items-center rounded-lg transition ${
        active ? "bg-surface-container-lowest shadow-sm" : "text-on-surface-variant hover:text-on-surface"
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={active}
        className="flex min-w-0 flex-1 flex-col items-start gap-0.5 px-3 py-2 text-left"
      >
        <span className={`text-label-md font-bold ${active ? "text-primary" : ""}`}>{WINDOW_NAME[window]}</span>
        <span className="w-full truncate text-label-sm">
          {data.chargeCount} tagihan • {formatIDR(data.balanceDue)}
        </span>
      </button>
      {onClose ? (
        <span title={closeHint} className="mr-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label={closeHint}
            className="flex h-6 w-6 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container hover:text-error disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-on-surface-variant"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      ) : null}
    </div>
  );
}

function FolioMoveButton({
  action,
  field,
  id,
  target,
}: {
  action: (state: Awaited<ActionState>, formData: FormData) => Promise<ActionState>;
  field: "chargeId" | "paymentId";
  id: string;
  target: FolioWindow;
}) {
  return (
    <ActionForm
      action={action}
      className="contents"
      submitLabel={`Pindah ke ${WINDOW_NAME[target]}`}
      pendingLabel="Memindah…"
      submitIcon={<ArrowLeftRight className="h-3.5 w-3.5" />}
      submitClassName="inline-flex h-8 items-center gap-1 rounded-lg bg-surface-container-lowest px-2 text-[10px] font-bold text-primary shadow-sm transition hover:bg-surface-container"
    >
      <input type="hidden" name={field} value={id} />
      <input type="hidden" name="folioWindow" value={target} />
    </ActionForm>
  );
}

function WindowSelector({
  value,
  onChange,
  showSecondWindow = true,
  onRevealSecondWindow,
}: {
  value: FolioWindow;
  onChange: (window: FolioWindow) => void;
  showSecondWindow?: boolean;
  onRevealSecondWindow?: () => void;
}) {
  const options: FolioWindow[] = showSecondWindow ? ["A", "B"] : ["A"];
  return (
    <div>
      <span className={labelClass}>Target folio</span>
      <div className={`grid gap-1.5 ${showSecondWindow ? "grid-cols-2" : "grid-cols-1"}`}>
        {options.map((window) => (
          <button
            key={window}
            type="button"
            onClick={() => onChange(window)}
            className={`h-9 rounded-lg text-label-sm transition ${
              value === window
                ? "bg-primary-container text-on-primary shadow-sm"
                : "bg-surface-container-low text-on-surface-variant"
            }`}
          >
            {WINDOW_NAME[window]}
          </button>
        ))}
      </div>
      {showSecondWindow ? null : onRevealSecondWindow ? (
        <button
          type="button"
          onClick={() => {
            onRevealSecondWindow();
            onChange("B");
          }}
          className="mt-1.5 flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-dashed border-outline-variant text-label-sm text-primary transition hover:bg-surface-container-low"
        >
          <Plus className="h-3.5 w-3.5" /> Folio Kedua
        </button>
      ) : null}
    </div>
  );
}

function AddOnSheet({
  open,
  onClose,
  reservationId,
  defaultWindow,
  showSecondWindow,
  onRevealSecondWindow,
  addonItems,
  presetAddonId,
  taxConfig,
}: {
  open: boolean;
  onClose: () => void;
  reservationId: string;
  defaultWindow: FolioWindow;
  showSecondWindow: boolean;
  onRevealSecondWindow: () => void;
  addonItems: AddonItem[];
  presetAddonId: string | null;
  taxConfig: ChargeConfig;
}) {
  const [selectedId, setSelectedId] = useState<string>("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [category, setCategory] = useState<ChargeCategory>("OTHER");
  const [taxBehavior, setTaxBehavior] = useState<AddonTaxBehavior>("FOLLOW_PROPERTY");
  const [window, setWindow] = useState<FolioWindow>(defaultWindow);

  const selectedItem = addonItems.find((item) => item.id === selectedId) ?? null;
  const isManual = selectedItem === null;

  useEffect(() => {
    if (!open) return;
    setWindow(defaultWindow);
    const preset = addonItems.find((item) => item.id === presetAddonId) ?? addonItems[0];
    if (preset) {
      setSelectedId(preset.id);
      setDescription(preset.name);
      setPrice(String(preset.unit_price));
      setQuantity("1");
      setCategory(preset.category);
      setTaxBehavior(preset.tax_behavior);
    } else {
      setSelectedId("");
      setDescription("");
      setPrice("");
      setQuantity("1");
      setCategory("OTHER");
      setTaxBehavior("FOLLOW_PROPERTY");
    }
  }, [open, defaultWindow, presetAddonId, addonItems]);

  const selectCatalog = (value: string) => {
    if (value === "" || value === "manual") {
      setSelectedId("");
      setDescription("");
      setPrice("");
      setCategory("OTHER");
      setTaxBehavior("FOLLOW_PROPERTY");
      return;
    }
    const item = addonItems.find((entry) => entry.id === value);
    if (!item) return;
    setSelectedId(item.id);
    setDescription(item.name);
    setPrice(String(item.unit_price));
    setCategory(item.category);
    setTaxBehavior(item.tax_behavior);
  };

  const amount = Math.round((Number(price) || 0) * (Number(quantity) || 0) * 100) / 100;
  const tax = isManual || taxBehavior === "NETT" ? 0 : addOnTax(amount, taxConfig);
  const total = Math.round((amount + tax) * 100) / 100;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Tambah Tagihan"
      subtitle="Pilih dari katalog add-on atau input manual"
    >
      <ActionForm action={addCharge} submitLabel="Simpan ke Folio" pendingLabel="Menyimpan…" onSuccess={onClose}>
        <input type="hidden" name="reservationId" value={reservationId} />
        <input type="hidden" name="folioWindow" value={window} />
        <input type="hidden" name="addonItemId" value={selectedItem?.id ?? ""} />
        <input type="hidden" name="category" value={selectedItem?.category ?? category} />
        <input type="hidden" name="taxBehavior" value={selectedItem?.tax_behavior ?? taxBehavior} />

        <WindowSelector
          value={window}
          onChange={setWindow}
          showSecondWindow={showSecondWindow}
          onRevealSecondWindow={onRevealSecondWindow}
        />

        <Field
          label="Pilih dari Katalog Add-On"
          hint="Item aktif diambil dari Settings → Katalog Add-On. Pilih Input Manual untuk biaya di luar katalog."
        >
          <select
            className={inputClass}
            value={selectedItem?.id ?? "manual"}
            onChange={(event) => selectCatalog(event.target.value)}
          >
            {addonItems.length === 0 ? (
              <option value="manual">Belum ada item katalog — Input Manual</option>
            ) : null}
            {addonItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} • {formatIDR(item.unit_price)} •{" "}
                {item.tax_behavior === "NETT" ? "NETT" : "Ikuti pajak"}
              </option>
            ))}
            <option value="manual">Input Manual (Custom)</option>
          </select>
        </Field>

        {selectedItem ? (
          <div className="flex flex-wrap items-center justify-between gap-1 rounded-lg bg-surface-container-low px-3 py-2 text-label-sm">
            <span className="font-semibold text-on-surface">
              {ADDON_CATEGORY_LABEL[selectedItem.category] ?? selectedItem.category}
            </span>
            <span className="text-on-surface-variant">
              {selectedItem.tax_behavior === "NETT"
                ? "Harga Pas (tanpa pajak tambahan)"
                : "Ikuti PB1 & Service properti"}
            </span>
          </div>
        ) : (
          <Field label="Kategori Biaya">
            <select
              className={inputClass}
              value={category}
              onChange={(event) => setCategory(event.target.value as ChargeCategory)}
            >
              {MANUAL_CATEGORIES.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label="Deskripsi">
          <input
            className={inputClass}
            name="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={isManual ? "Contoh: sewa payung, denda kerusakan…" : undefined}
            required
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Harga satuan">
            <input
              className={inputClass}
              name="unitPrice"
              inputMode="numeric"
              value={price}
              onChange={(event) => setPrice(event.target.value.replace(/[^\d]/g, ""))}
              required
            />
          </Field>
          <Field label="Jumlah">
            <input
              className={inputClass}
              type="number"
              name="quantity"
              min={1}
              step={1}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </Field>
        </div>
        <div className="rounded-lg bg-surface-container-low px-3 py-2 text-label-sm">
          <div className="flex justify-between">
            <span className="text-on-surface-variant">Subtotal</span>
            <span className="tnum text-on-surface">{formatIDR(amount)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-on-surface-variant">
              {isManual || taxBehavior === "FOLLOW_PROPERTY" ? "Service + PB1" : "Pajak (NETT)"}
            </span>
            <span className="tnum text-on-surface">{formatIDR(tax)}</span>
          </div>
          <div className="mt-1 flex justify-between border-t border-surface-container pt-1 font-semibold">
            <span className="text-on-surface">Total</span>
            <span className="tnum text-on-surface">{formatIDR(total)}</span>
          </div>
        </div>
        <p className="text-body-sm text-on-surface-variant">
          {isManual
            ? "Input manual mengikuti konfigurasi PB1 & service properti saat diposting."
            : taxBehavior === "NETT"
              ? "Harga pas: tidak ada tambahan service charge atau PB1."
              : "Service charge dan PB1 mengikuti snapshot konfigurasi pajak properti saat diposting."}
        </p>
      </ActionForm>
    </BottomSheet>
  );
}

function ExtendStaySheet({
  open,
  onClose,
  reservationId,
  checkIn,
  checkOut,
}: {
  open: boolean;
  onClose: () => void;
  reservationId: string;
  checkIn: string;
  checkOut: string;
}) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Extend / Ubah Check-out"
      subtitle="Malam tambahan diposting otomatis saat Night Audit. Tidak ada void atau double posting."
    >
      <ActionForm action={updateCheckOut} submitLabel="Simpan Tanggal Check-out">
        <input type="hidden" name="reservationId" value={reservationId} />
        <Field label="Check-out baru">
          <input
            type="date"
            name="checkOut"
            required
            defaultValue={checkOut}
            min={addDays(checkIn, 1)}
            className={inputClass}
          />
        </Field>
      </ActionForm>
    </BottomSheet>
  );
}

function PaymentSheet({
  open,
  onClose,
  reservationId,
  otaName,
  defaultWindow,
  showSecondWindow,
  onRevealSecondWindow,
  folioA,
  folioB,
}: {
  open: boolean;
  onClose: () => void;
  reservationId: string;
  otaName: string | null;
  defaultWindow: FolioWindow;
  showSecondWindow: boolean;
  onRevealSecondWindow: () => void;
  folioA: FolioWindowSummary;
  folioB: FolioWindowSummary;
}) {
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [window, setWindow] = useState<FolioWindow>(defaultWindow);
  const [isRefund, setIsRefund] = useState(false);
  const balanceDue = window === "A" ? folioA.balanceDue : folioB.balanceDue;
  const refundMode = isRefund || method === "DEPOSIT_REFUND";
  const availableMethods = refundMode
    ? PAYMENT_METHODS.filter((item) => REFUND_METHODS.includes(item.key))
    : PAYMENT_METHODS;

  useEffect(() => {
    if (open) {
      setWindow(defaultWindow);
      setIsRefund(false);
      setMethod("CASH");
    }
  }, [open, defaultWindow]);

  useEffect(() => {
    if (refundMode && !REFUND_METHODS.includes(method)) setMethod("CASH");
  }, [refundMode, method]);

  return (
    <BottomSheet open={open} onClose={onClose} title="Catat Pembayaran" subtitle="Kasir, city ledger & refund">
      <ActionForm
        action={recordPayment}
        submitLabel={refundMode ? "Catat Refund" : "Simpan Pembayaran"}
        pendingLabel="Menyimpan…"
        onSuccess={onClose}
      >
        <input type="hidden" name="reservationId" value={reservationId} />
        <input type="hidden" name="method" value={method} />
        <input type="hidden" name="folioWindow" value={window} />
        <input type="hidden" name="isRefund" value={refundMode ? "1" : ""} />

        <WindowSelector
          value={window}
          onChange={setWindow}
          showSecondWindow={showSecondWindow}
          onRevealSecondWindow={onRevealSecondWindow}
        />

        <label className="flex items-start gap-2 rounded-xl bg-surface-container-low px-3 py-2.5 text-label-md text-on-surface">
          <input
            type="checkbox"
            checked={refundMode}
            onChange={(event) => setIsRefund(event.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-outline-variant text-primary"
          />
          <span>
            Catat Refund (uang kembali ke tamu)
            <span className="block text-label-sm text-on-surface-variant">
              Deposit / kelebihan bayar dikembalikan. Refund tunai otomatis mengurangi ekspektasi
              kas laci pada shift aktif.
            </span>
          </span>
        </label>

        <div>
          <span className={labelClass}>Metode</span>
          <div className="grid grid-cols-3 gap-1.5">
            {availableMethods.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setMethod(item.key)}
                className={`h-9 rounded-lg text-label-sm transition ${
                  method === item.key
                    ? "bg-primary-container text-on-primary shadow-sm"
                    : "bg-surface-container-low text-on-surface-variant"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {refundMode ? (
          <Field label="Alasan refund (wajib)">
            <input
              className={inputClass}
              name="refundReason"
              required
              placeholder="Deposit dikembalikan saat check-out, kelebihan bayar, dll."
            />
          </Field>
        ) : null}
        {method === "CITY_LEDGER" && !refundMode ? (
          <p className="rounded-lg bg-surface-container-highest px-3 py-2 text-body-sm text-secondary">
            Ditagihkan ke perusahaan / corporate / OTA (City Ledger AR). Tidak menambah uang laci;
            Finance menagih lewat menu Piutang.
          </p>
        ) : null}
        {method === "OTA_COLLECT" ? (
          <p className="rounded-lg bg-surface-container-highest px-3 py-2 text-body-sm text-secondary">
            Membuat piutang UNSETTLED untuk {otaName ?? "OTA"}, diselesaikan Finance → Piutang OTA.
          </p>
        ) : null}
        {method === "DEPOSIT" ? (
          <p className="rounded-lg bg-surface-container-high px-3 py-2 text-body-sm text-on-surface-variant">
            Deposit dicatat sebagai liabilitas sampai diaplikasikan ke tagihan saat check-out.
          </p>
        ) : null}

        <div>
          <span className={labelClass}>Jumlah</span>
          <div className="flex items-center rounded-xl bg-surface-container-low px-3 py-2.5 transition focus-within:bg-surface-container-lowest focus-within:ring-2 focus-within:ring-primary">
            <span className="select-none pr-2 text-label-lg text-on-surface-variant">Rp</span>
            <input
              key={window}
              name="amount"
              inputMode="numeric"
              defaultValue={balanceDue > 0 ? String(balanceDue) : ""}
              placeholder="0"
              required
              className="tnum w-full bg-transparent text-label-lg font-bold text-on-surface outline-none placeholder:text-outline-variant"
            />
          </div>
        </div>
        <Field label="Referensi">
          <input className={inputClass} name="reference" placeholder="Ref transfer, QRIS id, nama OTA…" />
        </Field>
        <Field label="Catatan">
          <input className={inputClass} name="notes" placeholder="Opsional" />
        </Field>
        <div className="rounded-lg bg-surface-container-low px-3 py-2 text-body-sm text-on-surface-variant">
          Sisa {WINDOW_NAME[window]} {formatIDR(balanceDue)} • pembayaran tunai terhubung ke shift aktif.
        </div>
      </ActionForm>
    </BottomSheet>
  );
}

function VoidChargeSheet({
  open,
  onClose,
  reservationId,
  charge,
  businessDate,
}: {
  open: boolean;
  onClose: () => void;
  reservationId: string;
  charge: FolioCharge | null;
  businessDate: string;
}) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Void Tagihan"
      subtitle="Koreksi hari ini — tagihan tetap tersimpan sebagai jejak audit."
    >
      {charge ? (
        <ActionForm
          action={voidFolioCharge}
          submitLabel="Konfirmasi Void"
          pendingLabel="Memproses…"
          submitClassName="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-error px-4 text-label-lg text-on-error shadow-sm transition hover:opacity-90 disabled:opacity-60"
          onSuccess={onClose}
        >
          <input type="hidden" name="chargeId" value={charge.id} />
          <input type="hidden" name="reservationId" value={reservationId} />
          <div className="flex items-start gap-2 rounded-xl bg-error-container px-3 py-2 text-body-sm text-on-error-container">
            <Ban className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span>
              <strong>{charge.description}</strong> sebesar{" "}
              {formatIDR(charge.amount + charge.tax_amount)} akan di-void dan tidak lagi dihitung di
              folio. Baris tetap tersimpan dengan alasan dan nama Anda.
            </span>
          </div>
          <Field label="Alasan Void (wajib)">
            <textarea
              className={inputClass}
              name="reason"
              rows={3}
              required
              placeholder="Contoh: salah input kategori, tamu sudah bayar di OTA, double posting…"
            />
          </Field>
          <p className="text-body-sm text-on-surface-variant">
            Hanya tagihan bertanggal buku {formatDate(businessDate)} yang dapat di-void. Tagihan dari
            tanggal buku yang sudah ditutup harus memakai Rebate.
          </p>
        </ActionForm>
      ) : null}
    </BottomSheet>
  );
}

function RebateChargeSheet({
  open,
  onClose,
  reservationId,
  charge,
}: {
  open: boolean;
  onClose: () => void;
  reservationId: string;
  charge: FolioCharge | null;
}) {
  const gross = charge ? Math.round((charge.amount + charge.tax_amount) * 100) / 100 : 0;
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Rebate Tagihan"
      subtitle="Potongan negatif — dipakai untuk tanggal buku yang sudah ditutup."
    >
      {charge ? (
        <ActionForm
          action={rebateFolioCharge}
          submitLabel="Simpan Rebate"
          pendingLabel="Menyimpan…"
          onSuccess={onClose}
        >
          <input type="hidden" name="chargeId" value={charge.id} />
          <input type="hidden" name="reservationId" value={reservationId} />
          <div className="flex items-start gap-2 rounded-xl bg-surface-container-low px-3 py-2 text-body-sm text-on-surface-variant">
            <Undo2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-error" />
            <span>
              <strong>{charge.description}</strong> • nilai tagihan {formatIDR(gross)}. Rebate
              mengurangi folio sebesar nominal yang Anda isi.
            </span>
          </div>
          <Field label="Nominal Rebate (Rp)" hint="Boleh sebagian dari nilai tagihan.">
            <input
              className={inputClass}
              name="amount"
              inputMode="numeric"
              defaultValue={String(gross)}
              required
            />
          </Field>
          <Field label="Alasan Rebate (wajib)">
            <textarea
              className={inputClass}
              name="reason"
              rows={3}
              required
              placeholder="Contoh: kompensasi komplain, potongan late check-out, goodwill tamu VIP…"
            />
          </Field>
        </ActionForm>
      ) : null}
    </BottomSheet>
  );
}

function ForceCheckoutSheet({
  open,
  onClose,
  reservationId,
  balanceDue,
}: {
  open: boolean;
  onClose: () => void;
  reservationId: string;
  balanceDue: number;
}) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Force Check-Out (Tagihan Gantung)"
      subtitle="Hanya Owner / Settings. Wajib alasan tertulis."
    >
      <ActionForm
        action={forceCheckOut}
        submitLabel="Konfirmasi Force Check-Out"
        pendingLabel="Memproses…"
        submitClassName="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-error px-4 text-label-lg text-on-error shadow-sm transition hover:opacity-90 disabled:opacity-60"
        onSuccess={onClose}
      >
        <input type="hidden" name="reservationId" value={reservationId} />
        <div className="flex items-start gap-2 rounded-xl bg-error-container px-3 py-2 text-body-sm text-on-error-container">
          <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>
            Tamu akan di-check-out dengan sisa tagihan <strong>{formatIDR(balanceDue)}</strong>. Kamar langsung
            menjadi DIRTY dan tagihan pindah ke Finance → Tagihan Gantung.
          </span>
        </div>
        <Field label="Alasan Force Check-Out (wajib)">
          <textarea
            className={inputClass}
            name="forceCheckoutReason"
            rows={3}
            placeholder="Contoh: tamu kabur, kartu kredit ditolak, disetujui Owner…"
            required
          />
        </Field>
      </ActionForm>
    </BottomSheet>
  );
}
