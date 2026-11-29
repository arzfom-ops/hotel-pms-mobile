"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Banknote,
  BedDouble,
  Building2,
  CheckCircle2,
  Clock3,
  CreditCard,
  Hotel,
  Info,
  Landmark,
  LogOut,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  ShieldCheck,
  Undo2,
  Wallet,
  Wine,
  Wrench,
} from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Field } from "@/components/ui/primitives";
import { inputClass, labelClass, primaryButton } from "@/components/styles";
import { can } from "@/lib/permissions";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { buildReceiptText, buildWhatsAppLink } from "@/lib/receipt";
import type { ChargeCategory, FolioCharge, FolioData, PaymentMethod } from "@/lib/types";
import { addCharge, checkOut, recordPayment } from "@/app/actions/bookings";

const ADD_ONS: { category: ChargeCategory; label: string; description: string; price: number }[] = [
  { category: "EXTRA_BED", label: "Extra Bed", description: "Extra bed", price: 150000 },
  { category: "EARLY_CHECKOUT", label: "Early Check-out", description: "Early check-out fee", price: 200000 },
  { category: "LATE_CHECKOUT", label: "Late Check-out", description: "Late check-out fee", price: 150000 },
  { category: "FNB", label: "F&B", description: "Food & beverage", price: 50000 },
  { category: "MINIBAR", label: "Minibar", description: "Minibar", price: 35000 },
  { category: "LAUNDRY", label: "Laundry", description: "Laundry service", price: 25000 },
];

const PAYMENT_METHODS: { key: PaymentMethod; label: string }[] = [
  { key: "CASH", label: "Cash" },
  { key: "TRANSFER", label: "Transfer" },
  { key: "QRIS", label: "QRIS" },
  { key: "OTA_COLLECT", label: "OTA Collect" },
  { key: "DEPOSIT", label: "Deposit" },
  { key: "DEPOSIT_REFUND", label: "Refund" },
];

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
  OTA_COLLECT: Building2,
  DEPOSIT: ShieldCheck,
  DEPOSIT_REFUND: Undo2,
};

const METHOD_LABEL: Record<string, string> = {
  CASH: "Tunai",
  TRANSFER: "Transfer Bank",
  QRIS: "QRIS",
  OTA_COLLECT: "OTA Collect",
  DEPOSIT: "Deposit Jaminan",
  DEPOSIT_REFUND: "Pengembalian Deposit",
};

