"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Download, Loader2, Printer, X } from "lucide-react";
import { getShiftReportAction } from "@/app/actions/finance";
import { formatDate, formatIDR, formatNumber } from "@/lib/format";
import { safeFormatDateTime, shiftReportTimeLabel, shiftStatusLabel } from "@/lib/shift";
import { shiftReportFileName, shiftReportToCsv } from "@/lib/shift-report-csv";
import type { ShiftReport } from "@/lib/types";

type ShiftReportView = "cashier" | "sales";

const VIEW_LABEL: Record<ShiftReportView, string> = {
  cashier: "Cashier Summary",
  sales: "Sales Summary",
};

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

function ReportHeader({ report, title, subtitle }: { report: ShiftReport; title: string; subtitle: string }) {
  return (
    <header className="border-b-2 border-black pb-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wide">{report.propertyName}</p>
          <h1 className="text-sm font-bold uppercase leading-tight">{title}</h1>
          <p className="text-[10px]">{subtitle}</p>
        </div>
        <StatusPill status={report.status} />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
        <MetaItem label="Kasir / Front Office" value={report.cashierName} />
        <MetaItem label="Shift" value={report.shiftLabel} />
        <MetaItem label="Tanggal Buku" value={formatDate(report.businessDate, report.propertyTimezone)} />
        <MetaItem label="Shift ID" value={report.shiftId} />
        <MetaItem label="Buka" value={safeFormatDateTime(report.openedAt, report.propertyTimezone)} />
        <MetaItem
          label="Tutup"
          value={
            report.closedAt
              ? safeFormatDateTime(report.closedAt, report.propertyTimezone)
              : "Belum ditutup"
          }
        />
        <MetaItem label="Transaksi" value={`${formatNumber(report.transactionCount)} transaksi`} />
        <MetaItem label="Total Transaksi" value={formatIDR(report.transactionTotal)} />
      </div>
    </header>
  );
}

/** Three physical signature blocks required by hospitality cash handover SOP. */
function SignatureBlocks({ cashierName }: { cashierName: string }) {
  return (
    <footer className="mt-6 text-center text-[10px]">
      <div className="grid grid-cols-3 gap-3">
        <div>
          <p className="font-semibold uppercase leading-tight">Diserahkan Oleh</p>
          <p className="text-[9px] text-black/60">Kasir Shift</p>
          <div className="mt-10 border-t border-black pt-1">{cashierName}</div>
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
        Tanda tangan manual (tinta basah) saat serah terima kas dan amplop setoran.
      </p>
    </footer>
  );
}

