"use client";

import { useEffect, useState } from "react";
import { Loader2, Printer, X } from "lucide-react";
import { getEodBundleAction } from "@/app/actions/finance";
import { formatDate, formatIDR, formatNumber } from "@/lib/format";
import { safeFormatDateTime, shiftStatusLabel } from "@/lib/shift";
import type { EodBundle } from "@/lib/types";

function signedIDR(value: number): string {
  return `${value < 0 ? "-" : "+"}${formatIDR(Math.abs(value))}`;
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-1 border-b border-black/40 pb-0.5 text-[11px] font-bold uppercase tracking-wide">
      {children}
    </h2>
  );
}

function SignatureBlocks() {
  return (
    <footer className="mt-6 text-center text-[10px]">
      <div className="grid grid-cols-3 gap-3">
        <div>
          <p className="font-semibold uppercase leading-tight">Diserahkan Oleh</p>
          <p className="text-[9px] text-black/60">Kasir Shift</p>
          <div className="mt-10 border-t border-black pt-1">Nama &amp; TTD</div>
        </div>
        <div>
          <p className="font-semibold uppercase leading-tight">Diperiksa Oleh</p>
          <p className="text-[9px] text-black/60">Supervisor / Shift Berikutnya</p>
          <div className="mt-10 border-t border-black pt-1">Nama &amp; TTD</div>
        </div>
        <div>
          <p className="font-semibold uppercase leading-tight">Diterima Oleh</p>
          <p className="text-[9px] text-black/60">Night Audit / Accounting</p>
          <div className="mt-10 border-t border-black pt-1">Nama &amp; TTD</div>
        </div>
      </div>
      <p className="mt-2 text-[9px] text-black/60">
        Tanda tangan manual (tinta basah) saat serah terima kas, amplop setoran, dan berkas audit.
      </p>
    </footer>
  );
}

