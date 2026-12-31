import type { ReportData, ReportModule } from "./types";

export const REPORT_MODULES: { key: ReportModule; label: string; hint: string }[] = [
  { key: "occupancy", label: "Occupancy & Performance", hint: "Occupancy %, ADR, RevPAR, source mix" },
  { key: "revenue", label: "Revenue & Cashier", hint: "Room vs add-ons, payment methods, handover" },
  { key: "receivables", label: "OTA Receivables", hint: "Unsettled vs settled channel invoices" },
  { key: "tax", label: "Tax PB1 & Service Charge", hint: "Taxable base, service charge, PB1" },
  { key: "housekeeping", label: "Housekeeping Performance", hint: "Rooms cleaned, duration, OOO log" },
];

function cell(value: string | number): string {
  const text = String(value ?? "");
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function reportToCsv(report: ReportData): string {
  const lines: string[] = [];
  const label = REPORT_MODULES.find((item) => item.key === report.module)?.label ?? report.module;
  lines.push(["Report", label].map(cell).join(","));
  lines.push(["From", report.from].map(cell).join(","));
  lines.push(["To", report.to].map(cell).join(","));
  lines.push("");
  lines.push(["Metric", "Value"].map(cell).join(","));
  for (const metric of report.metrics) {
    lines.push([metric.label, metric.value].map(cell).join(","));
  }
  for (const table of report.tables) {
    lines.push("");
    lines.push(table.title);
    lines.push(table.columns.map(cell).join(","));
    for (const row of table.rows) {
      lines.push(row.map(cell).join(","));
    }
  }
  if (report.segmentSummary && report.segmentSummary.length > 0) {
    lines.push("");
    lines.push("Market Segment Summary");
    lines.push(["Segment", "Reservations", "Room nights", "Revenue (Nett)", "Share (%)"].map(cell).join(","));
    for (const row of report.segmentSummary) {
      lines.push(
        [row.label, row.reservations, row.roomNights, row.revenue.toFixed(2), row.share]
          .map(cell)
          .join(","),
      );
    }
  }
  if (report.housekeeping) {
    const { staff, readiness, ooo } = report.housekeeping;
    lines.push("");
    lines.push("Housekeeping Staff Productivity");
    lines.push(["Staff", "Rooms cleaned", "Rooms inspected", "Workload share (%)"].map(cell).join(","));
    for (const row of staff) {
      lines.push([row.staffName, row.roomsCleaned, row.roomsInspected, row.share].map(cell).join(","));
    }
    for (const [title, rows] of [
      ["Housekeeping Room Readiness by Floor", readiness.byFloor],
      ["Housekeeping Room Readiness by Type", readiness.byType],
    ] as const) {
      lines.push("");
      lines.push(title);
      lines.push(["Floor / Category", "Total rooms", "Clean", "Dirty", "OOO", "Ready to sell (%)"].map(cell).join(","));
      for (const row of rows) {
        lines.push([row.label, row.total, row.clean, row.dirty, row.ooo, row.readyPct].map(cell).join(","));
      }
    }
    lines.push("");
    lines.push("Housekeeping Out of Order & Incidents");
    lines.push(["Room", "Room type", "Current status", "Reason / notes", "OOO count"].map(cell).join(","));
    for (const row of ooo) {
      lines.push(
        [row.roomNumber, row.roomTypeName, row.active ? "OUT_OF_ORDER" : "ACTIVE", row.reason, row.frequency]
          .map(cell)
          .join(","),
      );
    }
  }
  return `${lines.join("\n")}\n`;
}

export function reportFileName(module: ReportModule, from: string, to: string): string {
  return `hotel-pms-${module}-${from}-to-${to}.csv`;
}