/** Per-shift Cashier Summary: money in, refunds, drops, remittance, variance. */
export function ShiftCashierSummaryDocument({ report }: { report: ShiftReport }) {
  const cash = report.reconciliation;
  const methodsTotal = report.methods.reduce((total, method) => total + method.subtotal, 0);
  const refundsTotal = report.methods.reduce((total, method) => total + method.refundSubtotal, 0);
  const netTotal = report.methods.reduce((total, method) => total + method.net, 0);

  return (
    <article className="space-y-3 bg-white p-4 text-black">
      <ReportHeader
        report={report}
        title="CASHIER SUMMARY — PER SHIFT"
        subtitle="Cashier Summary per shift: kas masuk, refund, setoran, dan selisih."
      />

      <section>
        <SectionHeading>Arus Kas &amp; Setoran</SectionHeading>
        <table className="w-full border-collapse text-[11px]">
          <tbody>
            <tr className="border-b border-black/10">
              <td className="py-0.5 pr-2">Modal Awal (Cash Float)</td>
              <td className="tnum py-0.5 text-right">{formatIDR(cash.cashFloat)}</td>
            </tr>
            <tr className="border-b border-black/10">
              <td className="py-0.5 pr-2">Tunai Masuk (Cash In)</td>
              <td className="tnum py-0.5 text-right">{formatIDR(cash.systemCashSales)}</td>
            </tr>
            <tr className="border-b border-black/10">
              <td className="py-0.5 pr-2">Refund Tunai</td>
              <td className="tnum py-0.5 text-right">- {formatIDR(cash.cashRefunds)}</td>
            </tr>
            <tr className="border-b border-black/10">
              <td className="py-0.5 pr-2">Mid-Shift Drop (Setor Brankas)</td>
              <td className="tnum py-0.5 text-right">- {formatIDR(cash.midShiftDrops)}</td>
            </tr>
            <tr className="border-b border-black/10 font-bold">
              <td className="py-0.5 pr-2">Ekspektasi Tunai di Laci</td>
              <td className="tnum py-0.5 text-right">{formatIDR(cash.expectedDrawerTotal)}</td>
            </tr>
            <tr className="border-b border-black/10">
              <td className="py-0.5 pr-2">Uang Fisik Dihitung</td>
              <td className="tnum py-0.5 text-right">
                {cash.actualCash === null ? "—" : formatIDR(cash.actualCash)}
              </td>
            </tr>
            <tr className="border-b border-black/10">
              <td className="py-0.5 pr-2">Modal Awal Ditinggal di Laci</td>
              <td className="tnum py-0.5 text-right">{formatIDR(cash.cashFloat)}</td>
            </tr>
            <tr className="border-b border-black/10 font-bold">
              <td className="py-0.5 pr-2">Uang Setoran (Amplop Tersegel)</td>
              <td className="tnum py-0.5 text-right">{formatIDR(cash.remittance)}</td>
            </tr>
            <tr>
              <td className="py-0.5 pr-2 font-bold">Selisih Kas (Over/Short)</td>
              <td className="tnum py-0.5 text-right font-bold">{varianceLabel(cash.variance)}</td>
            </tr>
          </tbody>
        </table>
        {report.varianceNote ? (
          <p className="mt-1 rounded border border-black/30 px-2 py-1 text-[10px]">
            <span className="font-semibold uppercase">Alasan Selisih:</span> {report.varianceNote}
          </p>
        ) : null}
      </section>

      <section>
        <SectionHeading>Breakdown Arus Kas per Metode</SectionHeading>
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr className="border-b border-black/40 text-left">
              <th className="py-0.5 pr-2 font-semibold">Metode</th>
              <th className="py-0.5 pr-2 text-right font-semibold">Trx</th>
              <th className="py-0.5 pr-2 text-right font-semibold">Masuk</th>
              <th className="py-0.5 pr-2 text-right font-semibold">Refund</th>
              <th className="py-0.5 text-right font-semibold">Net</th>
            </tr>
          </thead>
          <tbody>
            {report.methods.map((method) => (
              <tr key={method.method} className="border-b border-black/10">
                <td className="py-0.5 pr-2">
                  {method.label} <span className="text-black/50">({method.method})</span>
                </td>
                <td className="tnum py-0.5 pr-2 text-right">{formatNumber(method.count)}</td>
                <td className="tnum py-0.5 pr-2 text-right">{formatIDR(method.subtotal)}</td>
                <td className="tnum py-0.5 pr-2 text-right">
                  {method.refundSubtotal > 0 ? `- ${formatIDR(method.refundSubtotal)}` : "—"}
                </td>
                <td className="tnum py-0.5 text-right">{formatIDR(method.net)}</td>
              </tr>
            ))}
            <tr className="border-t border-black font-bold">
              <td className="py-0.5 pr-2">TOTAL</td>
              <td className="tnum py-0.5 pr-2 text-right">{formatNumber(report.transactionCount)}</td>
              <td className="tnum py-0.5 pr-2 text-right">{formatIDR(methodsTotal)}</td>
              <td className="tnum py-0.5 pr-2 text-right">- {formatIDR(refundsTotal)}</td>
              <td className="tnum py-0.5 text-right">{formatIDR(netTotal)}</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-1 text-[9px] text-black/60">
          City Ledger = piutang perusahaan / OTA yang ditagih Finance, bukan uang laci.
        </p>
      </section>

      <section>
        <SectionHeading>Mid-Shift Cash Drop (Setor Brankas)</SectionHeading>
        {report.cashDrops.length === 0 ? (
          <p className="rounded border border-dashed border-black/40 px-2 py-2 text-[10px] text-black/70">
            Tidak ada cash drop pada shift ini. Total drop {formatIDR(report.cashDropTotal)}.
          </p>
        ) : (
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="border-b border-black/40 text-left">
                <th className="py-0.5 pr-2 font-semibold">Jam</th>
                <th className="py-0.5 pr-2 font-semibold">No. Amplop</th>
                <th className="py-0.5 pr-2 font-semibold">Saksi</th>
                <th className="py-0.5 pr-2 font-semibold">Catatan</th>
                <th className="py-0.5 text-right font-semibold">Nominal</th>
              </tr>
            </thead>
            <tbody>
              {report.cashDrops.map((drop) => (
                <tr key={drop.id} className="border-b border-black/10">
                  <td className="py-0.5 pr-2 whitespace-nowrap">
                    {safeFormatDateTime(drop.createdAt, report.propertyTimezone)}
                  </td>
                  <td className="py-0.5 pr-2">{drop.envelopeNumber ?? "—"}</td>
                  <td className="py-0.5 pr-2">{drop.witnessName ?? "—"}</td>
                  <td className="py-0.5 pr-2">{drop.notes ?? "—"}</td>
                  <td className="tnum py-0.5 text-right">{formatIDR(drop.amount)}</td>
                </tr>
              ))}
              <tr className="border-t border-black font-bold">
                <td className="py-0.5" colSpan={4}>
                  TOTAL DROP SHIFT INI
                </td>
                <td className="tnum py-0.5 text-right">{formatIDR(report.cashDropTotal)}</td>
              </tr>
            </tbody>
          </table>
        )}
      </section>

      <section>
        <SectionHeading>Tabel Rincian Transaksi Shift Ini</SectionHeading>
        {report.transactions.length === 0 ? (
          <div className="rounded border border-dashed border-black/40 px-2 py-3 text-center text-[11px] text-black/70">
            <p>Tidak ada transaksi tercatat pada shift ini.</p>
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
              {report.transactions.map((transaction) => (
                <tr key={transaction.id} className="border-b border-black/10 align-top">
                  <td className="py-1 pr-1 whitespace-nowrap">
                    {shiftReportTimeLabel(transaction, report.businessDate, report.propertyTimezone)}
                  </td>
                  <td className="py-1 pr-1">
                    <span className="font-mono">{transaction.bookingCode}</span>
                    <span className="block text-black/60">Kamar {transaction.roomNumber}</span>
                  </td>
                  <td className="py-1 pr-1">{transaction.guestName}</td>
                  <td className="py-1 pr-1 whitespace-nowrap">
                    {transaction.methodLabel}
                    {transaction.isRefund ? " (Refund)" : ""}
                  </td>
                  <td className="py-1 pr-1">{transaction.reference}</td>
                  <td
                    className={`tnum py-1 text-right whitespace-nowrap ${
                      transaction.isRefund ? "text-black/70" : ""
                    }`}
                  >
                    {transaction.isRefund ? "-" : ""}
                    {formatIDR(transaction.amount)}
                  </td>
                </tr>
              ))}
              <tr className="border-t border-black font-bold">
                <td className="py-1" colSpan={5}>
                  TOTAL TRANSAKSI SHIFT ({formatNumber(report.transactionCount)} transaksi, refund{" "}
                  {formatIDR(report.refundTotal)})
                </td>
                <td className="tnum py-1 text-right">{formatIDR(report.transactionTotal)}</td>
              </tr>
            </tbody>
          </table>
        )}
      </section>

      <section>
        <SectionHeading>Checklist SOP Tutup Shift (5 Poin)</SectionHeading>
        <ul className="space-y-0.5 text-[10px]">
          {report.checklist.map((item, index) => (
            <li key={item.key} className="flex gap-1.5">
              <span className="w-3 flex-shrink-0">{item.checked ? "[X]" : "[ ]"}</span>
              <span>
                {index + 1}. {item.label}
              </span>
            </li>
          ))}
        </ul>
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

      <SignatureBlocks cashierName={report.cashierName} />

      <p className="mt-1 text-center text-[9px] text-black/60">
        Dicetak dari {report.propertyName} •{" "}
        {safeFormatDateTime(new Date().toISOString(), report.propertyTimezone)}
      </p>
    </article>
  );
}

