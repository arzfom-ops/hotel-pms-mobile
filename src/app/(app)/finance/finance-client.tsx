"use client";

import { useState } from "react";
import {
  ArrowRight,
  Banknote,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileText,
  Landmark,
  Lock,
  LockKeyhole,
  MoonStar,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Field, SectionTitle } from "@/components/ui/primitives";
import { inputClass, primaryButton, smallButton } from "@/components/styles";
import { can } from "@/lib/permissions";
import { formatDate, formatDateTime, formatIDR, formatTime, shiftTypeLabel } from "@/lib/format";
import type { FinanceData, Shift } from "@/lib/types";
import { recordHangingPayment, settleReceivable, verifyShift } from "@/app/actions/finance";
import { NightAuditPanel } from "./night-audit-panel";
import { CashDropList, CashDropSheet } from "@/components/finance/cash-drop-sheet";
import { CloseShiftSheet } from "@/components/finance/close-shift-sheet";
import { OpenShiftSheet } from "@/components/finance/open-shift-sheet";
import { ShiftReportSheet } from "@/components/finance/shift-report-sheet";
import { ShiftSummaryButton } from "@/components/finance/shift-summary-button";

type Tab = "shift" | "ota" | "hanging" | "night";

export function FinanceClient({ data }: { data: FinanceData }) {
  const [tab, setTab] = useState<Tab>("shift");
  const [otaFilter, setOtaFilter] = useState<string>("all");
  const [settleTarget, setSettleTarget] = useState<FinanceData["receivables"][number] | null>(null);
  const [hangingTarget, setHangingTarget] = useState<FinanceData["hangingBills"][number] | null>(null);
  const [hangingMethod, setHangingMethod] = useState("CASH");
  const [verifyTarget, setVerifyTarget] = useState<Shift | null>(null);
  const [openShiftOpen, setOpenShiftOpen] = useState(false);
  const [closeShiftOpen, setCloseShiftOpen] = useState(false);
  const [cashDropOpen, setCashDropOpen] = useState(false);
  const [reportShift, setReportShift] = useState<Shift | null>(null);

  const canVerify = can(data.permissions, "finance.verify");
  const activeReference = data.activeShiftCashReference;
  const closedShifts = data.shifts.filter((shift) => shift.id !== data.activeShift?.id);
  const pendingShifts = closedShifts.filter((shift) => shift.status === "PENDING_VERIFICATION");
  const verifiedShifts = closedShifts.filter((shift) => shift.status === "VERIFIED");
  const receivables =
    otaFilter === "all" ? data.receivables : data.receivables.filter((item) => item.otaName === otaFilter);
  const unsettled = data.receivables.filter((item) => item.status === "UNSETTLED");
  const unsettledTotal = unsettled.reduce((total, item) => total + item.amount, 0);
  const hangingBills = data.hangingBills;
  const hangingTotal = hangingBills.reduce((total, item) => total + item.balanceDue, 0);
  const verifiedTotal = verifiedShifts.reduce((total, shift) => total + (shift.actual_cash ?? 0), 0);
  const activeStaffName = data.activeShift?.opened_by
    ? data.staffNames[data.activeShift.opened_by] ?? data.currentStaffName
    : data.currentStaffName;

  return (
    <div className="pb-space-md">
      {/* ===================== DESKTOP (>= lg) ===================== */}
      <div className="hidden lg:flex lg:flex-col lg:gap-space-md">
        <div className="flex flex-wrap items-end justify-between gap-space-md pt-space-md">
          <div className="min-w-0">
            <span className="text-label-sm uppercase tracking-wider text-outline">Front Office Ledger</span>
            <h1 className="text-headline-lg tracking-tight text-on-surface">Finance &amp; Kasir Hotel</h1>
            <p className="mt-0.5 text-body-md text-on-surface-variant">
              Blind count handover diganti rekonsiliasi kas transparan: modal, pemasukan tunai
              shift, dan selisih tampil langsung — verifikasi supervisor dan piutang OTA tetap satu console.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-xl bg-surface-container-high p-1">
            <button
              type="button"
              onClick={() => setTab("shift")}
              aria-pressed={tab === "shift"}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-label-md transition-all ${
                tab === "shift"
                  ? "bg-surface-container-lowest text-primary shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <Wallet className="h-[18px] w-[18px]" strokeWidth={1.9} />
              Shift Handover &amp; Kasir
              <span className="rounded-full bg-primary-fixed px-1.5 py-0.5 text-label-sm font-bold text-on-primary-fixed">
                {pendingShifts.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab("ota")}
              aria-pressed={tab === "ota"}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-label-md transition-all ${
                tab === "ota"
                  ? "bg-surface-container-lowest text-primary shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <ReceiptText className="h-[18px] w-[18px]" strokeWidth={1.9} />
              Piutang OTA &amp; Invoice
              <span className="rounded-full bg-surface-variant px-1.5 py-0.5 text-label-sm font-bold text-on-surface-variant">
                {unsettled.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab("hanging")}
              aria-pressed={tab === "hanging"}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-label-md transition-all ${
                tab === "hanging"
                  ? "bg-surface-container-lowest text-error shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <ShieldAlert className="h-[18px] w-[18px]" strokeWidth={1.9} />
              Tagihan Gantung
              <span className="rounded-full bg-error-container px-1.5 py-0.5 text-label-sm font-bold text-on-error-container">
                {hangingBills.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab("night")}
              aria-pressed={tab === "night"}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-label-md transition-all ${
                tab === "night"
                  ? "bg-surface-container-lowest text-primary shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <MoonStar className="h-[18px] w-[18px]" strokeWidth={1.9} />
              Night Audit
              {data.canNightAudit ? (
                <span className="rounded-full bg-primary-fixed px-1.5 py-0.5 text-label-sm font-bold text-on-primary-fixed">
                  Tutup
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {tab === "shift" ? (
          <div className="grid grid-cols-1 items-start gap-space-lg xl:grid-cols-2">
            <div className="flex flex-col gap-space-md">
              {data.activeShift ? (
                <section className="flex flex-col gap-space-md rounded-xl bg-surface-container-lowest p-space-lg shadow-md">
                  <div className="flex items-start justify-between gap-space-sm">
                    <div className="flex items-center gap-space-md">
                      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-container text-on-primary shadow-sm">
                        <Wallet className="h-6 w-6" strokeWidth={1.9} />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-headline-sm text-on-surface">
                            Shift Aktif — {shiftTypeLabel(data.activeShift.shift_type)}
                          </span>
                          <span className="flex items-center gap-1 rounded-full bg-tertiary-fixed px-2 py-0.5 text-label-sm uppercase text-on-tertiary-fixed">
                            <span className="h-1.5 w-1.5 animate-ping rounded-full bg-tertiary" /> Live
                          </span>
                        </div>
                        <p className="mt-0.5 text-body-sm text-on-surface-variant">
                          Kasir: <strong className="text-on-surface">{activeStaffName}</strong> •{" "}
                          {formatTime(data.activeShift.opened_at)} WIB • Buku{" "}
                          {formatDate(data.activeShift.business_date ?? data.currentBusinessDate)}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-lg bg-surface-container px-2.5 py-1 font-mono text-label-sm text-on-surface-variant">
                      Float {formatIDR(data.activeShift.cash_float ?? data.activeShift.opening_cash)}
                    </span>
                  </div>

                  <div className="flex items-start gap-space-sm rounded-xl bg-surface-container-low p-space-md shadow-sm">
                    <ShieldCheck className="mt-0.5 h-[22px] w-[22px] flex-shrink-0 text-primary" strokeWidth={1.9} />
                    <div>
                      <p className="text-label-lg text-primary">Rekonsiliasi Kas Transparan</p>
                      <p className="text-body-sm leading-relaxed text-on-surface-variant">
                        Cocokkan seluruh uang fisik di laci (modal + pemasukan tunai shift ini) sebelum
                        setor. Selisih terhadap catatan sistem langsung tampil saat kasir mengetik total
                        laci.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-surface-container-low p-space-sm">
                      <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
                        Modal Kasir / Petty Cash
                      </span>
                      <span className="tnum mt-0.5 block text-label-lg font-semibold text-on-surface">
                        {formatIDR(data.activeShift.cash_float ?? data.activeShift.opening_cash)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-surface-container-low p-space-sm">
                      <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
                        Pemasukan Tunai Shift Ini
                      </span>
                      <span className="tnum mt-0.5 block text-label-lg font-semibold text-on-surface">
                        {activeReference ? formatIDR(activeReference.systemCashSales) : "—"}
                      </span>
                    </div>
                    <div className="rounded-xl bg-surface-container p-space-sm">
                      <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
                        Total Seharusnya di Laci
                      </span>
                      <span className="tnum mt-0.5 block text-label-lg font-bold text-primary">
                        {activeReference ? formatIDR(activeReference.expectedDrawerTotal) : "—"}
                      </span>
                    </div>
                    <div className="rounded-xl bg-surface-container-low p-space-sm">
                      <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
                        Tanggal Buku
                      </span>
                      <span className="mt-0.5 block text-label-lg font-semibold text-on-surface">
                        {formatDate(data.activeShift.business_date ?? data.currentBusinessDate)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-surface-container-low p-space-sm">
                      <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
                        Refund Tunai
                      </span>
                      <span className="tnum mt-0.5 block text-label-lg font-semibold text-error">
                        {activeReference ? `- ${formatIDR(activeReference.cashRefunds)}` : "—"}
                      </span>
                    </div>
                    <div className="rounded-xl bg-surface-container-low p-space-sm">
                      <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
                        Mid-Shift Drop
                      </span>
                      <span className="tnum mt-0.5 block text-label-lg font-semibold text-error">
                        {activeReference ? `- ${formatIDR(activeReference.midShiftDrops)}` : "—"}
                      </span>
                    </div>
                  </div>

                  <CashDropList
                    drops={data.activeShiftCashDrops}
                    dropTotal={data.activeShiftCashDropTotal}
                    onAdd={() => setCashDropOpen(true)}
                  />

                  <button type="button" onClick={() => setCloseShiftOpen(true)} className={primaryButton}>
                    <LockKeyhole className="h-5 w-5" /> Tutup Shift &amp; Serah Terima Kas
                  </button>
                </section>
              ) : (
                <section className="flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-lg shadow-md">
                  <h2 className="flex items-center gap-1.5 text-headline-sm text-on-surface">
                    <Wallet className="h-4 w-4 text-primary" strokeWidth={1.9} /> Belum ada shift aktif
                  </h2>
                  <p className="text-body-sm text-on-surface-variant">
                    Buka shift untuk mulai mencatat pembayaran tunai. Uang tunai di luar shift tetap masuk
                    ke folio tetapi tidak dihitung saat serah terima.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-container-low px-space-sm py-2.5">
                    <span className="text-label-sm text-on-surface-variant">
                      Kasir: <strong className="text-on-surface">{data.currentStaffName}</strong>
                    </span>
                    <span className="text-label-sm text-outline">•</span>
                    <span className="text-label-sm text-on-surface-variant">
                      Tanggal Buku: <strong className="text-on-surface">{formatDate(data.currentBusinessDate)}</strong>
                    </span>
                  </div>
                  <button type="button" onClick={() => setOpenShiftOpen(true)} className={`${primaryButton} max-w-sm`}>
                    <LockKeyhole className="h-5 w-5" /> Buka Shift Kasir
                  </button>
                </section>
              )}

              <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-container-high p-space-md shadow-sm">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-secondary-fixed text-on-secondary-fixed">
                    <Landmark className="h-5 w-5" strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-label-md text-on-surface">Total Setoran Kasir Terverifikasi</p>
                    <p className="text-body-sm text-on-surface-variant">
                      {verifiedShifts.length} shift selesai • disetor ke brankas
                    </p>
                  </div>
                </div>
                <span className="tnum flex-shrink-0 text-headline-sm font-bold text-primary">
                  {formatIDR(verifiedTotal)}
                </span>
              </div>
            </div>

            <section className="flex flex-col gap-space-md rounded-xl bg-surface-container-lowest p-space-lg shadow-md">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-headline-sm text-on-surface">Perlu Verifikasi Finance / Supervisor</h2>
                    <span className="rounded-full bg-error-container px-2 py-0.5 text-label-sm font-bold text-on-error-container">
                      {pendingShifts.length} Alert
                    </span>
                  </div>
                  <p className="mt-0.5 text-body-sm text-on-surface-variant">
                    Antrean rekonsiliasi buku kas laci vs transaksi pembayaran folio.
                  </p>
                </div>
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-container text-secondary">
                  <ShieldCheck className="h-[22px] w-[22px]" strokeWidth={1.9} />
                </span>
              </div>

              {closedShifts.length === 0 ? (
                <EmptyState
                  title="Belum ada serah terima"
                  hint="Shift yang ditutup akan muncul di sini untuk diverifikasi."
                  icon={<Clock3 className="h-5 w-5" />}
                />
              ) : (
                <div className="flex flex-col gap-space-md">
                  {closedShifts.map((shift) => (
                    <ShiftAuditCard
                      key={shift.id}
                      shift={shift}
                      canVerify={canVerify}
                      staffNames={data.staffNames}
                      propertyName={data.propertyName}
                      onVerify={() => setVerifyTarget(shift)}
                      onReport={() => setReportShift(shift)}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : tab === "ota" ? (
          <div className="flex flex-col gap-space-md">
            <div className="flex flex-wrap items-center justify-between gap-space-sm">
              <div className="flex flex-wrap items-center gap-1.5">
                {["all", ...data.otaNames].map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setOtaFilter(name)}
                    className={`h-9 flex-shrink-0 rounded-full px-3.5 text-label-sm transition ${
                      otaFilter === name
                        ? "bg-primary-container text-on-primary shadow-sm"
                        : "bg-surface-container-lowest text-on-surface-variant shadow-sm"
                    }`}
                  >
                    {name === "all" ? "Semua OTA" : name}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3 rounded-xl bg-surface-container-lowest px-space-md py-2 shadow-sm">
                <span className="text-label-sm uppercase tracking-wide text-on-surface-variant">
                  Piutang belum cair
                </span>
                <span className="tnum text-headline-sm text-on-surface">{formatIDR(unsettledTotal)}</span>
                <Badge tone={unsettled.length ? "rose" : "emerald"}>{unsettled.length} invoice</Badge>
              </div>
            </div>

            {receivables.length === 0 ? (
              <EmptyState
                title="Tidak ada piutang OTA"
                hint="Pembayaran OTA Collect otomatis membuat piutang."
                icon={<Banknote className="h-5 w-5" />}
              />
            ) : (
              <div className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-md">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-surface-container bg-surface-container-low text-label-sm uppercase tracking-wide text-on-surface-variant">
                      <th className="px-space-md py-3 font-semibold">Tamu</th>
                      <th className="px-space-md py-3 font-semibold">OTA</th>
                      <th className="px-space-md py-3 font-semibold">Kode</th>
                      <th className="px-space-md py-3 text-right font-semibold">Invoice</th>
                      <th className="px-space-md py-3 font-semibold">Status</th>
                      <th className="px-space-md py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receivables.map((item) => (
                      <tr key={item.id} className="border-b border-surface-container/60 last:border-0 hover:bg-surface-container-low/60">
                        <td className="px-space-md py-3">
                          <p className="text-label-lg text-on-surface">{item.guestName}</p>
                          <p className="text-label-sm text-on-surface-variant">
                            Check-out {item.checkOut ? formatDate(item.checkOut) : "—"}
                          </p>
                        </td>
                        <td className="px-space-md py-3 text-body-sm text-on-surface-variant">{item.otaName}</td>
                        <td className="px-space-md py-3 font-mono text-label-md text-on-surface-variant">
                          {item.reservationCode}
                        </td>
                        <td className="tnum px-space-md py-3 text-right text-label-lg font-semibold text-on-surface">
                          {formatIDR(item.amount)}
                        </td>
                        <td className="px-space-md py-3">
                          <Badge tone={item.status === "UNSETTLED" ? "rose" : "emerald"}>
                            {item.status === "UNSETTLED" ? "Unsettled" : "Settled"}
                          </Badge>
                          {item.settledAt ? (
                            <p className="mt-0.5 text-label-sm text-outline">{formatDateTime(item.settledAt)}</p>
                          ) : null}
                        </td>
                        <td className="px-space-md py-3 text-right">
                          {item.status === "UNSETTLED" ? (
                            canVerify ? (
                              <button
                                type="button"
                                onClick={() => setSettleTarget(item)}
                                className="inline-flex h-9 items-center gap-1 rounded-lg bg-primary-container px-3 text-label-sm text-on-primary shadow-sm"
                              >
                                Settle <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <span className="text-label-sm text-on-surface-variant">Aksi Finance</span>
                            )
                          ) : (
                            <span className="font-mono text-label-sm text-tertiary">
                              {item.bankReference ?? "—"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === "hanging" ? (
          <div className="flex flex-col gap-space-md">
            <div className="flex flex-wrap items-center justify-between gap-space-sm rounded-xl bg-surface-container-lowest px-space-md py-3 shadow-sm">
              <div>
                <h2 className="text-headline-sm text-on-surface">Tagihan Gantung</h2>
                <p className="text-body-sm text-on-surface-variant">
                  Reservasi CHECKED_OUT dengan sisa tagihan (unpaid check-out).
                </p>
              </div>
              <div className="text-right">
                <span className="text-label-sm uppercase tracking-wide text-on-surface-variant">
                  Total outstanding
                </span>
                <p className="tnum text-headline-md text-error">{formatIDR(hangingTotal)}</p>
              </div>
            </div>

            {hangingBills.length === 0 ? (
              <EmptyState
                title="Tidak ada tagihan gantung"
                hint="Force check-out dengan sisa tagihan akan muncul di sini."
                icon={<ShieldAlert className="h-5 w-5" />}
              />
            ) : (
              <div className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-md">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-surface-container bg-surface-container-low text-label-sm uppercase tracking-wide text-on-surface-variant">
                      <th className="px-space-md py-3 font-semibold">Tamu</th>
                      <th className="px-space-md py-3 font-semibold">Kamar</th>
                      <th className="px-space-md py-3 font-semibold">Check-out</th>
                      <th className="px-space-md py-3 font-semibold">Alasan</th>
                      <th className="px-space-md py-3 text-right font-semibold">Sisa</th>
                      <th className="px-space-md py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hangingBills.map((bill) => (
                      <tr key={bill.id} className="border-b border-surface-container/60 last:border-0 hover:bg-surface-container-low/60">
                        <td className="px-space-md py-3">
                          <p className="text-label-lg text-on-surface">{bill.guestName}</p>
                          <p className="font-mono text-label-sm text-on-surface-variant">{bill.reservationCode}</p>
                        </td>
                        <td className="px-space-md py-3 text-body-sm text-on-surface-variant">{bill.roomNumber}</td>
                        <td className="px-space-md py-3 text-body-sm text-on-surface-variant">
                          {bill.checkOut ? formatDate(bill.checkOut) : "—"}
                        </td>
                        <td className="max-w-[220px] px-space-md py-3 text-body-sm text-on-surface-variant">
                          {bill.forceCheckoutReason ?? "—"}
                        </td>
                        <td className="tnum px-space-md py-3 text-right text-label-lg font-semibold text-error">
                          {formatIDR(bill.balanceDue)}
                        </td>
                        <td className="px-space-md py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setHangingTarget(bill)}
                            className="inline-flex h-9 items-center gap-1 rounded-lg bg-primary-container px-3 text-label-sm text-on-primary shadow-sm"
                          >
                            Catat Pembayaran <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === "night" ? (
          <NightAuditPanel data={data} />
        ) : null}
      </div>

      {/* ===================== MOBILE (< lg) — unchanged ===================== */}
      <div className="space-y-4 lg:hidden">
      {/* Realtime context bar */}
      <div className="flex items-center justify-between gap-2 px-space-xs pt-1">
        <div className="flex min-w-0 items-center gap-space-xs">
          <span className="h-2 w-2 flex-shrink-0 animate-pulse rounded-full bg-tertiary-container" />
          <span className="truncate text-label-md text-on-surface-variant">
            Pembukuan realtime • Buku Kas Front Office
          </span>
        </div>
        <span className="flex flex-shrink-0 items-center gap-1 rounded-full bg-surface-container px-2.5 py-1 text-label-sm text-on-surface">
          <CalendarDays className="h-4 w-4 text-primary" strokeWidth={1.9} /> Buku{" "}
          {formatDate(data.currentBusinessDate)}
        </span>
      </div>

      {/* Segmented control */}
      <div className="grid w-full grid-cols-4 items-center gap-1 rounded-xl bg-surface-container-high p-1 shadow-sm">
        <button
          type="button"
          onClick={() => setTab("shift")}
          aria-pressed={tab === "shift"}
          className={`flex min-w-0 items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11px] font-semibold whitespace-nowrap transition-all ${
            tab === "shift"
              ? "bg-surface-container-lowest text-primary shadow-sm"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          Shift
          <span className="flex-shrink-0 whitespace-nowrap rounded-full bg-primary-fixed px-1.5 py-0.5 text-[10px] font-bold text-on-primary-fixed">
            {pendingShifts.length} Pending
          </span>
        </button>
        <button
          type="button"
          onClick={() => setTab("ota")}
          aria-pressed={tab === "ota"}
          className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold whitespace-nowrap transition-all ${
            tab === "ota"
              ? "bg-surface-container-lowest text-primary shadow-sm"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          OTA
          <span className="flex-shrink-0 whitespace-nowrap rounded-full bg-surface-variant px-1.5 py-0.5 text-[10px] font-bold text-on-surface-variant">
            {unsettled.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setTab("hanging")}
          aria-pressed={tab === "hanging"}
          className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded-lg px-1.5 py-2 text-[10px] font-semibold whitespace-nowrap transition-all ${
            tab === "hanging"
              ? "bg-surface-container-lowest text-error shadow-sm"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          Gantung
          <span className="flex-shrink-0 whitespace-nowrap rounded-full bg-error-container px-1.5 py-0.5 text-[10px] font-bold text-on-error-container">
            {hangingBills.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setTab("night")}
          aria-pressed={tab === "night"}
          className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded-lg px-1.5 py-2 text-[10px] font-semibold whitespace-nowrap transition-all ${
            tab === "night"
              ? "bg-surface-container-lowest text-primary shadow-sm"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          Night Audit
        </button>
      </div>

      {tab === "shift" ? (
        <div className="space-y-4">
          {data.activeShift ? (
            <section className="space-y-3 rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
              <div className="flex items-start justify-between gap-space-sm">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-tertiary-fixed px-2 py-0.5 text-label-sm uppercase tracking-wider text-on-tertiary-fixed">
                      <span className="h-1.5 w-1.5 animate-ping rounded-full bg-tertiary" />
                      Shift Aktif
                    </span>
                    <span className="text-label-md text-on-surface">
                      {shiftTypeLabel(data.activeShift.shift_type)}
                    </span>
                  </div>
                  <p className="text-body-md text-on-surface-variant">
                    Kasir: <span className="font-medium text-on-surface">{activeStaffName}</span>
                  </p>
                </div>
                <span className="flex flex-shrink-0 items-center gap-1 rounded-md bg-surface-container px-2 py-1 text-label-sm text-on-surface-variant">
                  <Wallet className="h-3.5 w-3.5" strokeWidth={1.9} /> Laci #1
                </span>
              </div>

              <div className="flex items-center gap-1 text-body-sm text-on-surface-variant">
                <Clock3 className="h-4 w-4 text-outline" strokeWidth={1.9} />
                <span>
                  Buka {formatTime(data.activeShift.opened_at)} WIB • Float{" "}
                  {formatIDR(data.activeShift.cash_float ?? data.activeShift.opening_cash)} •{" "}
                  {data.activeShiftPaymentCount} transaksi
                </span>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl bg-surface-container p-3">
                <div className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-primary-fixed">
                  <ShieldCheck className="h-[18px] w-[18px] text-primary" strokeWidth={1.9} />
                </div>
                <div className="space-y-0.5">
                  <p className="text-label-md text-on-surface">Rekonsiliasi Kas Transparan</p>
                  <p className="text-body-sm leading-relaxed text-on-surface-variant">
                    Cocokkan seluruh uang fisik di laci (modal + pemasukan tunai shift ini) sebelum
                    setor. Selisih tampil langsung saat Anda mengetik total laci.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-surface-container-low p-2.5">
                  <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
                    Modal Kasir
                  </span>
                  <span className="tnum mt-0.5 block text-label-md font-semibold text-on-surface">
                    {formatIDR(data.activeShift.cash_float ?? data.activeShift.opening_cash)}
                  </span>
                </div>
                <div className="rounded-lg bg-surface-container-low p-2.5">
                  <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
                    Pemasukan Tunai Shift Ini
                  </span>
                  <span className="tnum mt-0.5 block text-label-md font-semibold text-on-surface">
                    {activeReference ? formatIDR(activeReference.systemCashSales) : "—"}
                  </span>
                </div>
                <div className="rounded-lg bg-surface-container p-2.5">
                  <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
                    Total Seharusnya di Laci
                  </span>
                  <span className="tnum mt-0.5 block text-label-md font-bold text-primary">
                    {activeReference ? formatIDR(activeReference.expectedDrawerTotal) : "—"}
                  </span>
                </div>
                <div className="rounded-lg bg-surface-container-low p-2.5">
                  <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
                    Tanggal Buku
                  </span>
                  <span className="mt-0.5 block text-label-md font-semibold text-on-surface">
                    {formatDate(data.activeShift.business_date ?? data.currentBusinessDate)}
                  </span>
                </div>
                <div className="rounded-lg bg-surface-container-low p-2.5">
                  <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
                    Refund Tunai
                  </span>
                  <span className="tnum mt-0.5 block text-label-md font-semibold text-error">
                    {activeReference ? `- ${formatIDR(activeReference.cashRefunds)}` : "—"}
                  </span>
                </div>
                <div className="rounded-lg bg-surface-container-low p-2.5">
                  <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
                    Mid-Shift Drop
                  </span>
                  <span className="tnum mt-0.5 block text-label-md font-semibold text-error">
                    {activeReference ? `- ${formatIDR(activeReference.midShiftDrops)}` : "—"}
                  </span>
                </div>
              </div>

              <CashDropList
                drops={data.activeShiftCashDrops}
                dropTotal={data.activeShiftCashDropTotal}
                onAdd={() => setCashDropOpen(true)}
              />

              <button type="button" onClick={() => setCloseShiftOpen(true)} className={primaryButton}>
                <LockKeyhole className="h-5 w-5" /> Tutup Shift &amp; Serah Terima Kas
              </button>
            </section>
          ) : (
            <section className="space-y-3 rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
              <h2 className="flex items-center gap-1.5 text-headline-sm text-on-surface">
                <Wallet className="h-4 w-4 text-primary" strokeWidth={1.9} /> Belum ada shift aktif
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Buka shift untuk mulai mencatat pembayaran tunai. Uang tunai di luar shift tetap masuk ke folio
                tetapi tidak dihitung saat serah terima.
              </p>
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-container-low px-2.5 py-2">
                <span className="text-label-sm text-on-surface-variant">
                  Kasir: <strong className="text-on-surface">{data.currentStaffName}</strong>
                </span>
                <span className="text-label-sm text-outline">•</span>
                <span className="text-label-sm text-on-surface-variant">
                  Buku: <strong className="text-on-surface">{formatDate(data.currentBusinessDate)}</strong>
                </span>
              </div>
              <button type="button" onClick={() => setOpenShiftOpen(true)} className={primaryButton}>
                <LockKeyhole className="h-5 w-5" /> Buka Shift Kasir
              </button>
            </section>
          )}

          {/* Verification queue */}
          <div className="space-y-2">
            <SectionTitle
              title="Perlu Verifikasi Finance"
              badge={
                <span className="rounded-full bg-secondary-fixed px-2 py-0.5 text-label-sm text-on-secondary-fixed">
                  {pendingShifts.length} Riwayat
                </span>
              }
              subtitle="Audit kas fisik laci vs transaksi pembayaran masuk pada folio kamar."
            />
            {closedShifts.length === 0 ? (
              <EmptyState
                title="Belum ada serah terima"
                hint="Shift yang ditutup akan muncul di sini untuk diverifikasi."
                icon={<Clock3 className="h-5 w-5" />}
              />
            ) : (
              <div className="space-y-2">
                {closedShifts.map((shift) => (
                  <ShiftAuditCard
                    key={shift.id}
                    shift={shift}
                    canVerify={canVerify}
                    staffNames={data.staffNames}
                    propertyName={data.propertyName}
                    onVerify={() => setVerifyTarget(shift)}
                    onReport={() => setReportShift(shift)}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-container-high p-3.5 shadow-sm">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-secondary-fixed text-on-secondary-fixed">
                <Landmark className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <div className="min-w-0">
                <p className="text-label-md text-on-surface">Total Setoran Kasir Terverifikasi</p>
                <p className="text-body-sm text-on-surface-variant">
                  {verifiedShifts.length} shift selesai • disetor ke brankas
                </p>
              </div>
            </div>
            <span className="tnum flex-shrink-0 text-headline-sm font-bold text-primary">
              {formatIDR(verifiedTotal)}
            </span>
          </div>
        </div>
      ) : tab === "ota" ? (
        <div className="space-y-3">
          <div className="no-scrollbar -mx-margin-mobile flex gap-1.5 overflow-x-auto px-margin-mobile py-0.5">
            {["all", ...data.otaNames].map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setOtaFilter(name)}
                className={`h-8 flex-shrink-0 rounded-full px-3 text-label-sm transition ${
                  otaFilter === name
                    ? "bg-primary-container text-on-primary shadow-sm"
                    : "bg-surface-container-lowest text-on-surface-variant shadow-sm"
                }`}
              >
                {name === "all" ? "Semua OTA" : name}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-xl bg-surface-container-lowest p-3 shadow-sm">
            <div>
              <p className="text-label-sm uppercase tracking-wide text-on-surface-variant">Piutang belum cair</p>
              <p className="tnum text-headline-md text-on-surface">{formatIDR(unsettledTotal)}</p>
            </div>
            <Badge tone={unsettled.length ? "rose" : "emerald"}>
              {unsettled.length} invoice
            </Badge>
          </div>

          {receivables.length === 0 ? (
            <EmptyState
              title="Tidak ada piutang OTA"
              hint="Pembayaran OTA Collect otomatis membuat piutang."
              icon={<Banknote className="h-5 w-5" />}
            />
          ) : (
            <div className="space-y-2">
              {receivables.map((item) => (
                <article key={item.id} className="space-y-2 rounded-xl bg-surface-container-lowest p-3.5 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-label-lg text-on-surface">{item.guestName}</p>
                      <p className="truncate text-body-sm text-on-surface-variant">
                        {item.otaName} • {item.reservationCode}
                      </p>
                    </div>
                    <Badge tone={item.status === "UNSETTLED" ? "rose" : "emerald"}>
                      {item.status === "UNSETTLED" ? "Unsettled" : "Settled"}
                    </Badge>
                  </div>

                  <div className="flex items-end justify-between gap-2 rounded-lg bg-surface-container-low px-2.5 py-2">
                    <div>
                      <p className="text-label-sm uppercase tracking-wide text-on-surface-variant">Nilai invoice</p>
                      <p className="tnum text-headline-sm text-on-surface">{formatIDR(item.amount)}</p>
                    </div>
                    {item.status === "UNSETTLED" ? (
                      canVerify ? (
                        <button
                          type="button"
                          onClick={() => setSettleTarget(item)}
                          className="inline-flex h-9 items-center gap-1 rounded-lg bg-primary-container px-2.5 text-label-sm text-on-primary shadow-sm"
                        >
                          Settle <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <span className="text-label-sm text-on-surface-variant">Aksi Finance</span>
                      )
                    ) : (
                      <div className="text-right">
                        <p className="text-label-sm uppercase tracking-wide text-on-surface-variant">Bank ref</p>
                        <p className="text-label-md text-tertiary">{item.bankReference ?? "—"}</p>
                      </div>
                    )}
                  </div>

                  <p className="text-label-sm text-outline">
                    {item.settledAt
                      ? `Settled ${formatDateTime(item.settledAt)}`
                      : `Check-out ${item.checkOut ? formatDate(item.checkOut) : "—"}`}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : tab === "hanging" ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-surface-container-lowest p-3 shadow-sm">
            <div>
              <p className="text-label-sm uppercase tracking-wide text-on-surface-variant">Tagihan Gantung</p>
              <p className="tnum text-headline-md text-error">{formatIDR(hangingTotal)}</p>
            </div>
            <Badge tone={hangingBills.length ? "rose" : "emerald"}>{hangingBills.length} tagihan</Badge>
          </div>

          {hangingBills.length === 0 ? (
            <EmptyState
              title="Tidak ada tagihan gantung"
              hint="Force check-out dengan sisa tagihan akan muncul di sini."
              icon={<ShieldAlert className="h-5 w-5" />}
            />
          ) : (
            <div className="space-y-2">
              {hangingBills.map((bill) => (
                <article key={bill.id} className="space-y-2 rounded-xl bg-surface-container-lowest p-3.5 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-label-lg text-on-surface">{bill.guestName}</p>
                      <p className="truncate text-body-sm text-on-surface-variant">
                        Kamar {bill.roomNumber} • {bill.reservationCode}
                      </p>
                    </div>
                    <Badge tone="rose">Unpaid</Badge>
                  </div>
                  {bill.forceCheckoutReason ? (
                    <p className="rounded-lg bg-error-container/60 px-2.5 py-1.5 text-label-sm text-on-error-container">
                      {bill.forceCheckoutReason}
                    </p>
                  ) : null}
                  <div className="flex items-end justify-between gap-2 rounded-lg bg-surface-container-low px-2.5 py-2">
                    <div>
                      <p className="text-label-sm uppercase tracking-wide text-on-surface-variant">Sisa tagihan</p>
                      <p className="tnum text-headline-sm text-error">{formatIDR(bill.balanceDue)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHangingTarget(bill)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg bg-primary-container px-2.5 text-label-sm text-on-primary shadow-sm"
                    >
                      Catat Pembayaran <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-label-sm text-outline">
                    Check-out {bill.checkOut ? formatDate(bill.checkOut) : "—"}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : tab === "night" ? (
        <NightAuditPanel data={data} />
      ) : null}
      </div>

      <ShiftReportSheet
        open={reportShift !== null}
        onClose={() => setReportShift(null)}
        shiftId={reportShift?.id ?? ""}
        subtitle={reportShift ? `${shiftTypeLabel(reportShift.shift_type)} • ${data.propertyName}` : undefined}
      />

      <OpenShiftSheet
        open={openShiftOpen}
        onClose={() => setOpenShiftOpen(false)}
        staffName={data.currentStaffName}
        businessDate={data.currentBusinessDate}
        timezone={data.propertyTimezone}
      />

      {data.activeShift ? (
        <CashDropSheet
          open={cashDropOpen}
          onClose={() => setCashDropOpen(false)}
          shift={data.activeShift}
          cashReference={data.activeShiftCashReference}
          drops={data.activeShiftCashDrops}
          dropTotal={data.activeShiftCashDropTotal}
        />
      ) : null}

      {data.activeShift ? (
        <CloseShiftSheet
          open={closeShiftOpen}
          onClose={() => setCloseShiftOpen(false)}
          shift={data.activeShift}
          staffName={activeStaffName}
          cashReference={data.activeShiftCashReference}
        />
      ) : null}

      <BottomSheet
        open={settleTarget !== null}
        onClose={() => setSettleTarget(null)}
        title="Settle Piutang OTA"
        subtitle={settleTarget ? `${settleTarget.otaName} • ${settleTarget.reservationCode}` : undefined}
      >
        {settleTarget ? (
          <ActionForm
            action={settleReceivable}
            submitLabel="Konfirmasi Settlement"
            pendingLabel="Menyimpan…"
            onSuccess={() => setSettleTarget(null)}
          >
            <input type="hidden" name="receivableId" value={settleTarget.id} />
            <div className="rounded-xl bg-surface-container-low p-3">
              <p className="text-label-sm uppercase tracking-wide text-on-surface-variant">Nilai piutang</p>
              <p className="tnum text-headline-md text-on-surface">{formatIDR(settleTarget.amount)}</p>
            </div>
            <Field label="Referensi bank">
              <input className={inputClass} name="bankReference" placeholder="BR-20261128-0031" required />
            </Field>
            <p className="text-body-sm text-on-surface-variant">
              Settlement menutup piutang untuk pelaporan. Pembayaran OTA tetap melekat pada folio.
            </p>
          </ActionForm>
        ) : null}
      </BottomSheet>

      <BottomSheet
        open={hangingTarget !== null}
        onClose={() => setHangingTarget(null)}
        title="Catat Pembayaran Tagihan Gantung"
        subtitle={hangingTarget ? `${hangingTarget.guestName} • ${hangingTarget.reservationCode}` : undefined}
      >
        {hangingTarget ? (
          <ActionForm
            action={recordHangingPayment}
            submitLabel="Simpan Pembayaran"
            pendingLabel="Menyimpan…"
            onSuccess={() => setHangingTarget(null)}
          >
            <input type="hidden" name="reservationId" value={hangingTarget.reservationId} />
            <input type="hidden" name="method" value={hangingMethod} />
            <div className="rounded-xl bg-surface-container-low p-3">
              <p className="text-label-sm uppercase tracking-wide text-on-surface-variant">Sisa tagihan</p>
              <p className="tnum text-headline-md text-error">{formatIDR(hangingTarget.balanceDue)}</p>
              {hangingTarget.forceCheckoutReason ? (
                <p className="mt-1 text-label-sm text-on-surface-variant">
                  Alasan: {hangingTarget.forceCheckoutReason}
                </p>
              ) : null}
            </div>
            <div>
              <span className="mb-1.5 block text-label-md text-on-surface-variant">Metode</span>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { key: "CASH", label: "Cash" },
                  { key: "TRANSFER", label: "Transfer" },
                  { key: "QRIS", label: "QRIS" },
                ].map((method) => (
                  <button
                    key={method.key}
                    type="button"
                    onClick={() => setHangingMethod(method.key)}
                    className={`h-9 rounded-lg text-label-sm transition ${
                      hangingMethod === method.key
                        ? "bg-primary-container text-on-primary shadow-sm"
                        : "bg-surface-container-low text-on-surface-variant"
                    }`}
                  >
                    {method.label}
                  </button>
                ))}
              </div>
            </div>
            <Field label="Jumlah dibayar (boleh sebagian)">
              <input
                className={inputClass}
                name="amount"
                inputMode="numeric"
                defaultValue={String(hangingTarget.balanceDue)}
                required
              />
            </Field>
            <Field label="Referensi">
              <input className={inputClass} name="reference" placeholder="Ref transfer / kwitansi" />
            </Field>
            <Field label="Catatan">
              <input className={inputClass} name="notes" placeholder="Opsional" />
            </Field>
            <p className="text-body-sm text-on-surface-variant">
              Pembayaran mengurangi sisa tagihan; pembayaran tunai terhubung ke shift aktif.
            </p>
          </ActionForm>
        ) : null}
      </BottomSheet>

      <BottomSheet
        open={verifyTarget !== null}
        onClose={() => setVerifyTarget(null)}
        title="Verifikasi Handover"
        subtitle={
          verifyTarget
            ? `${shiftTypeLabel(verifyTarget.shift_type)} • ${formatDate(
                verifyTarget.business_date ?? verifyTarget.opened_at,
              )}`
            : undefined
        }
      >
        {verifyTarget ? (
          <ActionForm
            action={verifyShift}
            submitLabel="Verifikasi & Catat Audit"
            submitIcon={<ShieldCheck className="h-5 w-5" />}
            pendingLabel="Memverifikasi…"
            onSuccess={() => setVerifyTarget(null)}
          >
            <input type="hidden" name="shiftId" value={verifyTarget.id} />
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface-container-low p-2.5">
              <Metric label="Sistem" value={verifyTarget.expected_cash === null ? "—" : formatIDR(verifyTarget.expected_cash)} />
              <Metric label="Fisik" value={verifyTarget.actual_cash === null ? "—" : formatIDR(verifyTarget.actual_cash)} />
              <Metric label="Setoran Finance" value={formatIDR(Number(verifyTarget.cash_drop ?? 0))} />
              <Metric
                label="Selisih"
                value={verifyTarget.variance === null ? "—" : formatIDR(verifyTarget.variance)}
                negative={(verifyTarget.variance ?? 0) !== 0}
              />
            </div>
            {verifyTarget.closing_notes ? (
              <p className="rounded-lg bg-surface-container-low p-2.5 text-body-sm text-on-surface-variant">
                <span className="font-semibold text-on-surface">Catatan kasir: </span>
                {verifyTarget.closing_notes}
              </p>
            ) : null}
            <Field label="Catatan audit" hint="Tersimpan pada riwayat shift dan laporan.">
              <textarea className={inputClass} name="auditNotes" rows={2} placeholder="Kas dihitung bersama kasir…" />
            </Field>
          </ActionForm>
        ) : null}
      </BottomSheet>
    </div>
  );
}

function Metric({
  label,
  value,
  negative = false,
}: {
  label: string;
  value: string;
  negative?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <span className="block text-label-sm text-on-surface-variant">{label}</span>
      <span className={`tnum block truncate text-label-md font-bold ${negative ? "text-error" : "text-on-surface"}`}>
        {value}
      </span>
    </div>
  );
}

function ShiftAuditCard({
  shift,
  canVerify,
  staffNames,
  propertyName,
  onVerify,
  onReport,
}: {
  shift: Shift;
  canVerify: boolean;
  staffNames: Record<string, string>;
  propertyName: string;
  onVerify: () => void;
  onReport: () => void;
}) {
  const pending = shift.status === "PENDING_VERIFICATION";
  const verified = shift.status === "VERIFIED";
  const variance = shift.variance ?? 0;
  const staff = shift.opened_by ? staffNames[shift.opened_by] ?? "Kasir" : "Kasir";
  const verifier = shift.verified_by ? staffNames[shift.verified_by] ?? "Finance" : "Finance";
  const cashFloat = Number(shift.cash_float) || Number(shift.opening_cash) || 0;

  return (
    <article className="space-y-2.5 rounded-xl bg-surface-container-lowest p-space-md shadow-sm">
      <div className="flex items-start justify-between gap-space-sm">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span className="whitespace-nowrap text-headline-sm text-on-surface">
              {shiftTypeLabel(shift.shift_type)}
            </span>
            <span className="whitespace-nowrap text-label-sm text-outline-variant">
              • {formatDate(shift.business_date ?? shift.opened_at)}
            </span>
          </div>
          <p className="text-body-sm text-on-surface-variant">
            Staf: <span className="font-medium text-on-surface">{staff}</span> •{" "}
            {formatTime(shift.opened_at)} – {shift.closed_at ? formatTime(shift.closed_at) : "—"} WIB
          </p>
        </div>
        {pending ? (
          <Badge tone="rose">
            <span className="h-1.5 w-1.5 rounded-full bg-error" /> Pending
          </Badge>
        ) : (
          <Badge tone="emerald">
            <CheckCircle2 className="h-3.5 w-3.5" /> Verified
          </Badge>
        )}
      </div>

      <div
        className={`grid grid-cols-2 gap-2 rounded-xl p-2.5 sm:grid-cols-4 ${
          pending ? "bg-surface-container" : "bg-surface-container-low"
        }`}
      >
        <div className="min-w-0 space-y-1">
          <span className="block text-label-sm text-on-surface-variant">Modal Laci</span>
          <span className="tnum block truncate text-label-md font-bold text-on-surface">
            {formatIDR(cashFloat)}
          </span>
        </div>
        <div className="min-w-0 space-y-1">
          <span className="block text-label-sm text-on-surface-variant">Fisik Laci</span>
          <span className="tnum block truncate text-label-md font-bold text-on-surface">
            {shift.actual_cash === null ? "—" : formatIDR(shift.actual_cash)}
          </span>
        </div>
        <div className="min-w-0 space-y-1">
          <span className="block text-label-sm text-on-surface-variant">Setoran Finance</span>
          <span className="tnum block truncate text-label-md font-bold text-primary">
            {formatIDR(Number(shift.cash_drop ?? 0))}
          </span>
        </div>
        <div className="min-w-0 space-y-1">
          <span className={`block text-label-sm ${variance !== 0 ? "text-error" : "text-tertiary-container"}`}>
            Selisih Kas
          </span>
          <span
            className={`tnum block truncate text-label-md font-bold ${
              variance !== 0 ? "text-error" : "text-tertiary-container"
            }`}
          >
            {shift.variance === null
              ? "—"
              : variance === 0
                ? "Rp 0 (PAS)"
                : `${variance < 0 ? "-" : "+"}${formatIDR(Math.abs(variance))}`}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container-low px-2 py-1.5">
        <span className="hidden min-w-0 truncate text-label-sm text-on-surface-variant sm:block">
          Ringkasan serah terima siap dibagikan
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" onClick={onReport} className={`${smallButton} whitespace-nowrap`}>
            <FileText className="h-3.5 w-3.5 text-primary" strokeWidth={1.9} /> Report Shift
          </button>
          <ShiftSummaryButton shift={shift} propertyName={propertyName} staffName={staff} />
        </div>
      </div>

      {shift.closing_notes ? (
        <div className="flex items-start gap-2 rounded-lg bg-surface-container-low p-2">
          <ReceiptText className="mt-0.5 h-4 w-4 flex-shrink-0 text-error" strokeWidth={1.9} />
          <p className="text-body-sm leading-snug text-on-surface-variant">
            <span className="font-semibold text-on-surface">Catatan kasir: </span>
            {shift.closing_notes}
          </p>
        </div>
      ) : null}

      {pending ? (
        <div className="flex items-center gap-2 pt-1">
          {canVerify ? (
            <button
              type="button"
              onClick={onVerify}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary-container text-label-md text-on-primary shadow-sm transition active:scale-[0.99]"
            >
              <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={1.9} /> Verifikasi & Catat Audit
            </button>
          ) : (
            <p className="flex flex-1 items-center gap-1.5 rounded-lg bg-surface-container-low px-2 py-2 text-label-sm text-on-surface-variant">
              <Lock className="h-3.5 w-3.5" /> Menunggu verifikasi Finance
            </p>
          )}
          <button
            type="button"
            onClick={onReport}
            aria-label="Report Shift"
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-surface-container text-on-surface-variant"
          >
            <ReceiptText className="h-5 w-5" strokeWidth={1.8} />
          </button>
        </div>
      ) : verified ? (
        <div className="flex items-center justify-between gap-2 pt-1 text-on-surface-variant">
          <span className="flex min-w-0 items-center gap-1.5 text-label-sm">
            <ShieldCheck className="h-4 w-4 flex-shrink-0 text-tertiary-container" strokeWidth={1.9} />
            <span className="truncate">
              Diverifikasi oleh <span className="font-medium text-on-surface">{verifier}</span>
            </span>
          </span>
          <span className="flex-shrink-0 text-label-sm text-outline">
            {shift.verified_at ? formatDateTime(shift.verified_at) : ""}
          </span>
        </div>
      ) : null}

      {shift.audit_notes ? (
        <p className="rounded-lg bg-primary-fixed/50 px-2 py-1.5 text-body-sm text-on-primary-fixed">
          Audit: {shift.audit_notes}
        </p>
      ) : null}
    </article>
  );
}
