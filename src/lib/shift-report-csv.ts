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
  lines.push(row(["Modal Laci", money(reconciliation.cashFloat)]));
  lines.push(row(["Pemasukan Tunai", money(reconciliation.systemCashSales)]));
  lines.push(row(["Total Seharusnya di Laci", money(reconciliation.expectedDrawerTotal)]));
  lines.push(row(["Uang Fisik", money(reconciliation.actualCash)]));
  lines.push(row(["Setoran Finance", money(reconciliation.targetDeposit)]));
  lines.push(row(["Selisih Kas", money(reconciliation.variance)]));
  lines.push("");

  lines.push(row(["REKAP PER METODE PEMBAYARAN"]));
  lines.push(row(["Metode", "Jumlah Transaksi", "Subtotal (IDR)"]));
  for (const method of report.methods) {
    lines.push(row([`${method.label} (${method.method})`, method.count, money(method.subtotal)]));
  }
  lines.push(row(["TOTAL", report.transactionCount, money(report.transactionTotal)]));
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

  lines.push(row(["TANDA TANGAN"]));
  lines.push(row(["Kasir / Front Office", report.cashierName, "Income Audit / Supervisor", ""]));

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