/** Per-shift Sales Summary: non-voided charges per category + internal void/rebate line. */
export function ShiftSalesSummaryDocument({ report }: { report: ShiftReport }) {
  const sales = report.sales;

  return (
    <article className="space-y-3 bg-white p-4 text-black">
      <ReportHeader
        report={report}
        title="SALES SUMMARY — PER SHIFT"
        subtitle="Ringkasan penjualan per shift: charge non-void per kategori."
      />

      <section>
        <SectionHeading>Penjualan per Kategori (Charge Non-Void)</SectionHeading>
        {sales.rows.length === 0 ? (
          <div className="rounded border border-dashed border-black/40 px-2 py-3 text-center text-[11px] text-black/70">
            Tidak ada charge yang diposting pada shift ini.
          </div>
        ) : (
          <table className="w-full border-collapse text-[11px]">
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
                  <td className="py-0.5 pr-2">
                    {row.label} <span className="text-black/50">({row.category})</span>
                  </td>
                  <td className="tnum py-0.5 pr-2 text-right">{formatNumber(row.count)}</td>
                  <td className="tnum py-0.5 pr-2 text-right">{formatIDR(row.net)}</td>
                  <td className="tnum py-0.5 pr-2 text-right">{formatIDR(row.tax)}</td>
                  <td className="tnum py-0.5 text-right">{formatIDR(row.gross)}</td>
                </tr>
              ))}
              <tr className="border-t border-black font-bold">
                <td className="py-0.5 pr-2">TOTAL PENJUALAN SHIFT</td>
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
      </section>

      <section>
        <SectionHeading>Void &amp; Rebate (Internal Audit)</SectionHeading>
        <table className="w-full border-collapse text-[11px]">
          <tbody>
            <tr className="border-b border-black/10">
              <td className="py-0.5 pr-2">Charge di-void (tidak masuk invoice tamu)</td>
              <td className="tnum py-0.5 pr-2 text-right">{formatNumber(sales.voidRebate.voidCount)}</td>
              <td className="tnum py-0.5 text-right">{formatIDR(sales.voidRebate.voidTotal)}</td>
            </tr>
            <tr>
              <td className="py-0.5 pr-2">Baris rebate (negatif, tetap tampil di invoice tamu)</td>
              <td className="tnum py-0.5 pr-2 text-right">{formatNumber(sales.voidRebate.rebateCount)}</td>
              <td className="tnum py-0.5 text-right">{formatIDR(sales.voidRebate.rebateTotal)}</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-1 text-[9px] text-black/60">
          Baris di atas hanya untuk transparansi audit internal dan tidak muncul pada Guest Invoice.
        </p>
      </section>

      <section>
        <SectionHeading>Ringkasan Kas Shift</SectionHeading>
        <table className="w-full border-collapse text-[11px]">
          <tbody>
            <tr className="border-b border-black/10">
              <td className="py-0.5 pr-2">Tunai Masuk</td>
              <td className="tnum py-0.5 text-right">
                {formatIDR(report.reconciliation.systemCashSales)}
              </td>
            </tr>
            <tr className="border-b border-black/10">
              <td className="py-0.5 pr-2">Refund (semua metode)</td>
              <td className="tnum py-0.5 text-right">- {formatIDR(report.refundTotal)}</td>
            </tr>
            <tr className="border-b border-black/10">
              <td className="py-0.5 pr-2">City Ledger (AR perusahaan / OTA)</td>
              <td className="tnum py-0.5 text-right">{formatIDR(report.cityLedgerTotal)}</td>
            </tr>
            <tr className="border-b border-black/10">
              <td className="py-0.5 pr-2">Mid-Shift Drop</td>
              <td className="tnum py-0.5 text-right">{formatIDR(report.cashDropTotal)}</td>
            </tr>
            <tr>
              <td className="py-0.5 pr-2 font-bold">Uang Setoran (Amplop)</td>
              <td className="tnum py-0.5 text-right font-bold">
                {formatIDR(report.reconciliation.remittance)}
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <SignatureBlocks cashierName={report.cashierName} />

      <p className="mt-1 text-center text-[9px] text-black/60">
        Dicetak dari {report.propertyName} •{" "}
        {safeFormatDateTime(new Date().toISOString(), report.propertyTimezone)}
      </p>
    </article>
  );
}