export function FolioClient({
  folio,
  permissions,
  created,
}: {
  folio: FolioData;
  permissions: string[];
  created: boolean;
}) {
  const [addOnOpen, setAddOnOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const { reservation, guest, room, roomType, summary, charges, payments } = folio;

  const canCashier = can(permissions, "fo.actions");
  const canCheckout = canCashier && reservation.status === "IN_HOUSE";
  const checkoutBlocked = summary.balanceDue > 0 && !summary.hasOtaCollect;
  const paidPercent = summary.chargesTotal > 0
    ? Math.min(100, Math.round((summary.paymentsReceived / summary.chargesTotal) * 1000) / 10)
    : 0;

  const receiptText = useMemo(() => buildReceiptText(folio), [folio]);
  const waLink = useMemo(() => buildWhatsAppLink(guest.phone, receiptText), [guest.phone, receiptText]);
  const statusLabel = reservation.status.replaceAll("_", " ");

  return (
    <div className="pb-32 lg:pb-12">
      {/* ===================== DESKTOP (>= lg) ===================== */}
      <div className="hidden lg:flex lg:flex-col lg:gap-space-md">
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
                <h1 className="text-headline-lg tracking-tight text-on-surface">
                  Folio • Kamar {room?.room_number ?? "—"}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-container-high px-2.5 py-0.5 text-label-sm uppercase tracking-wide text-primary">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
                  {statusLabel}
                </span>
              </div>
              <p className="mt-0.5 truncate text-body-md text-on-surface-variant">
                {guest.full_name} • {roomType.name} •{" "}
                <span className="font-mono text-label-md">{reservation.code}</span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {waLink ? (
              <a
                href={waLink}
                target="_blank"
                rel="noreferrer"
                className="flex h-10 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-md text-tertiary shadow-sm transition hover:bg-surface-container"
              >
                <MessageCircle className="h-[18px] w-[18px]" strokeWidth={1.9} /> Kirim WA
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => window.print()}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-md text-on-surface shadow-sm transition hover:bg-surface-container"
            >
              <Printer className="h-[18px] w-[18px]" strokeWidth={1.9} /> Cetak Invoice
            </button>
            <button
              type="button"
              onClick={() => setAddOnOpen(true)}
              disabled={!canCashier || reservation.status === "CHECKED_OUT"}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-primary-container px-3.5 text-label-md text-on-primary shadow-sm transition hover:bg-primary disabled:opacity-50"
            >
              <Plus className="h-[18px] w-[18px]" /> Tambah Add-on
            </button>
            <button
              type="button"
              onClick={() => setPaymentOpen(true)}
              disabled={!canCashier || reservation.status === "CHECKED_OUT"}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-md text-on-surface shadow-sm transition hover:bg-surface-container disabled:opacity-50"
            >
              <Wallet className="h-[18px] w-[18px] text-primary" strokeWidth={1.9} /> Catat Bayar
            </button>
          </div>
        </div>

        {created ? (
          <p className="flex items-center gap-2 rounded-xl bg-tertiary-fixed px-3 py-2 text-label-md text-on-tertiary-fixed">
            <CheckCircle2 className="h-4 w-4" /> Reservasi dibuat. Biaya kamar sudah masuk ke folio.
          </p>
        ) : null}

        {reservation.status === "CONFIRMED" ? (
          <p className="flex items-center gap-2 rounded-xl bg-surface-container-high px-3 py-2 text-label-md text-on-surface-variant">
            <Info className="h-4 w-4 flex-shrink-0 text-primary" /> Tamu belum check-in — proses dari Today
            → Arrivals.
          </p>
        ) : null}

        {/* KPI row */}
        <div className="grid grid-cols-2 gap-space-md lg:grid-cols-4">
          <div className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
            <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">
              Tagihan Bruto
            </span>
            <p className="tnum mt-1 text-headline-md font-bold text-on-surface">{formatIDR(summary.chargesTotal)}</p>
            <p className="mt-0.5 text-label-sm text-outline">{charges.length} rincian tagihan</p>
          </div>
          <div className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
            <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">Terbayar</span>
            <p className="tnum mt-1 text-headline-md font-bold text-tertiary">{formatIDR(summary.paymentsReceived)}</p>
            <p className="mt-0.5 text-label-sm text-outline">{Math.round(paidPercent)}% dari tagihan</p>
          </div>
          <div className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
            <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">Deposit Jaminan</span>
            <p className="tnum mt-1 text-headline-md font-bold text-secondary">{formatIDR(summary.depositLiability)}</p>
            <p className="mt-0.5 text-label-sm text-outline">Liabilitas fisik kasir</p>
          </div>
          <div className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
            <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">Sisa Tagihan</span>
            <p className={`tnum mt-1 text-headline-md font-bold ${summary.balanceDue > 0 ? "text-error" : "text-tertiary"}`}>
              {formatIDR(summary.balanceDue)}
            </p>
            <p className="mt-0.5 text-label-sm text-outline">
              {summary.balanceDue > 0 ? "Wajib lunas sebelum check-out" : "Lunas"}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-space-lg lg:grid-cols-12">
          <div className="flex flex-col gap-space-md lg:col-span-8">
            {/* Itemised charges */}
            <section className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-md">
              <header className="flex items-center justify-between border-b border-surface-container px-space-md py-3">
                <div>
                  <h2 className="text-headline-sm text-on-surface">Rincian Layanan &amp; Kamar</h2>
                  <p className="text-label-sm text-on-surface-variant">{charges.length} rincian tagihan tercatat</p>
                </div>
                {canCashier && reservation.status !== "CHECKED_OUT" ? (
                  <button
                    type="button"
                    onClick={() => setAddOnOpen(true)}
                    className="flex h-8 items-center gap-1 rounded-lg bg-surface-container-low px-2.5 text-label-sm text-primary transition hover:bg-surface-container"
                  >
                    <Plus className="h-4 w-4" /> Item Baru
                  </button>
                ) : null}
              </header>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-surface-container-low text-label-sm uppercase tracking-wide text-on-surface-variant">
                      <th className="px-space-md py-2.5 font-semibold">Deskripsi</th>
                      <th className="px-space-md py-2.5 text-center font-semibold">Qty</th>
                      <th className="hidden px-space-md py-2.5 text-right font-semibold xl:table-cell">Harga</th>
                      <th className="hidden px-space-md py-2.5 text-right font-semibold xl:table-cell">Pajak</th>
                      <th className="px-space-md py-2.5 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-container">
                    {charges.map((charge) => {
                      const Icon = CATEGORY_ICON[charge.category] ?? ReceiptText;
                      const tone = CATEGORY_TONE[charge.category] ?? "text-on-surface-variant";
                      return (
                        <tr key={charge.id} className="hover:bg-surface-container-low/50">
                          <td className="px-space-md py-2.5">
                            <div className="flex items-center gap-2.5">
                              <span className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-surface-container ${tone}`}>
                                <Icon className="h-4 w-4" strokeWidth={1.9} />
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-label-lg text-on-surface">{charge.description}</p>
                                <p className="text-label-sm text-outline">{formatDateTime(charge.created_at)}</p>
                              </div>
                            </div>
                          </td>
                          <td className="tnum px-space-md py-2.5 text-center text-body-sm text-on-surface-variant">
                            {charge.quantity}
                          </td>
                          <td className="tnum hidden px-space-md py-2.5 text-right text-body-sm text-on-surface-variant xl:table-cell">
                            {formatIDR(charge.unit_price)}
                          </td>
                          <td className="tnum hidden px-space-md py-2.5 text-right text-body-sm text-on-surface-variant xl:table-cell">
                            {formatIDR(charge.tax_amount)}
                          </td>
                          <td className="tnum px-space-md py-2.5 text-right text-label-lg font-semibold text-on-surface">
                            {formatIDR(charge.amount + charge.tax_amount)}
                          </td>
                        </tr>
                      );
                    })}
                    {charges.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-space-md py-6 text-center text-body-sm text-on-surface-variant">
                          Belum ada tagihan diposting.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                  <tfoot>
                    <tr className="bg-surface-container-low">
                      <td colSpan={2} className="px-space-md py-3 text-right text-label-lg text-on-surface">
                        Subtotal Tagihan Folio
                      </td>
                      <td className="hidden xl:table-cell" />
                      <td className="hidden xl:table-cell" />
                      <td className="tnum px-space-md py-3 text-right text-headline-sm font-bold text-on-surface">
                        {formatIDR(summary.chargesTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            {/* Payments ledger */}
            <section className="rounded-xl bg-surface-container-lowest p-space-md shadow-md">
              <div className="mb-space-sm flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-headline-sm text-on-surface">Riwayat Pembayaran &amp; Titipan</h2>
                  <span className="rounded-full bg-surface-container px-2 py-0.5 text-label-sm text-on-surface-variant">
                    {payments.length} Transaksi
                  </span>
                </div>
                <span className="flex items-center gap-0.5 text-label-sm text-tertiary">
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.9} /> Terverifikasi
                </span>
              </div>
              <div className="flex flex-col gap-2">
                {payments.map((payment) => {
                  const Icon = METHOD_ICON[payment.method] ?? CreditCard;
                  const refund = payment.method === "DEPOSIT_REFUND";
                  return (
                    <div
                      key={payment.id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-surface-container-low p-space-sm"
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
                          </p>
                          <p className="truncate text-label-sm text-on-surface-variant">
                            {payment.reference ? `Ref: ${payment.reference} • ` : ""}
                            {formatDateTime(payment.created_at)}
                          </p>
                        </div>
                      </div>
                      <span className={`tnum flex-shrink-0 text-body-lg font-bold ${refund ? "text-error" : "text-tertiary"}`}>
                        -{formatIDR(payment.amount)}
                      </span>
                    </div>
                  );
                })}
                {payments.length === 0 ? (
                  <p className="rounded-lg bg-surface-container-low px-3 py-6 text-center text-body-sm text-on-surface-variant">
                    Belum ada pembayaran tercatat.
                  </p>
                ) : null}
              </div>
              {summary.depositLiability > 0 ? (
                <div className="mt-2 flex items-start gap-3 rounded-lg bg-surface-container p-space-sm">
                  <ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-secondary" strokeWidth={1.9} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-label-md font-bold text-on-secondary-container">
                        Titipan Deposit Fisik
                      </span>
                      <span className="tnum text-body-md font-bold text-secondary">
                        {formatIDR(summary.depositLiability)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-body-sm text-on-surface-variant">
                      Disimpan di laci kasir dan dikembalikan penuh saat penyerahan kunci serta pengecekan
                      minibar selesai.
                    </p>
                  </div>
                </div>
              ) : null}
            </section>

            {/* Operational notes */}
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
            <section className="flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-md">
              <div className="flex items-center gap-1.5">
                <Wallet className="h-5 w-5 text-primary" strokeWidth={1.9} />
                <h2 className="text-headline-sm text-on-surface">Kasir &amp; Pelunasan</h2>
              </div>
              <div className="rounded-xl bg-surface-container-low p-space-md text-center">
                <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">
                  Sisa Harus Bayar
                </span>
                <p
                  className={`tnum mt-1 text-headline-lg font-extrabold tracking-tight ${
                    summary.balanceDue > 0 ? "text-error" : "text-tertiary"
                  }`}
                >
                  {formatIDR(summary.balanceDue)}
                </p>
                <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-surface-container">
                  <div className="h-full rounded-l-full bg-tertiary" style={{ width: `${paidPercent}%` }} />
                  <div className="h-full flex-1 rounded-r-full bg-error" />
                </div>
                <p className="mt-1 text-label-sm text-on-surface-variant">
                  Terbayar {Math.round(paidPercent)}% • {summary.balanceDue > 0 ? "Belum lunas" : "Lunas"}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setPaymentOpen(true)}
                disabled={!canCashier || reservation.status === "CHECKED_OUT"}
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-primary-container text-label-lg text-on-primary shadow-sm transition hover:bg-primary disabled:opacity-50"
              >
                <Wallet className="h-[18px] w-[18px]" strokeWidth={1.9} /> Catat Pembayaran
              </button>

              {canCheckout ? (
                checkoutBlocked ? (
                  <button
                    type="button"
                    onClick={() => setPaymentOpen(true)}
                    className="flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-surface-variant text-label-md text-on-surface-variant opacity-90"
                  >
                    <LogOut className="h-[18px] w-[18px]" /> Lunasi dulu untuk Check-out
                  </button>
                ) : (
                  <ActionForm
                    action={checkOut}
                    submitLabel="Check-out Tamu"
                    submitIcon={<LogOut className="h-[18px] w-[18px]" />}
                    pendingLabel="Check-out…"
                    submitClassName="flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-tertiary text-label-lg text-on-tertiary shadow-sm transition hover:bg-tertiary-container"
                  >
                    <input type="hidden" name="reservationId" value={reservation.id} />
                  </ActionForm>
                )
              ) : null}

              {canCheckout ? (
                <p className="text-center text-label-sm text-error">
                  {checkoutBlocked
                    ? `* Lunasi sisa ${formatIDR(summary.balanceDue)} untuk menyelesaikan check-out`
                    : `* Check-out menandai kamar ${room?.room_number ?? "—"} sebagai Kotor`}
                </p>
              ) : null}
            </section>

            <section className="flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-md">
              <h2 className="text-headline-sm text-on-surface">Posting Biaya Baru</h2>
              <div className="grid grid-cols-2 gap-2">
                {ADD_ONS.map((item) => {
                  const Icon = CATEGORY_ICON[item.category] ?? ReceiptText;
                  return (
                    <button
                      key={item.category}
                      type="button"
                      onClick={() => setAddOnOpen(true)}
                      disabled={!canCashier || reservation.status === "CHECKED_OUT"}
                      className="flex flex-col gap-1 rounded-lg bg-surface-container-low p-2.5 text-left transition hover:bg-surface-container disabled:opacity-50"
                    >
                      <Icon className="h-4 w-4 text-on-surface-variant" strokeWidth={1.9} />
                      <span className="text-label-md text-on-surface">{item.label}</span>
                      <span className="text-label-sm text-on-surface-variant">{formatIDR(item.price)}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {summary.otaReceivable ? (
              <p className="rounded-xl bg-surface-container-highest px-3 py-2 text-label-md text-secondary">
                Piutang OTA · {summary.otaReceivable.ota_name} ·{" "}
                {formatIDR(summary.otaReceivable.amount)} · {summary.otaReceivable.status}
              </p>
            ) : null}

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
                  <dd className="text-on-surface">{reservation.ota_name ?? reservation.source}</dd>
                </div>
              </dl>
            </section>
          </aside>
        </div>
      </div>

      {/* ===================== MOBILE (< lg) — unchanged ===================== */}
      <div className="space-y-4 lg:hidden">
      {/* Sub navigation header */}
      <div className="flex items-center justify-between gap-2 pb-1">
        <div className="flex min-w-0 items-center gap-1">
          <Link
            href="/dashboard"
            aria-label="Kembali"
            className="-ml-1 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container-low hover:text-on-surface"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="flex min-w-0 flex-col">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-headline-sm tracking-tight text-on-surface">
                Folio • Kamar {room?.room_number ?? "—"}
              </span>
              <span className="inline-flex flex-shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-surface-container-high px-2 py-0.5 text-label-sm uppercase tracking-wide text-primary">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
                {statusLabel}
              </span>
            </div>
            <p className="truncate text-body-sm text-on-surface-variant">
              {guest.full_name} <span className="text-outline">•</span> {roomType.name}
            </p>
          </div>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1">
          {waLink ? (
            <a
              href={waLink}
              target="_blank"
              rel="noreferrer"
              aria-label="Kirim tagihan via WhatsApp"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-tertiary-container/15 text-tertiary transition active:scale-90"
            >
              <MessageCircle className="h-[19px] w-[19px]" strokeWidth={1.9} />
            </a>
          ) : (
            <span className={`flex h-9 w-9 items-center justify-center rounded-full bg-surface-container-low text-outline opacity-50`}>
              <MessageCircle className="h-[19px] w-[19px]" strokeWidth={1.9} />
            </span>
          )}
          <button
            type="button"
            aria-label="Cetak struk"
            onClick={() => window.print()}
            className="flex h-9 w-9 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container active:scale-90"
          >
            <Printer className="h-5 w-5" strokeWidth={1.8} />
          </button>
        </div>
      </div>

      {created ? (
        <p className="flex items-center gap-2 rounded-xl bg-tertiary-fixed px-3 py-2 text-label-md text-on-tertiary-fixed">
          <CheckCircle2 className="h-4 w-4" /> Reservasi dibuat. Biaya kamar sudah masuk ke folio.
        </p>
      ) : null}

      {reservation.status === "CONFIRMED" ? (
        <p className="flex items-center gap-2 rounded-xl bg-surface-container-high px-3 py-2 text-label-md text-on-surface-variant">
          <Info className="h-4 w-4 flex-shrink-0 text-primary" /> Tamu belum check-in — proses dari Today → Arrivals.
        </p>
      ) : null}

      {/* Financial summary */}
      <section className="relative overflow-hidden rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
        <div className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-primary-fixed/30 blur-2xl" />
        <div className="flex items-start justify-between gap-2 pb-space-sm">
          <div className="min-w-0">
            <span className="block text-label-md uppercase tracking-wider text-on-surface-variant">
              Total Tagihan Bruto
            </span>
            <div className="tnum mt-0.5 truncate text-headline-lg-mobile font-extrabold tracking-tight text-on-surface">
              {formatIDR(summary.chargesTotal)}
            </div>
          </div>
          <span
            className={`inline-flex flex-shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-label-sm shadow-sm ${
              summary.balanceDue > 0 ? "bg-error-container text-error" : "bg-tertiary-fixed text-tertiary"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${summary.balanceDue > 0 ? "bg-error" : "bg-tertiary"}`} />
            {summary.balanceDue > 0 ? "Belum Lunas" : "Lunas"}
          </span>
        </div>

        <div className="mb-space-sm grid grid-cols-3 gap-2 rounded-lg bg-surface-container-low p-space-sm">
          <div className="flex min-w-0 flex-col">
            <span className="text-label-sm text-on-surface-variant">Terbayar (DP)</span>
            <span className="tnum mt-0.5 truncate text-body-md font-bold text-tertiary">
              {formatIDR(summary.paymentsReceived)}
            </span>
            <span className="text-[10px] text-on-surface-variant">{paidPercent}% tagihan</span>
          </div>
          <div className="flex min-w-0 flex-col border-x border-surface-container px-1.5">
            <span className="text-label-sm text-secondary">Deposit Kunci</span>
            <span className="tnum mt-0.5 truncate text-body-md font-bold text-secondary">
              {formatIDR(summary.depositLiability)}
            </span>
            <span className="text-[10px] text-on-surface-variant">Jaminan fisik</span>
          </div>
          <div className="flex min-w-0 flex-col text-right">
            <span className="text-label-sm text-error">Sisa Tagihan</span>
            <span className="tnum mt-0.5 truncate text-body-md font-bold text-error">
              {formatIDR(summary.balanceDue)}
            </span>
            <span className="text-[10px] text-error/80">Wajib lunas</span>
          </div>
        </div>

        <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-container">
          <div className="h-full rounded-l-full bg-tertiary transition-all" style={{ width: `${paidPercent}%` }} />
          <div className="h-full flex-1 rounded-r-full bg-error" />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-label-sm text-on-surface-variant">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-tertiary" /> Terbayar {Math.round(paidPercent)}%
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-error" /> Sisa {Math.round(100 - paidPercent)}%
          </span>
        </div>
      </section>

      {/* Operational action pills */}
      <div className="no-scrollbar -mx-margin-mobile flex items-center gap-2 overflow-x-auto px-margin-mobile pb-1">
        <button
          type="button"
          onClick={() => setAddOnOpen(true)}
          disabled={!canCashier || reservation.status === "CHECKED_OUT"}
          className="flex h-10 flex-shrink-0 items-center gap-1.5 rounded-lg bg-primary-container px-3.5 text-label-md text-on-primary shadow-sm transition active:scale-95 disabled:opacity-50"
        >
          <Plus className="h-[18px] w-[18px]" /> Tambah Add-on
        </button>
        <button
          type="button"
          onClick={() => setPaymentOpen(true)}
          disabled={!canCashier || reservation.status === "CHECKED_OUT"}
          className="flex h-10 flex-shrink-0 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3 text-label-md text-on-surface shadow-sm transition active:bg-surface-container disabled:opacity-50"
        >
          <Wallet className="h-[18px] w-[18px] text-primary" strokeWidth={1.9} /> Catat Bayar
        </button>
        {waLink ? (
          <a
            href={waLink}
            target="_blank"
            rel="noreferrer"
            className="flex h-10 flex-shrink-0 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3 text-label-md text-on-surface shadow-sm"
          >
            <MessageCircle className="h-[18px] w-[18px] text-tertiary" strokeWidth={1.9} /> Tagihan WA
          </a>
        ) : null}
        <Link
          href="/rooms"
          className="flex h-10 flex-shrink-0 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3 text-label-md text-on-surface shadow-sm"
        >
          <BedDouble className="h-[18px] w-[18px] text-secondary" strokeWidth={1.9} /> Room Board
        </Link>
      </div>

      {/* Itemised charges */}
      <section className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
        <div className="flex items-start justify-between gap-2 pb-space-sm">
          <div className="min-w-0">
            <h2 className="text-headline-sm text-on-surface">Rincian Layanan &amp; Kamar</h2>
            <span className="text-label-sm text-on-surface-variant">
              {charges.length} rincian tagihan tercatat
            </span>
          </div>
          {canCashier && reservation.status !== "CHECKED_OUT" ? (
            <button
              type="button"
              onClick={() => setAddOnOpen(true)}
              className="flex h-8 flex-shrink-0 items-center gap-1 rounded-lg bg-surface-container-low px-2.5 text-label-sm text-primary transition hover:bg-surface-container active:scale-95"
            >
              <Plus className="h-4 w-4" /> Item Baru
            </button>
          ) : null}
        </div>

        <div className="flex flex-col gap-2.5">
          {charges.map((charge) => (
            <ChargeRow key={charge.id} charge={charge} />
          ))}
          {charges.length === 0 ? (
            <p className="rounded-lg bg-surface-container-low px-3 py-6 text-center text-body-sm text-on-surface-variant">
              Belum ada tagihan diposting.
            </p>
          ) : null}
        </div>

        <div className="mt-3 flex items-center justify-between rounded-lg bg-surface-container-low p-2.5">
          <div className="flex items-center gap-1.5">
            <ReceiptText className="h-[18px] w-[18px] text-primary" strokeWidth={1.9} />
            <span className="text-label-md text-on-surface">Subtotal Tagihan Folio</span>
          </div>
          <span className="tnum text-body-lg font-bold text-on-surface">{formatIDR(summary.chargesTotal)}</span>
        </div>
      </section>

      {/* Payment history */}
      <section className="rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
        <div className="pb-space-sm">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="whitespace-nowrap text-headline-sm text-on-surface">Riwayat Pembayaran</h2>
            <span className="flex-shrink-0 whitespace-nowrap rounded-full bg-surface-container px-2 py-0.5 text-label-sm text-on-surface-variant">
              {payments.length} Transaksi
            </span>
          </div>
          <span className="mt-1 flex items-center gap-0.5 text-label-sm text-tertiary">
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.9} /> Terverifikasi
          </span>
        </div>

        <div className="flex flex-col gap-2">
          {payments.map((payment) => {
            const Icon = METHOD_ICON[payment.method] ?? CreditCard;
            const refund = payment.method === "DEPOSIT_REFUND";
            return (
              <div key={payment.id} className="flex items-start justify-between gap-2 rounded-lg bg-surface-container-low p-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full ${
                      refund ? "bg-error-container text-error" : "bg-tertiary-container/20 text-tertiary"
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-body-md font-bold text-on-surface">
                      {METHOD_LABEL[payment.method] ?? payment.method}
                    </p>
                    <p className="truncate text-body-sm text-on-surface-variant">
                      {payment.reference ? `Ref: ${payment.reference} • ` : ""}
                      {formatDateTime(payment.created_at)}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-label-sm text-on-surface-variant">
                      <CheckCircle2 className="h-3 w-3 flex-shrink-0 text-tertiary" />
                      {payment.method === "OTA_COLLECT"
                        ? "Piutang OTA dicatat"
                        : payment.shift_id
                          ? "Terhubung ke shift kasir"
                          : "Di luar shift kasir"}
                    </p>
                  </div>
                </div>
                <div className="flex-shrink-0 text-right">
                  <span className={`tnum text-body-lg font-bold ${refund ? "text-error" : "text-tertiary"}`}>
                    -{formatIDR(payment.amount)}
                  </span>
                  <span className="block text-label-sm text-on-surface-variant">
                    {refund ? "Refund deposit" : "Kredit folio"}
                  </span>
                </div>
              </div>
            );
          })}
          {payments.length === 0 ? (
            <p className="rounded-lg bg-surface-container-low px-3 py-6 text-center text-body-sm text-on-surface-variant">
              Belum ada pembayaran tercatat.
            </p>
          ) : null}
        </div>

        {summary.depositLiability > 0 ? (
          <div className="mt-2 flex items-start gap-3 rounded-lg bg-surface-container p-3">
            <span className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-secondary-container/30 text-secondary">
              <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-label-md font-bold text-on-secondary-container">Titipan Deposit Fisik</span>
                <span className="tnum text-body-md font-bold text-secondary">{formatIDR(summary.depositLiability)}</span>
              </div>
              <p className="mt-0.5 text-body-sm text-on-surface-variant">
                Disimpan di laci kasir front desk dan dikembalikan penuh saat penyerahan kunci serta
                pengecekan minibar selesai.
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

      {/* Operational notes */}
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

      {/* Sticky checkout bar */}
      {reservation.status === "IN_HOUSE" ? (
        <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 bg-surface-container-lowest/95 px-margin-mobile py-2.5 shadow-[0_-4px_16px_rgba(11,28,48,0.06)] backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-shrink-0">
              <span className="block text-label-sm uppercase tracking-wider text-on-surface-variant">
                Sisa Harus Bayar
              </span>
              <span className="tnum block truncate text-headline-sm font-bold tracking-tight text-error">
                {formatIDR(summary.balanceDue)}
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
              {canCheckout ? (
                checkoutBlocked ? (
                  <button
                    type="button"
                    onClick={() => setPaymentOpen(true)}
                    title={`Lunasi sisa ${formatIDR(summary.balanceDue)} untuk check-out`}
                    className="flex h-11 flex-1 cursor-not-allowed items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-surface-variant px-2.5 text-label-sm text-on-surface-variant opacity-80"
                  >
                    <LogOut className="h-[18px] w-[18px]" /> Check-out
                  </button>
                ) : (
                  <ActionForm
                    action={checkOut}
                    className="flex-1"
                    submitLabel="Check-out"
                    submitIcon={<LogOut className="h-[18px] w-[18px]" />}
                    pendingLabel="Check-out…"
                    submitClassName={`${primaryButton} h-11 whitespace-nowrap px-2.5 text-label-sm`}
                  >
                    <input type="hidden" name="reservationId" value={reservation.id} />
                  </ActionForm>
                )
              ) : null}
            </div>
          </div>
          <p className="mt-1 text-center text-[10px] text-error">
            {checkoutBlocked
              ? `* Lunasi sisa ${formatIDR(summary.balanceDue)} untuk menyelesaikan check-out`
              : `* Check-out akan menandai kamar ${room?.room_number ?? "—"} sebagai Kotor untuk housekeeping`}
          </p>
        </div>
      ) : null}
      </div>

      <AddOnSheet open={addOnOpen} onClose={() => setAddOnOpen(false)} reservationId={reservation.id} />
      <PaymentSheet
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        reservationId={reservation.id}
        balanceDue={summary.balanceDue}
        otaName={reservation.ota_name}
      />
    </div>
  );
}

function ChargeRow({ charge }: { charge: FolioCharge }) {
  const Icon = CATEGORY_ICON[charge.category] ?? ReceiptText;
  const tone = CATEGORY_TONE[charge.category] ?? "text-on-surface-variant";
  const total = charge.amount + charge.tax_amount;

  return (
    <div className="flex items-start justify-between gap-2 rounded-lg bg-surface-container-low/50 p-2.5">
      <div className="flex min-w-0 items-start gap-2.5">
        <span
          className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-surface-container ${tone}`}
        >
          <Icon className="h-5 w-5" strokeWidth={1.9} />
        </span>
        <div className="min-w-0">
          <p className="text-body-md font-semibold leading-snug text-on-surface">{charge.description}</p>
          <p className="truncate text-body-sm text-on-surface-variant">
            {charge.quantity} × {formatIDR(charge.unit_price)}
          </p>
          <p className="mt-0.5 truncate text-label-sm text-outline">{formatDateTime(charge.created_at)}</p>
        </div>
      </div>
      <div className="flex-shrink-0 pl-2 text-right">
        <p className="tnum text-body-md font-bold text-on-surface">{formatIDR(total)}</p>
        {charge.tax_amount > 0 ? (
          <p className="text-[10px] text-outline">incl. {formatIDR(charge.tax_amount)} pajak</p>
        ) : null}
      </div>
    </div>
  );
}

function AddOnSheet({
  open,
  onClose,
  reservationId,
}: {
  open: boolean;
  onClose: () => void;
  reservationId: string;
}) {
  const [selected, setSelected] = useState(ADD_ONS[0]);
  const [price, setPrice] = useState(String(ADD_ONS[0].price));
  const [description, setDescription] = useState(ADD_ONS[0].description);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Tambah Add-on / Biaya"
      subtitle="Pilih pesanan tambahan untuk folio tamu"
    >
      <ActionForm action={addCharge} submitLabel="Simpan ke Folio" pendingLabel="Menyimpan…" onSuccess={onClose}>
        <input type="hidden" name="reservationId" value={reservationId} />
        <input type="hidden" name="category" value={selected.category} />

        <div className="grid grid-cols-2 gap-2">
          {ADD_ONS.map((item) => {
            const Icon = CATEGORY_ICON[item.category] ?? ReceiptText;
            const active = selected.category === item.category;
            return (
              <button
                key={item.category}
                type="button"
                onClick={() => {
                  setSelected(item);
                  setPrice(String(item.price));
                  setDescription(item.description);
                }}
                className={`flex flex-col gap-1 rounded-lg p-2.5 text-left transition active:scale-95 ${
                  active
                    ? "bg-primary-fixed ring-2 ring-primary-container"
                    : "bg-surface-container-low hover:bg-surface-container"
                }`}
              >
                <Icon
                  className={`h-5 w-5 ${active ? "text-primary-container" : "text-on-surface-variant"}`}
                  strokeWidth={1.9}
                />
                <span className="text-label-md text-on-surface">{item.label}</span>
                <span className="text-label-sm text-on-surface-variant">{formatIDR(item.price)}</span>
              </button>
            );
          })}
        </div>

        <Field label="Deskripsi">
          <input
            className={inputClass}
            name="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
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
            <input className={inputClass} type="number" name="quantity" min={1} step={1} defaultValue={1} />
          </Field>
        </div>
        <p className="text-body-sm text-on-surface-variant">
          Service charge dan PB1 mengikuti snapshot konfigurasi pajak properti saat diposting.
        </p>
      </ActionForm>
    </BottomSheet>
  );
}

function PaymentSheet({
  open,
  onClose,
  reservationId,
  balanceDue,
  otaName,
}: {
  open: boolean;
  onClose: () => void;
  reservationId: string;
  balanceDue: number;
  otaName: string | null;
}) {
  const [method, setMethod] = useState<PaymentMethod>("CASH");

  return (
    <BottomSheet open={open} onClose={onClose} title="Catat Pembayaran" subtitle="Kasir & ledger deposit">
      <ActionForm
        action={recordPayment}
        submitLabel={method === "DEPOSIT_REFUND" ? "Catat Refund" : "Simpan Pembayaran"}
        pendingLabel="Menyimpan…"
        onSuccess={onClose}
      >
        <input type="hidden" name="reservationId" value={reservationId} />
        <input type="hidden" name="method" value={method} />

        <div>
          <span className={labelClass}>Metode</span>
          <div className="grid grid-cols-3 gap-1.5">
            {PAYMENT_METHODS.map((item) => (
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
          Sisa tagihan {formatIDR(balanceDue)} • pembayaran tunai terhubung ke shift aktif.
        </div>
      </ActionForm>
    </BottomSheet>
  );
}