/** Consolidated End-of-Day bundle: every shift of one business date in one PDF. */
export function EodBundleDocument({ bundle }: { bundle: EodBundle }) {
  const { reconciliation: cash, methods, sales, shifts, nightAudit } = bundle;
  const methodsTotal = methods.reduce((total, method) => total + method.subtotal, 0);
  const refundsTotal = methods.reduce((total, method) => total + method.refundSubtotal, 0);
  const netTotal = methods.reduce((total, method) => total + method.net, 0);

  return (
    <article className="space-y-3 bg-white p-4 text-black">
      <header className="border-b-2 border-black pb-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide">{bundle.propertyName}</p>
            <h1 className="text-sm font-bold uppercase leading-tight">
              LAPORAN GABUNGAN HARIAN — END OF DAY (EOD)
            </h1>
            <p className="text-[10px]">
              Konsolidasi Sales Summary &amp; Cashier Summary seluruh shift pada satu tanggal buku.
            </p>
          </div>
          <div className="text-right">
            <p className="text-[9px] uppercase tracking-wide text-black/60">Tanggal Buku</p>
            <p className="text-[11px] font-semibold">
              {formatDate(bundle.businessDate, bundle.propertyTimezone)}
            </p>
            <p className="text-[9px] text-black/60">{bundle.businessDate}</p>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[10px] sm:grid-cols-4">
          <div>
            <p className="text-[9px] uppercase tracking-wide text-black/60">Jumlah Shift</p>
            <p className="font-semibold">{formatNumber(shifts.length)} shift</p>
          </div>
          <div>
            <p className="text-[9px] uppercase tracking-wide text-black/60">Occupancy</p>
            <p className="font-semibold">
              {nightAudit ? `${formatNumber(nightAudit.occupancy_rate, 1)}%` : "—"}
            </p>
          </div>
          <div>
            <p className="text-[9px] uppercase tracking-wide text-black/60">Room Revenue (nett)</p>
            <p className="font-semibold">
              {nightAudit ? formatIDR(nightAudit.room_revenue_nett) : "—"}
            </p>
          </div>
          <div>
            <p className="text-[9px] uppercase tracking-wide text-black/60">ARR / RevPAR</p>
            <p className="font-semibold">
              {nightAudit ? `${formatIDR(nightAudit.arr)} / ${formatIDR(nightAudit.revpar)}` : "—"}
            </p>
          </div>
        </div>
      </header>

      <section>
        <SectionHeading>Sales Summary Konsolidasi (Non-Void)</SectionHeading>
        {sales.rows.length === 0 ? (
          <p className="rounded border border-dashed border-black/40 px-2 py-2 text-[10px] text-black/70">
            Tidak ada charge yang diposting pada tanggal buku ini.
          </p>
        ) : (
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="border-b border-black/40 text-left">
                <th className="py-0.5 pr-2 font-semibold">Kategori</th>
                <th className="py-0.5 pr-2 text-right font-semibold">Item</th>
                <th className="py-0.5 pr-2 text-right font-semibold">Nett</th>
                <th className="py-0.5 pr-2 text-right font-semibold">Service + PB1</th>
                <th className="py-0.5 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {sales.rows.map((row) => (
                <tr key={row.category} className="border-b border-black/10">
                  <td className="py-0.5 pr-2">{row.label}</td>
                  <td className="tnum py-0.5 pr-2 text-right">{formatNumber(row.count)}</td>
                  <td className="tnum py-0.5 pr-2 text-right">{formatIDR(row.net)}</td>
                  <td className="tnum py-0.5 pr-2 text-right">{formatIDR(row.tax)}</td>
                  <td className="tnum py-0.5 text-right">{formatIDR(row.gross)}</td>
                </tr>
              ))}
              <tr className="border-t border-black font-bold">
                <td className="py-0.5 pr-2">TOTAL HARI INI</td>
                <td className="tnum py-0.5 pr-2 text-right">
                  {formatNumber(sales.rows.reduce((total, row) => total + row.count, 0))}
                </td>
                <td className="tnum py-0.5 pr-2 text-right">{formatIDR(sales.netTotal)}</td>
                <td className="tnum py-0.5 pr-2 text-right">{formatIDR(sales.taxTotal)}</td>
                <td className="tnum py-0.5 text-right">{formatIDR(sales.grossTotal)}</td>
              </tr>
            </tbody>
          </table>
        )}
        <p className="mt-1 text-[9px] text-black/60">
          Void {formatNumber(sales.voidRebate.voidCount)} charge ({formatIDR(sales.voidRebate.voidTotal)}) •
          Rebate {formatNumber(sales.voidRebate.rebateCount)} baris (
          {formatIDR(sales.voidRebate.rebateTotal)}) — internal audit, tidak masuk invoice tamu.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <section>
          <SectionHeading>Cashier Summary Konsolidasi</SectionHeading>
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="border-b border-black/40 text-left">
                <th className="py-0.5 pr-2 font-semibold">Metode</th>
                <th className="py-0.5 pr-2 text-right font-semibold">Masuk</th>
                <th className="py-0.5 pr-2 text-right font-semibold">Refund</th>
                <th className="py-0.5 text-right font-semibold">Net</th>
              </tr>
            </thead>
            <tbody>
              {methods.map((method) => (
                <tr key={method.method} className="border-b border-black/10">
                  <td className="py-0.5 pr-2">
                    {method.label} <span className="text-black/50">({method.method})</span>
                  </td>
                  <td className="tnum py-0.5 pr-2 text-right">{formatIDR(method.subtotal)}</td>
                  <td className="tnum py-0.5 pr-2 text-right">
                    {method.refundSubtotal > 0 ? `- ${formatIDR(method.refundSubtotal)}` : "—"}
                  </td>
                  <td className="tnum py-0.5 text-right">{formatIDR(method.net)}</td>
                </tr>
              ))}
              <tr className="border-t border-black font-bold">
                <td className="py-0.5 pr-2">TOTAL</td>
                <td className="tnum py-0.5 pr-2 text-right">{formatIDR(methodsTotal)}</td>
                <td className="tnum py-0.5 pr-2 text-right">- {formatIDR(refundsTotal)}</td>
                <td className="tnum py-0.5 text-right">{formatIDR(netTotal)}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section>
          <SectionHeading>Rekonsiliasi Kas Harian</SectionHeading>
          <table className="w-full border-collapse text-[10px]">
            <tbody>
              <tr className="border-b border-black/10">
                <td className="py-0.5 pr-2">Modal Awal (Cash Float)</td>
                <td className="tnum py-0.5 text-right">{formatIDR(cash.cashFloat)}</td>
              </tr>
              <tr className="border-b border-black/10">
                <td className="py-0.5 pr-2">Tunai Masuk</td>
                <td className="tnum py-0.5 text-right">{formatIDR(cash.cashSales)}</td>
              </tr>
              <tr className="border-b border-black/10">
                <td className="py-0.5 pr-2">Refund Tunai</td>
                <td className="tnum py-0.5 text-right">- {formatIDR(cash.cashRefunds)}</td>
              </tr>
              <tr className="border-b border-black/10">
                <td className="py-0.5 pr-2">Mid-Shift Drop</td>
                <td className="tnum py-0.5 text-right">- {formatIDR(cash.midShiftDrops)}</td>
              </tr>
              <tr className="border-b border-black/10 font-bold">
                <td className="py-0.5 pr-2">Ekspektasi Tunai</td>
                <td className="tnum py-0.5 text-right">{formatIDR(cash.expectedDrawerTotal)}</td>
              </tr>
              <tr className="border-b border-black/10">
                <td className="py-0.5 pr-2">Uang Fisik Dihitung</td>
                <td className="tnum py-0.5 text-right">
                  {cash.actualCash === null ? "—" : formatIDR(cash.actualCash)}
                </td>
              </tr>
              <tr className="border-b border-black/10 font-bold">
                <td className="py-0.5 pr-2">Total Uang Setoran</td>
                <td className="tnum py-0.5 text-right">{formatIDR(cash.remittance)}</td>
              </tr>
              <tr>
                <td className="py-0.5 pr-2 font-bold">Selisih Kas</td>
                <td className="tnum py-0.5 text-right font-bold">
                  {cash.variance === null
                    ? "—"
                    : cash.variance === 0
                      ? "Rp 0 (PAS)"
                      : signedIDR(cash.variance)}
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>

      <section>
        <SectionHeading>Breakdown per Shift</SectionHeading>
        {shifts.length === 0 ? (
          <p className="rounded border border-dashed border-black/40 px-2 py-2 text-[10px] text-black/70">
            Belum ada shift terdaftar pada tanggal buku ini.
          </p>
        ) : (
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="border-b border-black/40 text-left">
                <th className="py-0.5 pr-2 font-semibold">Shift</th>
                <th className="py-0.5 pr-2 font-semibold">Kasir</th>
                <th className="py-0.5 pr-2 font-semibold">Status</th>
                <th className="py-0.5 pr-2 text-right font-semibold">Tunai</th>
                <th className="py-0.5 pr-2 text-right font-semibold">Refund</th>
                <th className="py-0.5 pr-2 text-right font-semibold">Drop</th>
                <th className="py-0.5 pr-2 text-right font-semibold">Setoran</th>
                <th className="py-0.5 text-right font-semibold">Selisih</th>
              </tr>
            </thead>
            <tbody>
              {shifts.map((shift) => (
                <tr key={shift.shiftId} className="border-b border-black/10 align-top">
                  <td className="py-0.5 pr-2">{shift.shiftLabel}</td>
                  <td className="py-0.5 pr-2">{shift.cashierName}</td>
                  <td className="py-0.5 pr-2">{shiftStatusLabel(shift.status)}</td>
                  <td className="tnum py-0.5 pr-2 text-right">
                    {formatIDR(shift.reconciliation.systemCashSales)}
                  </td>
                  <td className="tnum py-0.5 pr-2 text-right">
                    {formatIDR(shift.reconciliation.cashRefunds)}
                  </td>
                  <td className="tnum py-0.5 pr-2 text-right">
                    {formatIDR(shift.reconciliation.midShiftDrops)}
                  </td>
                  <td className="tnum py-0.5 pr-2 text-right">
                    {formatIDR(shift.reconciliation.remittance)}
                  </td>
                  <td className="tnum py-0.5 text-right">
                    {shift.reconciliation.variance === null
                      ? "—"
                      : shift.reconciliation.variance === 0
                        ? "Rp 0"
                        : signedIDR(shift.reconciliation.variance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {shifts.some((shift) => shift.varianceNote) ? (
          <ul className="mt-1 space-y-0.5 text-[9px]">
            {shifts
              .filter((shift) => shift.varianceNote)
              .map((shift) => (
                <li key={`note-${shift.shiftId}`}>
                  <span className="font-semibold">{shift.shiftLabel}:</span> {shift.varianceNote}
                </li>
              ))}
          </ul>
        ) : null}
      </section>

      <SignatureBlocks />

      <p className="mt-1 text-center text-[9px] text-black/60">
        Dicetak dari {bundle.propertyName} •{" "}
        {safeFormatDateTime(new Date().toISOString(), bundle.propertyTimezone)}
      </p>
    </article>
  );
}

export function EodBundleSheet({
  open,
  onClose,
  businessDate,
}: {
  open: boolean;
  onClose: () => void;
  businessDate: string;
}) {
  const [bundle, setBundle] = useState<EodBundle | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  useEffect(() => {
    if (!open) return;
    setState("loading");
    setBundle(null);
    let cancelled = false;
    getEodBundleAction(businessDate)
      .then((value) => {
        if (cancelled) return;
        setBundle(value);
        setState(value ? "idle" : "error");
      })
      .catch(() => {
        if (cancelled) return;
        setBundle(null);
        setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [open, businessDate]);

  useEffect(() => {
    if (!open) return;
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

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center lg:items-center lg:p-space-lg"
      role="dialog"
      aria-modal="true"
      aria-label="Laporan gabungan harian"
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
              Laporan Gabungan Harian (EOD Bundle)
            </h2>
            <p className="truncate text-body-sm text-on-surface-variant">
              Tanggal buku {formatDate(businessDate)} • Accounting-ready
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
              <Loader2 className="h-4 w-4 animate-spin" /> Menyiapkan laporan gabungan…
            </div>
          ) : state === "error" || !bundle ? (
            <div className="space-y-1 rounded-xl bg-error-container px-3 py-4 text-on-error-container">
              <p className="text-label-md font-semibold">Laporan gabungan tidak dapat dimuat.</p>
              <p className="text-label-sm">
                Role Anda tidak memiliki izin Finance / Night Audit, atau tanggal buku tidak valid.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-surface-container bg-white shadow-sm">
              <EodBundleDocument bundle={bundle} />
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
            onClick={() => window.print()}
            disabled={!bundle}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-primary-container px-4 text-label-md text-on-primary shadow-sm disabled:opacity-50"
          >
            <Printer className="h-4 w-4" strokeWidth={1.9} /> Cetak / Simpan PDF
          </button>
        </footer>
      </div>

      <div id="eod-bundle-print" className="hidden print:block">
        {bundle ? <EodBundleDocument bundle={bundle} /> : null}
      </div>
    </div>
  );
}