export function ShiftReportDocument({ report }: { report: ShiftReport }) {
  return <ShiftCashierSummaryDocument report={report} />;
}

export function ShiftReportSheet({
  open,
  onClose,
  shiftId,
  subtitle,
  initialView = "cashier",
}: {
  open: boolean;
  onClose: () => void;
  shiftId: string;
  subtitle?: string;
  initialView?: ShiftReportView;
}) {
  const [report, setReport] = useState<ShiftReport | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [view, setView] = useState<ShiftReportView>(initialView);

  useEffect(() => {
    if (!open) return;
    setState("loading");
    setReport(null);
    setView(initialView);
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
  }, [open, shiftId, initialView]);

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
              Report Shift — {VIEW_LABEL[view]}
            </h2>
            <p className="truncate text-body-sm text-on-surface-variant">
              {report
                ? `${report.propertyName} • ${report.shiftLabel} • ${formatDate(
                    report.businessDate,
                    report.propertyTimezone,
                  )}`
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

        <div className="px-space-md pb-space-sm lg:px-space-lg">
          <div className="grid grid-cols-2 gap-1.5">
            {(["cashier", "sales"] as ShiftReportView[]).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setView(option)}
                aria-pressed={view === option}
                className={`h-9 rounded-lg text-label-sm transition ${
                  view === option
                    ? "bg-primary-container text-on-primary shadow-sm"
                    : "bg-surface-container-low text-on-surface-variant"
                }`}
              >
                {VIEW_LABEL[option]}
              </button>
            ))}
          </div>
        </div>

        <div className="no-scrollbar flex-1 overflow-y-auto px-space-md py-space-sm lg:px-space-lg">
          {state === "loading" ? (
            <div className="flex items-center justify-center gap-2 rounded-xl bg-surface-container-low px-3 py-10 text-label-md text-on-surface-variant">
              <Loader2 className="h-4 w-4 animate-spin" /> Memuat rincian shift…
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
              {view === "cashier" ? (
                <ShiftCashierSummaryDocument report={report} />
              ) : (
                <ShiftSalesSummaryDocument report={report} />
              )}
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
          the selected per-shift report without any app chrome. */}
      <div id="shift-report-print" className="hidden print:block">
        {report ? (
          view === "cashier" ? (
            <ShiftCashierSummaryDocument report={report} />
          ) : (
            <ShiftSalesSummaryDocument report={report} />
          )
        ) : null}
      </div>
    </div>
  );
}
