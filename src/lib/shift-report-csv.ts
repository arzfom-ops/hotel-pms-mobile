import { shiftReportTimeLabel, shiftStatusLabel } from "./shift";
import type { ShiftReport } from "./types";

function cell(value: string | number | null | undefined): string {
  const text = String(value ?? "");
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function row(values: (string | number | null | undefined)[]): string {
  return values.map(cell).join(",");
}

function money(value: number | null): string {
  return value === null ? "" : String(Math.round(value));
}

/** "2026-12-30 07:00" — Excel reads this as a datetime in both en-US and id-ID. */
function dateTimeCell(iso: string | null, timezone: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}`;
}

/**
 * Cashier shift report as CSV. The leading UTF-8 BOM keeps Indonesian characters
 * and thousand separators readable when Microsoft Excel opens the file directly.
 */
export function shiftReportToCsv(report: ShiftReport): string {
  const { reconciliation } = report;
  const lines: string[] = [];

  lines.push(row(["CASHIER SHIFT REPORT — INCOME AUDIT"]));
  lines.push(row(["Properti", report.propertyName]));
  lines.push(row(["Shift ID", report.shiftId]));
  lines.push(row(["Kasir / Front Office", report.cashierName]));
  lines.push(row(["Shift", report.shiftLabel]));
  lines.push(row(["Tanggal Buku", report.businessDate]));
  lines.push(row(["Buka", dateTimeCell(report.openedAt, report.propertyTimezone)]));
  lines.push(
    row(["Tutup", report.closedAt ? dateTimeCell(report.closedAt, report.propertyTimezone) : "Belum ditutup"]),
  );
  lines.push(row(["Status", shiftStatusLabel(report.status)]));
  lines.push(row(["Catatan Kasir", report.notes ?? ""]));
  lines.push(row(["Catatan Audit", report.auditNotes ?? ""]));
  lines.push("");

  lines.push(row(["RINGKASAN REKONSILIASI KAS TUNAI"]));
  lines.push(row(["Komponen", "Nominal (IDR)"]));
  lines.push(row(["Modal Awal (Cash Float)", money(reconciliation.cashFloat)]));
  lines.push(row(["Tunai Masuk", money(reconciliation.systemCashSales)]));
  lines.push(row(["Refund Tunai", money(reconciliation.cashRefunds)]));
  lines.push(row(["Mid-Shift Drop", money(reconciliation.midShiftDrops)]));
  lines.push(row(["Ekspektasi Tunai di Laci", money(reconciliation.expectedDrawerTotal)]));
  lines.push(row(["Uang Fisik", money(reconciliation.actualCash)]));
  lines.push(row(["Uang Setoran (Amplop)", money(reconciliation.remittance)]));
  lines.push(row(["Selisih Kas", money(reconciliation.variance)]));
  lines.push(row(["Alasan Selisih", report.varianceNote ?? ""]));
  lines.push("");

  lines.push(row(["REKAP PER METODE PEMBAYARAN"]));
  lines.push(row(["Metode", "Jumlah Transaksi", "Masuk (IDR)", "Refund (IDR)", "Net (IDR)"]));
  for (const method of report.methods) {
    lines.push(
      row([
        `${method.label} (${method.method})`,
        method.count,
        money(method.subtotal),
        money(method.refundSubtotal),
        money(method.net),
      ]),
    );
  }
  lines.push(
    row([
      "TOTAL",
      report.transactionCount,
      money(report.methods.reduce((total, method) => total + method.subtotal, 0)),
      money(report.methods.reduce((total, method) => total + method.refundSubtotal, 0)),
      money(report.methods.reduce((total, method) => total + method.net, 0)),
    ]),
  );
  lines.push("");

  lines.push(row(["RINGKASAN PENJUALAN PER KATEGORI (NON-VOID)"]));
  lines.push(row(["Kategori", "Item", "Nett (IDR)", "Service + PB1 (IDR)", "Total (IDR)"]));
  for (const salesRow of report.sales.rows) {
    lines.push(
      row([`${salesRow.label} (${salesRow.category})`, salesRow.count, money(salesRow.net), money(salesRow.tax), money(salesRow.gross)]),
    );
  }
  lines.push(
    row([
      "TOTAL PENJUALAN SHIFT",
      report.sales.rows.reduce((total, salesRow) => total + salesRow.count, 0),
      money(report.sales.netTotal),
      money(report.sales.taxTotal),
      money(report.sales.grossTotal),
    ]),
  );
  lines.push(
    row([
      "VOID (internal)",
      report.sales.voidRebate.voidCount,
      "",
      "",
      money(report.sales.voidRebate.voidTotal),
    ]),
  );
  lines.push(
    row([
      "REBATE (internal)",
      report.sales.voidRebate.rebateCount,
      "",
      "",
      money(report.sales.voidRebate.rebateTotal),
    ]),
  );
  lines.push("");

  lines.push(row(["MID-SHIFT CASH DROP (SETOR BRANKAS)"]));
  lines.push(row(["Waktu", "No. Amplop", "Saksi", "Catatan", "Nominal (IDR)"]));
  if (report.cashDrops.length === 0) {
    lines.push(row(["Tidak ada cash drop pada shift ini."]));
  } else {
    for (const drop of report.cashDrops) {
      lines.push(
        row([
          dateTimeCell(drop.createdAt, report.propertyTimezone),
          drop.envelopeNumber ?? "",
          drop.witnessName ?? "",
          drop.notes ?? "",
          money(drop.amount),
        ]),
      );
    }
  }
  lines.push(row(["TOTAL DROP", "", "", "", money(report.cashDropTotal)]));
  lines.push("");

  lines.push(row(["RINCIAN TRANSAKSI SHIFT INI"]));
  lines.push(row(["Jam", "Kode Booking", "Kamar", "Tamu", "Metode", "Referensi / Catatan", "Nominal (IDR)"]));
  if (report.transactions.length === 0) {
    lines.push(row(["Tidak ada transaksi tercatat pada shift ini."]));
  } else {
    for (const transaction of report.transactions) {
      lines.push(
        row([
          shiftReportTimeLabel(transaction, report.businessDate, report.propertyTimezone),
          transaction.bookingCode,
          transaction.roomNumber,
          transaction.guestName,
          transaction.methodLabel,
          transaction.reference,
          money(transaction.amount),
        ]),
      );
    }
  }
  lines.push("");

  lines.push(row(["CHECKLIST SOP TUTUP SHIFT (5 POIN)"]));
  lines.push(row(["Poin", "Checklist", "Status"]));
  report.checklist.forEach((item, index) => {
    lines.push(row([index + 1, item.label, item.checked ? "OK" : "BELUM"]));
  });
  lines.push("");

  lines.push(row(["TANDA TANGAN"]));
  lines.push(row(["Diserahkan Oleh — Kasir Shift", report.cashierName]));
  lines.push(row(["Diperiksa Oleh — Supervisor / Shift Berikutnya", ""]));
  lines.push(row(["Diterima Oleh — Night Audit / Accounting", ""]));

  return `\uFEFF${lines.join("\n")}\n`;
}

function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "kasir"
  );
}

export function shiftReportFileName(report: ShiftReport): string {
  return `shift-report-${report.businessDate}-${slug(report.cashierName)}.csv`;
}
