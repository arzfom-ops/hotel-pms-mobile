"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Download, Loader2, Printer, X } from "lucide-react";
import { getShiftReportAction } from "@/app/actions/finance";
import { formatDate, formatIDR, formatNumber } from "@/lib/format";
import {
  safeFormatDateTime,
  shiftReportTimeLabel,
  shiftStatusLabel,
} from "@/lib/shift";
import { shiftReportFileName, shiftReportToCsv } from "@/lib/shift-report-csv";
import type { ShiftReport } from "@/lib/types";

function signedIDR(value: number): string {
  return `${value < 0 ? "-" : "+"}${formatIDR(Math.abs(value))}`;
}

function varianceLabel(value: number | null): string {
  if (value === null) return "—";
  return value === 0 ? "Rp 0 (PAS)" : signedIDR(value);
}

function StatusPill({ status }: { status: ShiftReport["status"] }) {
  const tone =
    status === "VERIFIED"
      ? "border-black/70 bg-black text-white"
      : status === "PENDING_VERIFICATION"
        ? "border-black/60 bg-black/10 text-black"
        : "border-black/40 text-black/70";
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${tone}`}
    >
      {status} • {shiftStatusLabel(status)}
    </span>
  );
}

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[9px] uppercase tracking-wide text-black/60">{label}</p>
      <p className="text-[11px] font-semibold text-black">{value}</p>
    </div>
  );
}

function SectionHeading({ children }: { children: ReactNode }) {
  return (
    <h2 className="mb-1 border-b border-black/40 pb-0.5 text-[11px] font-bold uppercase tracking-wide">
      {children}
    </h2>
  );
}

/** Print-ready Income Audit document, shared by the screen preview and `window.print()`. */
export function ShiftReportDocument({ report }: { report: ShiftReport }) {
  const { reconciliation: cash, methods, transactions } = report;
  const methodsTotal = methods.reduce((total, method) => total + method.subtotal, 0);

  return (
    <article className="space-y-3 bg-white p-4 text-black">
      <header className="border-b-2 border-black pb-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide">{report.propertyName}</p>
            <h1 className="text-sm font-bold uppercase leading-tight">
              CASHIER SHIFT REPORT — INCOME AUDIT
            </h1>
            <p className="text-[10px]">
              Laporan kasir per shift untuk rekonsiliasi kas &amp; audit pendapatan.
            </p>
          </div>
          <StatusPill status={report.status} />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
          <MetaItem label="Kasir / Front Office" value={report.cashierName} />
          <MetaItem label="Shift" value={report.shiftLabel} />
          <MetaItem label="Tanggal Buku" value={formatDate(report.businessDate, report.propertyTimezone)} />
          <MetaItem label="Shift ID" value={report.shiftId} />
          <MetaItem
            label="Buka"
            value={safeFormatDateTime(report.openedAt, report.propertyTimezone)}
          />
          <MetaItem
            label="Tutup"
            value={
              report.closedAt
                ? safeFormatDateTime(report.closedAt, report.propertyTimezone)
                : "Belum ditutup"
            }
          />
          <MetaItem label="Jumlah Transaksi" value={`${formatNumber(report.transactionCount)} transaksi`} />
          <MetaItem label="Total Transaksi" value={formatIDR(report.transactionTotal)} />
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <section>
          <SectionHeading>Ringkasan Rekonsiliasi Kas Tunai</SectionHeading>
          <table className="w-full border-collapse text-[11px]">
            <tbody>
              <tr className="border-b border-black/10">
                <td className="py-0.5 pr-2">Modal Laci</td>
                <td className="tnum py-0.5 text-right">{formatIDR(cash.cashFloat)}</td>
              </tr>
              <tr className="border-b border-black/10">
                <td className="py-0.5 pr-2">Pemasukan Tunai</td>
                <td className="tnum py-0.5 text-right">{formatIDR(cash.systemCashSales)}</td>
              </tr>
              <tr className="border-b border-black/10 font-bold">
                <td className="py-0.5 pr-2">Total Seharusnya di Laci</td>
                <td className="tnum py-0.5 text-right">{formatIDR(cash.expectedDrawerTotal)}</td>
              </tr>
              <tr className="border-b border-black/10">
                <td className="py-0.5 pr-2">Uang Fisik</td>
                <td className="tnum py-0.5 text-right">
                  {cash.actualCash === null ? "—" : formatIDR(cash.actualCash)}
                </td>
              </tr>
              <tr className="border-b border-black/10">
                <td className="py-0.5 pr-2">Setoran Finance</td>
                <td className="tnum py-0.5 text-right">{formatIDR(cash.targetDeposit)}</td>
              </tr>
              <tr className="font-bold">
                <td className="py-0.5 pr-2">Selisih Kas</td>
                <td className="tnum py-0.5 text-right">{varianceLabel(cash.variance)}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section>
          <SectionHeading>Rekap per Metode Pembayaran</SectionHeading>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-black/40 text-left">
                <th className="py-0.5 pr-2 font-semibold">Metode</th>
                <th className="py-0.5 pr-2 text-right font-semibold">Transaksi</th>
                <th className="py-0.5 text-right font-semibold">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {methods.map((method) => (
                <tr key={method.method} className="border-b border-black/10">
                  <td className="py-0.5 pr-2">
                    {method.label} <span className="text-black/50">({method.method})</span>
                  </td>
                  <td className="tnum py-0.5 pr-2 text-right">{formatNumber(method.count)}</td>
                  <td className="tnum py-0.5 text-right">{formatIDR(method.subtotal)}</td>
                </tr>
              ))}
              <tr className="border-t border-black font-bold">
                <td className="py-0.5 pr-2">TOTAL</td>
                <td className="tnum py-0.5 pr-2 text-right">{formatNumber(report.transactionCount)}</td>
                <td className="tnum py-0.5 text-right">{formatIDR(methodsTotal)}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>

      <section>
        <SectionHeading>Tabel Rincian Transaksi Shift Ini</SectionHeading>
        {transactions.length === 0 ? (
          <div className="rounded border border-dashed border-black/40 px-2 py-3 text-center text-[11px] text-black/70">
            <p>Tidak ada transaksi tercatat pada shift ini.</p>
            <p className="mt-1 text-[10px] text-black/60">
              Rekonsiliasi kas di atas tetap mengacu pada ringkasan setoran kasir saat shift ditutup.
            </p>
          </div>
        ) : (
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="border-b border-black/40 text-left">
                <th className="py-1 pr-1 font-semibold">Jam</th>
                <th className="py-1 pr-1 font-semibold">Kode Booking &amp; Kamar</th>
                <th className="py-1 pr-1 font-semibold">Tamu</th>
                <th className="py-1 pr-1 font-semibold">Metode</th>
                <th className="py-1 pr-1 font-semibold">Referensi / Catatan</th>
                <th className="py-1 text-right font-semibold">Nominal</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((transaction) => (
                <tr key={transaction.id} className="border-b border-black/10 align-top">
                  <td className="py-1 pr-1 whitespace-nowrap">
                    {shiftReportTimeLabel(transaction, report.businessDate, report.propertyTimezone)}
                  </td>
                  <td className="py-1 pr-1">
                    <span className="font-mono">{transaction.bookingCode}</span>
                    <span className="block text-black/60">Kamar {transaction.roomNumber}</span>
                  </td>
                  <td className="py-1 pr-1">{transaction.guestName}</td>
                  <td className="py-1 pr-1 whitespace-nowrap">{transaction.methodLabel}</td>
                  <td className="py-1 pr-1">{transaction.reference}</td>
                  <td className="tnum py-1 text-right whitespace-nowrap">
                    {formatIDR(transaction.amount)}
                  </td>
                </tr>
              ))}
              <tr className="border-t border-black font-bold">
                <td className="py-1" colSpan={5}>
                  TOTAL TRANSAKSI SHIFT ({formatNumber(report.transactionCount)} transaksi)
                </td>
                <td className="tnum py-1 text-right">{formatIDR(report.transactionTotal)}</td>
              </tr>
            </tbody>
          </table>
        )}
      </section>

      {report.notes || report.auditNotes ? (
        <section className="grid grid-cols-1 gap-2 text-[10px] sm:grid-cols-2">
          {report.notes ? (
            <div className="rounded border border-black/20 px-2 py-1">
              <p className="font-semibold uppercase">Catatan Kasir</p>
              <p>{report.notes}</p>
            </div>
          ) : null}
          {report.auditNotes ? (
            <div className="rounded border border-black/20 px-2 py-1">
              <p className="font-semibold uppercase">Catatan Audit</p>
              <p>{report.auditNotes}</p>
            </div>
          ) : null}
        </section>
      ) : null}

      <footer className="mt-6 text-center text-[10px]">
        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="font-semibold uppercase">Kasir / Front Office</p>
            <div className="mt-12 border-t border-black pt-1">{report.cashierName}</div>
          </div>
          <div>
            <p className="font-semibold uppercase">Income Audit / Supervisor</p>
            <div className="mt-12 border-t border-black pt-1">Nama &amp; TTD Supervisor</div>
          </div>
        </div>
        <p className="mt-2 text-[9px] text-black/60">
          Tanda tangan manual (tinta basah) saat serah terima kas dan verifikasi Income Audit.
        </p>
        <p className="mt-1 text-[9px] text-black/60">
          Dicetak dari {report.propertyName} •{" "}
          {safeFormatDateTime(new Date().toISOString(), report.propertyTimezone)}
        </p>
      </footer>
    </article>
  );
}

export function ShiftReportSheet({
  open,
  onClose,
  shiftId,
  subtitle,
}: {
  open: boolean;
  onClose: () => void;
  shiftId: string;
  subtitle?: string;
}) {
  const [report, setReport] = useState<ShiftReport | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  useEffect(() => {
    if (!open) return;
    setState("loading");
    setReport(null);
    let cancelled = false;
    getShiftReportAction(shiftId)
      .then((value) => {
        if (cancelled) return;
        setReport(value);
        setState(value ? "idle" : "error");
      })
      .catch(() => {
        if (cancelled) return;
        setReport(null);
        setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [open, shiftId]);

  useEffect(() => {
    if (!open) return;
    // Capture + stopPropagation so Escape closes only this overlay, not the
    // sheet that opened it (e.g. CloseShiftSheet).
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  const exportCsv = () => {
    if (!report) return;
    const blob = new Blob([shiftReportToCsv(report)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = shiftReportFileName(report);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center lg:items-center lg:p-space-lg"
      role="dialog"
      aria-modal="true"
      aria-label="Report shift kasir"
    >
      <button
        type="button"
        aria-label="Tutup"
        onClick={onClose}
        className="fade-in absolute inset-0 bg-inverse-surface/40 backdrop-blur-[2px]"
      />
      <div className="sheet-in relative flex max-h-[94vh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-2xl bg-surface-container-lowest shadow-xl lg:max-w-4xl lg:rounded-2xl">
        <header className="flex items-start justify-between gap-space-sm px-space-md pb-space-sm pt-space-sm lg:px-space-lg">
          <div className="min-w-0">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-outline-variant lg:hidden" />
            <h2 className="text-headline-sm text-on-surface lg:text-headline-md">
              Report Shift — Income Audit
            </h2>
            <p className="truncate text-body-sm text-on-surface-variant">
              {report
                ? `${report.propertyName} • ${report.shiftLabel} • ${formatDate(report.businessDate, report.propertyTimezone)}`
                : subtitle ?? "Memuat laporan shift…"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="no-scrollbar flex-1 overflow-y-auto px-space-md py-space-sm lg:px-space-lg">
          {state === "loading" ? (
            <div className="flex items-center justify-center gap-2 rounded-xl bg-surface-container-low px-3 py-10 text-label-md text-on-surface-variant">
              <Loader2 className="h-4 w-4 animate-spin" /> Memuat rincian transaksi shift…
            </div>
          ) : state === "error" || !report ? (
            <div className="space-y-1 rounded-xl bg-error-container px-3 py-4 text-on-error-container">
              <p className="text-label-md font-semibold">Report shift tidak dapat dimuat.</p>
              <p className="text-label-sm">
                Shift tidak ditemukan atau role Anda tidak memiliki izin Finance / FO.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-surface-container bg-white shadow-sm">
              <ShiftReportDocument report={report} />
            </div>
          )}
        </div>

        <footer className="flex flex-col gap-2 border-t border-surface-container px-space-md py-space-sm sm:flex-row sm:justify-end lg:px-space-lg">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 items-center justify-center rounded-xl bg-surface-container-low px-4 text-label-md text-on-surface"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!report}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-surface-container px-4 text-label-md text-on-surface disabled:opacity-50"
          >
            <Download className="h-4 w-4" strokeWidth={1.9} /> Export CSV / Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!report}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-primary-container px-4 text-label-md text-on-primary shadow-sm disabled:opacity-50"
          >
            <Printer className="h-4 w-4" strokeWidth={1.9} /> Cetak / Simpan PDF
          </button>
        </footer>
      </div>

      {/* globals.css @media print reveals only this node, so the A4/A5 sheet is
          the shift report without any app chrome. */}
      <div id="shift-report-print" className="hidden print:block">
        {report ? <ShiftReportDocument report={report} /> : null}
      </div>
    </div>
  );
}
