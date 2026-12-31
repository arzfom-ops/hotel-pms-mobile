"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Check,
  ChevronDown,
  CircleCheck,
  Clock3,
  Download,
  Hotel,
  Landmark,
  Lightbulb,
  Percent,
  Printer,
  ReceiptText,
  Sparkles,
  Tags,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";

import { REPORT_MODULES } from "@/lib/csv";
import { can } from "@/lib/permissions";
import { addDays, formatDate, formatIDR, formatNumber } from "@/lib/format";
import type {
  HousekeepingOooRow,
  HousekeepingSummary,
  ReportData,
  ReportModule,
  ReportTable,
  SegmentSummaryRow,
} from "@/lib/types";

const MODULE_ICONS: Record<ReportModule, [typeof Hotel, typeof Hotel, typeof Hotel, typeof Hotel]> = {
  occupancy: [Hotel, Wallet, TrendingUp, Sparkles],
  revenue: [Wallet, ReceiptText, TrendingUp, Percent],
  receivables: [Landmark, CircleCheck, ReceiptText, Landmark],
  tax: [Percent, Landmark, Wallet, ReceiptText],
  housekeeping: [Sparkles, Clock3, CircleCheck, Wrench],
};

const KPI_TONES = ["text-primary-container", "text-secondary", "text-tertiary-container", "text-on-surface-variant"];
const BAR_COLORS = [
  "bg-primary-container",
  "bg-secondary",
  "bg-tertiary-container",
  "bg-surface-container-highest",
  "bg-error",
];

function toNumber(value: string | number): number {
  if (typeof value === "number") return value;
  const digits = value.replace(/[^\d-]/g, "");
  return digits ? Number(digits) : 0;
}

export function ReportsClient({
  report,
  permissions,
  today,
}: {
  report: ReportData;
  permissions: string[];
  today: string;
}) {
  const router = useRouter();
  const [from, setFrom] = useState(report.from);
  const [to, setTo] = useState(report.to);
  const [menuOpen, setMenuOpen] = useState(false);
  const [readinessMode, setReadinessMode] = useState<"floor" | "type">("floor");
  const canExport = can(permissions, "reports.export");

  const activeModule = REPORT_MODULES.find((item) => item.key === report.module) ?? REPORT_MODULES[0];
  const moduleIndex = REPORT_MODULES.findIndex((item) => item.key === report.module) + 1;
  const icons = MODULE_ICONS[report.module];

  const exportHref = useMemo(
    () => `/api/reports/export?module=${report.module}&from=${from}&to=${to}`,
    [report.module, from, to],
  );

  const apply = (module: string, nextFrom: string, nextTo: string) => {
    router.push(`/reports?module=${module}&from=${nextFrom}&to=${nextTo}`);
  };

  const presets = [
    { label: "Hari Ini", from: today, to: today },
    { label: "7 Hari", from: addDays(today, -6), to: today },
    { label: "30 Hari", from: addDays(today, -29), to: today },
    { label: "Bulan Ini", from: `${today.slice(0, 7)}-01`, to: today },
  ];
  const activePreset = presets.find((preset) => preset.from === from && preset.to === to)?.label;

  // Housekeeping renders its own operational blocks (v1.10.4), so the generic
  // composition/detail table treatment does not apply to that module.
  const housekeeping = report.housekeeping;
  const breakdown = housekeeping ? undefined : report.tables[0];
  const detailTables = breakdown ? report.tables.slice(1) : report.tables;

  return (
    <div className="pb-space-md">
      {/* ===================== DESKTOP (>= lg) ===================== */}
      <div className="hidden lg:flex lg:flex-col lg:gap-space-md">
        <div className="flex flex-wrap items-end justify-between gap-space-md pt-space-md">
          <div className="min-w-0">
            <span className="text-label-sm uppercase tracking-wider text-outline">Laporan &amp; Analisis</span>
            <h1 className="text-headline-lg tracking-tight text-on-surface">Laporan &amp; Analisis Properti</h1>
            <p className="mt-0.5 text-body-md text-on-surface-variant">
              {activeModule.label} • {formatDate(report.from)} – {formatDate(report.to)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canExport ? (
              <a
                href={exportHref}
                className="flex h-10 items-center gap-1.5 rounded-lg bg-primary-container px-3.5 text-label-md text-on-primary shadow-sm transition hover:bg-primary"
              >
                <Download className="h-[18px] w-[18px]" strokeWidth={1.9} /> Export CSV
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => window.print()}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-md text-on-surface shadow-sm transition hover:bg-surface-container-low"
            >
              <Printer className="h-[18px] w-[18px]" strokeWidth={1.9} /> Cetak PDF
            </button>
          </div>
        </div>

        {/* Module tabs */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-surface-container-lowest p-1.5 shadow-sm">
          {REPORT_MODULES.map((item, index) => {
            const active = item.key === report.module;
            const Icon = MODULE_ICONS[item.key][0];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => apply(item.key, from, to)}
                aria-pressed={active}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-label-md transition-all ${
                  active
                    ? "bg-primary-container text-on-primary shadow-sm"
                    : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.9} />
                <span>
                  {index + 1}. {item.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Date range */}
        <div className="flex flex-wrap items-center justify-between gap-space-sm rounded-xl bg-surface-container-lowest p-space-sm shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setFrom(preset.from);
                  setTo(preset.to);
                  apply(report.module, preset.from, preset.to);
                }}
                className={`flex h-9 items-center gap-1.5 rounded-full px-3.5 text-label-sm transition ${
                  activePreset === preset.label
                    ? "bg-primary-container text-on-primary shadow-sm"
                    : "bg-surface-container-low text-on-surface hover:bg-surface-container"
                }`}
              >
                {activePreset === preset.label ? <CalendarDays className="h-4 w-4" strokeWidth={1.9} /> : null}
                {preset.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 rounded-lg bg-surface-container-low px-2.5 py-1.5">
              <span className="text-label-sm text-on-surface-variant">Dari</span>
              <input
                type="date"
                value={from}
                max={to}
                onChange={(event) => setFrom(event.target.value)}
                className="bg-transparent text-label-md text-on-surface outline-none"
              />
            </label>
            <label className="flex items-center gap-1.5 rounded-lg bg-surface-container-low px-2.5 py-1.5">
              <span className="text-label-sm text-on-surface-variant">Sampai</span>
              <input
                type="date"
                value={to}
                min={from}
                max={today}
                onChange={(event) => setTo(event.target.value)}
                className="bg-transparent text-label-md text-on-surface outline-none"
              />
            </label>
            <button
              type="button"
              onClick={() => apply(report.module, from, to)}
              className="flex h-9 items-center gap-1 rounded-lg bg-primary-container px-3 text-label-sm text-on-primary shadow-sm"
            >
              <CalendarDays className="h-4 w-4" /> Terapkan
            </button>
          </div>
        </div>

        {/* KPI row */}
        <section className="grid grid-cols-2 gap-space-md lg:grid-cols-4">
          {report.metrics.slice(0, 4).map((metric, index) => {
            const Icon = icons[index] ?? Hotel;
            return (
              <div
                key={metric.label}
                className="relative flex min-h-[128px] flex-col justify-between overflow-hidden rounded-xl bg-surface-container-lowest p-space-md shadow-sm"
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-label-sm leading-tight text-on-surface-variant">{metric.label}</span>
                  <span className={`flex items-center justify-center rounded-md bg-surface-container-low p-1.5 ${KPI_TONES[index]}`}>
                    <Icon className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                </div>
                <div className="mt-2 min-w-0">
                  <div className="tnum truncate text-headline-lg font-bold tracking-tight text-on-surface">
                    {metric.value}
                  </div>
                  {metric.hint ? (
                    <p className="mt-0.5 truncate text-label-sm text-outline">{metric.hint}</p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </section>

        {/* Trend + composition */}
        <div className="grid grid-cols-1 items-start gap-space-md lg:grid-cols-12">
          {report.trend && report.trend.length > 0 ? (
            <section className="flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-space-md shadow-sm lg:col-span-7">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-headline-sm text-on-surface">Tren Okupansi Harian</h2>
                  <p className="text-body-sm text-on-surface-variant">
                    {report.trend.length} hari terakhir • puncak{" "}
                    {Math.max(...report.trend.map((point) => point.value)).toFixed(1)}%
                  </p>
                </div>
                <span className="flex-shrink-0 rounded-full bg-tertiary-fixed px-2 py-0.5 text-label-sm text-on-tertiary-fixed">
                  Stabil
                </span>
              </div>
              <div className="flex h-48 w-full items-end gap-1.5 pt-1">
                {report.trend.map((point, index) => {
                  const last = index === report.trend!.length - 1;
                  return (
                    <div
                      key={`${point.label}-${index}`}
                      className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                    >
                      <div
                        className={`w-full rounded-t-sm ${last ? "bg-primary-container" : "bg-surface-container-high"}`}
                        style={{ height: `${Math.max(6, Math.min(100, point.value))}%` }}
                        title={`${point.value}%`}
                      />
                      <span className={`text-[10px] ${last ? "font-bold text-primary-container" : "text-outline"}`}>
                        {point.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {breakdown && breakdown.rows.length > 0 ? (
            <div className={report.trend && report.trend.length > 0 ? "lg:col-span-5" : "lg:col-span-12"}>
              <BreakdownCard
                table={breakdown}
                label={report.module === "occupancy" ? "Komposisi Sumber Tamu" : breakdown.title}
              />
            </div>
          ) : null}
        </div>

        {housekeeping ? (
          <>
            <StaffProductivityCard rows={housekeeping.staff} />
            <RoomReadinessCard
              readiness={housekeeping.readiness}
              mode={readinessMode}
              onModeChange={setReadinessMode}
            />
            <OutOfOrderCard rows={housekeeping.ooo} />
          </>
        ) : null}

        {report.segmentSummary && report.segmentSummary.length > 0 ? (
          <SegmentSummaryCard rows={report.segmentSummary} />
        ) : null}

        {/* Detail tables */}
        {detailTables.map((table) => (
          <TableCard key={table.title} table={table} />
        ))}

        {/* Insight */}
        <section className="flex items-start gap-3 rounded-xl bg-surface-container-low p-space-md">
          <span className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary">
            <Lightbulb className="h-[18px] w-[18px]" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <p className="text-label-lg text-on-surface">Rekomendasi Operasional</p>
            <p className="mt-0.5 text-body-md leading-relaxed text-on-surface-variant">
              {buildInsight(report, breakdown)}
            </p>
          </div>
        </section>
      </div>

      {/* ===================== MOBILE (< lg) — unchanged ===================== */}
      <div className="space-y-4 lg:hidden">
      {/* Title + export */}
      <section className="flex items-center justify-between gap-space-sm pt-1">
        <div className="min-w-0">
          <span className="text-label-sm uppercase tracking-wider text-outline">Laporan Properti</span>
          <h2 className="line-clamp-2 text-headline-md leading-tight text-on-surface">{activeModule.label}</h2>
        </div>
        {canExport ? (
          <a
            href={exportHref}
            className="flex h-10 flex-shrink-0 items-center gap-1.5 rounded-lg bg-surface-container-lowest px-3.5 text-label-md text-primary-container shadow-sm transition hover:bg-surface-container-low active:scale-95"
          >
            <Download className="h-[18px] w-[18px]" strokeWidth={1.9} />
            Export CSV
          </a>
        ) : null}
      </section>

      {/* Module selector */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((value) => !value)}
          className="flex h-11 w-full items-center justify-between gap-2 rounded-xl bg-surface-container-lowest px-3.5 text-left shadow-sm transition hover:bg-surface-container-low"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 flex-shrink-0 rounded-full bg-primary-container" />
            <span className="truncate text-label-lg text-on-surface">
              {moduleIndex}. {activeModule.label}
            </span>
            <span className="flex-shrink-0 rounded-full bg-surface-container px-1.5 py-0.5 text-label-sm text-on-surface-variant">
              Modul
            </span>
          </div>
          <ChevronDown
            className={`h-5 w-5 flex-shrink-0 text-outline transition-transform ${menuOpen ? "rotate-180" : ""}`}
            strokeWidth={1.9}
          />
        </button>

        {menuOpen ? (
          <div className="fade-in absolute left-0 right-0 top-12 z-30 flex flex-col gap-1 rounded-xl bg-surface-container-lowest p-1.5 shadow-md">
            {REPORT_MODULES.map((item, index) => {
              const active = item.key === report.module;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    apply(item.key, from, to);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-label-md transition ${
                    active
                      ? "bg-surface-container text-primary-container"
                      : "text-on-surface hover:bg-surface-container-low"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate">
                      {index + 1}. {item.label}
                    </span>
                    <span className="block truncate text-label-sm text-on-surface-variant">{item.hint}</span>
                  </span>
                  {active ? <Check className="h-4 w-4 flex-shrink-0" /> : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Date range */}
      <div className="space-y-2">
        <div className="no-scrollbar -mx-margin-mobile flex items-center gap-1.5 overflow-x-auto px-margin-mobile">
          {presets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setFrom(preset.from);
                setTo(preset.to);
                apply(report.module, preset.from, preset.to);
              }}
              className={`flex h-8 flex-shrink-0 items-center gap-1.5 rounded-full px-3 text-label-sm transition ${
                activePreset === preset.label
                  ? "bg-primary-container text-on-primary shadow-sm"
                  : "bg-surface-container-lowest text-on-surface shadow-sm"
              }`}
            >
              {activePreset === preset.label ? <CalendarDays className="h-4 w-4" strokeWidth={1.9} /> : null}
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-xl bg-surface-container-lowest p-2.5 shadow-sm">
          <label className="flex min-w-0 flex-1 flex-col">
            <span className="text-[10px] font-bold uppercase tracking-wide text-on-surface-variant">Dari</span>
            <input
              type="date"
              value={from}
              max={to}
              onChange={(event) => setFrom(event.target.value)}
              className="w-full bg-transparent text-label-md text-on-surface outline-none"
            />
          </label>
          <span className="h-6 w-px flex-shrink-0 bg-surface-container-high" />
          <label className="flex min-w-0 flex-1 flex-col">
            <span className="text-[10px] font-bold uppercase tracking-wide text-on-surface-variant">Sampai</span>
            <input
              type="date"
              value={to}
              min={from}
              max={today}
              onChange={(event) => setTo(event.target.value)}
              className="w-full bg-transparent text-label-md text-on-surface outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => apply(report.module, from, to)}
            className="flex h-9 flex-shrink-0 items-center gap-1 rounded-lg bg-primary-container px-2.5 text-label-sm text-on-primary shadow-sm"
          >
            <CalendarDays className="h-4 w-4" /> Terapkan
          </button>
        </div>
        <p className="px-space-xs text-label-sm text-outline">
          {formatDate(report.from)} – {formatDate(report.to)}
        </p>
      </div>

      {/* 2x2 KPI grid */}
      <section className="grid grid-cols-2 gap-gutter-mobile">
        {report.metrics.slice(0, 4).map((metric, index) => {
          const Icon = icons[index] ?? Hotel;
          return (
            <div
              key={metric.label}
              className="relative flex min-h-[110px] flex-col justify-between overflow-hidden rounded-xl bg-surface-container-lowest p-3.5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-1">
                <span className="text-label-sm leading-tight text-on-surface-variant">{metric.label}</span>
                <span className={`flex items-center justify-center rounded-md bg-surface-container-low p-1 ${KPI_TONES[index]}`}>
                  <Icon className="h-4 w-4" strokeWidth={1.9} />
                </span>
              </div>
              <div className="mt-2 min-w-0">
                <div
                  className={`tnum truncate font-bold tracking-tight text-on-surface ${
                    metric.value.length > 11 ? "text-headline-sm" : "text-headline-lg-mobile"
                  }`}
                >
                  {metric.value}
                </div>
                {metric.hint ? (
                  <p className="mt-0.5 truncate text-label-sm text-outline">{metric.hint}</p>
                ) : null}
              </div>
            </div>
          );
        })}
      </section>

      {/* Daily trend */}
      {report.trend && report.trend.length > 0 ? (
        <section className="flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-headline-sm text-on-surface">Tren Okupansi Harian</h3>
              <p className="text-body-sm text-on-surface-variant">
                {report.trend.length} hari terakhir • puncak{" "}
                {Math.max(...report.trend.map((point) => point.value)).toFixed(1)}%
              </p>
            </div>
            <span className="flex-shrink-0 rounded-full bg-tertiary-fixed px-2 py-0.5 text-label-sm text-on-tertiary-fixed">
              Stabil
            </span>
          </div>
          <div className="flex h-24 w-full items-end gap-1.5 pt-1">
            {report.trend.map((point, index) => {
              const last = index === report.trend!.length - 1;
              return (
                <div key={`${point.label}-${index}`} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <div
                    className={`w-full rounded-t-sm ${last ? "bg-primary-container" : "bg-surface-container-high"}`}
                    style={{ height: `${Math.max(6, Math.min(100, point.value))}%` }}
                    title={`${point.value}%`}
                  />
                  <span className={`text-[10px] ${last ? "font-bold text-primary-container" : "text-outline"}`}>
                    {point.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Breakdown composition */}
      {breakdown && breakdown.rows.length > 0 ? (
        <BreakdownCard table={breakdown} label={report.module === "occupancy" ? "Komposisi Sumber Tamu" : breakdown.title} />
      ) : null}

      {housekeeping ? (
        <>
          <StaffProductivityCard rows={housekeeping.staff} />
          <RoomReadinessCard
            readiness={housekeeping.readiness}
            mode={readinessMode}
            onModeChange={setReadinessMode}
          />
          <OutOfOrderCard rows={housekeeping.ooo} />
        </>
      ) : null}

      {report.segmentSummary && report.segmentSummary.length > 0 ? (
        <SegmentSummaryCard rows={report.segmentSummary} />
      ) : null}

      {/* Detail tables */}
      {detailTables.map((table) => (
        <TableCard key={table.title} table={table} />
      ))}

      {/* Insight */}
      <section className="flex items-start gap-3 rounded-xl bg-surface-container-low p-3.5">
        <span className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary">
          <Lightbulb className="h-[18px] w-[18px]" strokeWidth={1.9} />
        </span>
        <div className="min-w-0">
          <p className="text-label-md text-on-surface">Rekomendasi</p>
          <p className="mt-0.5 text-body-sm leading-snug text-on-surface-variant">
            {buildInsight(report, breakdown)}
          </p>
        </div>
      </section>

      {!canExport ? (
        <p className="px-space-xs text-label-sm text-outline">
          Role Anda dapat melihat laporan tetapi tidak mengekspor CSV.
        </p>
      ) : null}
      </div>

      {/* Print-only report. globals.css @media print reveals #reports-print so
          "Cetak PDF" prints the active report instead of a blank page. */}
      <div id="reports-print" className="hidden print:block">
        <div className="space-y-3 bg-white p-2 text-black">
          <header className="border-b-2 border-black pb-2">
            <h1 className="text-lg font-bold uppercase leading-tight">{activeModule.label}</h1>
            <p className="text-xs">
              {formatDate(report.from)} – {formatDate(report.to)}
            </p>
          </header>

          <section>
            <h2 className="mb-1 text-sm font-bold uppercase">Ringkasan</h2>
            <table className="w-full border-collapse text-xs">
              <tbody>
                {report.metrics.map((metric) => (
                  <tr key={metric.label} className="border-b border-black/20">
                    <td className="py-1 pr-2">{metric.label}</td>
                    <td className="py-1 text-right font-semibold">{metric.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {report.tables.map((table) => (
            <PrintTable key={table.title} title={table.title} columns={table.columns} rows={table.rows} />
          ))}

          {housekeeping ? (
            <>
              <PrintTable
                title="Produktivitas per Staf Housekeeping"
                columns={["Staf", "Kamar Dibersihkan", "Kamar Diinspeksi", "Porsi Beban Kerja"]}
                rows={[
                  ...housekeeping.staff.map((row) => [
                    row.staffName,
                    formatNumber(row.roomsCleaned),
                    formatNumber(row.roomsInspected),
                    `${row.share.toFixed(1)}%`,
                  ]),
                  [
                    "Total",
                    formatNumber(housekeeping.staff.reduce((acc, row) => acc + row.roomsCleaned, 0)),
                    formatNumber(housekeeping.staff.reduce((acc, row) => acc + row.roomsInspected, 0)),
                    "100%",
                  ],
                ]}
              />
              <PrintTable
                title="Kesiapan Kamar per Lantai"
                columns={["Lantai", "Total Kamar", "Clean", "Dirty", "OOO", "% Siap Jual"]}
                rows={readinessPrintRows(housekeeping.readiness.byFloor)}
              />
              <PrintTable
                title="Kesiapan Kamar per Tipe"
                columns={["Kategori", "Total Kamar", "Clean", "Dirty", "OOO", "% Siap Jual"]}
                rows={readinessPrintRows(housekeeping.readiness.byType)}
              />
              <PrintTable
                title="Kamar Out of Order (OOO)"
                columns={["Kamar", "Tipe", "Status", "Alasan / Catatan", "Frekuensi OOO"]}
                rows={housekeeping.ooo.map((row) => [
                  row.roomNumber,
                  row.roomTypeName,
                  row.active ? "OOO" : "Sudah Kembali Aktif",
                  row.reason,
                  formatNumber(row.frequency),
                ])}
              />
            </>
          ) : null}

          {report.segmentSummary && report.segmentSummary.length > 0 ? (
            <section>
              <h2 className="mb-1 text-sm font-bold uppercase">Ringkasan per Segmen Pasar</h2>
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="border-b border-black text-left">
                    <th className="py-1 pr-1 font-semibold">Segmen</th>
                    <th className="py-1 pr-1 text-right font-semibold">Reservasi</th>
                    <th className="py-1 pr-1 text-right font-semibold">Room nights</th>
                    <th className="py-1 pr-1 text-right font-semibold">Revenue (Nett)</th>
                    <th className="py-1 text-right font-semibold">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {report.segmentSummary.map((row) => (
                    <tr key={row.segment} className="border-b border-black/10">
                      <td className="py-0.5 pr-1">{row.label}</td>
                      <td className="py-0.5 pr-1 text-right">{formatNumber(row.reservations)}</td>
                      <td className="py-0.5 pr-1 text-right">{formatNumber(row.roomNights)}</td>
                      <td className="py-0.5 pr-1 text-right">{formatIDR(row.revenue)}</td>
                      <td className="py-0.5 text-right">{row.share.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SegmentSummaryCard({ rows }: { rows: SegmentSummaryRow[] }) {
  const maxShare = Math.max(...rows.map((row) => row.share), 1);
  const totals = rows.reduce(
    (acc, row) => ({
      reservations: acc.reservations + row.reservations,
      roomNights: acc.roomNights + row.roomNights,
      revenue: acc.revenue + row.revenue,
    }),
    { reservations: 0, roomNights: 0, revenue: 0 },
  );

  return (
    <section className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-container px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Tags className="h-4 w-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h3 className="text-headline-sm text-on-surface">Ringkasan per Segmen Pasar</h3>
            <p className="text-body-sm text-on-surface-variant">
              {rows.length} segmen • {formatNumber(totals.reservations)} reservasi
            </p>
          </div>
        </div>
        <span className="rounded-full bg-tertiary-fixed px-2 py-0.5 text-label-sm text-on-tertiary-fixed">
          {formatIDR(totals.revenue)} Nett
        </span>
      </header>
      <div className="no-scrollbar overflow-x-auto">
        <table className="min-w-full text-left text-body-sm">
          <thead>
            <tr className="bg-surface-container-low text-label-sm uppercase tracking-wide text-on-surface-variant">
              <th className="whitespace-nowrap px-3 py-2 font-bold">Segmen</th>
              <th className="whitespace-nowrap px-3 py-2 text-right font-bold">Reservasi</th>
              <th className="whitespace-nowrap px-3 py-2 text-right font-bold">Room nights</th>
              <th className="whitespace-nowrap px-3 py-2 text-right font-bold">Revenue (Nett)</th>
              <th className="whitespace-nowrap px-3 py-2 font-bold">Share</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-container">
            {rows.map((row) => (
              <tr key={row.segment}>
                <td className="whitespace-nowrap px-3 py-2 font-semibold text-on-surface">{row.label}</td>
                <td className="tnum whitespace-nowrap px-3 py-2 text-right text-on-surface-variant">
                  {formatNumber(row.reservations)}
                </td>
                <td className="tnum whitespace-nowrap px-3 py-2 text-right text-on-surface-variant">
                  {formatNumber(row.roomNights)}
                </td>
                <td className="tnum whitespace-nowrap px-3 py-2 text-right text-on-surface">
                  {formatIDR(row.revenue)}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-16 overflow-hidden rounded-full bg-surface-container-high">
                      <div
                        className="h-full rounded-full bg-primary-container"
                        style={{ width: `${Math.max(4, (row.share / maxShare) * 100)}%` }}
                      />
                    </div>
                    <span className="tnum text-label-sm text-on-surface-variant">{row.share.toFixed(1)}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-surface-container-low text-label-sm font-bold text-on-surface">
              <td className="px-3 py-2">Total</td>
              <td className="tnum px-3 py-2 text-right">{formatNumber(totals.reservations)}</td>
              <td className="tnum px-3 py-2 text-right">{formatNumber(totals.roomNights)}</td>
              <td className="tnum px-3 py-2 text-right">{formatIDR(totals.revenue)}</td>
              <td className="px-3 py-2">100%</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function BreakdownCard({ table, label }: { table: ReportTable; label: string }) {
  const items = table.rows.map((row) => ({
    name: String(row[0]),
    meta: row
      .slice(1, Math.max(1, row.length - 1))
      .map((cell) => String(cell))
      .join(" • "),
    value: String(row[row.length - 1]),
    raw: Math.abs(toNumber(row[row.length - 1])),
  }));
  const total = items.reduce((acc, item) => acc + item.raw, 0);
  const shares = items.map((item) => (total > 0 ? (item.raw / total) * 100 : 0));

  return (
    <section className="flex flex-col gap-space-sm rounded-xl bg-surface-container-lowest p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-headline-sm text-on-surface">{label}</h3>
          <p className="text-body-sm text-on-surface-variant">{items.length} baris pada rentang ini</p>
        </div>
      </div>

      <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-surface-container-high">
        {shares.map((share, index) => (
          <div
            key={`${table.title}-${index}`}
            className={`${BAR_COLORS[index % BAR_COLORS.length]} ${
              index === 0 ? "rounded-l-full" : index === shares.length - 1 ? "rounded-r-full" : ""
            }`}
            style={{ width: `${Math.max(share, 3)}%` }}
            title={`${items[index].name}: ${share.toFixed(1)}%`}
          />
        ))}
      </div>

      <div className="flex flex-col gap-2">
        {items.map((item, index) => (
          <div
            key={`${item.name}-${index}`}
            className="flex items-center justify-between gap-2 rounded-lg bg-surface-container-low/60 p-2.5"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className={`h-3 w-3 flex-shrink-0 rounded-sm ${BAR_COLORS[index % BAR_COLORS.length]}`} />
              <div className="min-w-0">
                <p className="truncate text-label-md text-on-surface">{item.name}</p>
                <p className="truncate text-body-sm text-on-surface-variant">
                  {shares[index].toFixed(1)}%{item.meta ? ` • ${item.meta}` : ""}
                </p>
              </div>
            </div>
            <div className="flex min-w-0 flex-col items-end pl-2">
              <span className="truncate text-label-md text-on-surface">{item.value}</span>
              <span className="text-label-sm text-outline">Kontribusi</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function TableCard({ table }: { table: ReportTable }) {
  return (
    <section className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-sm">
      <header className="flex items-center justify-between border-b border-surface-container px-3.5 py-2.5">
        <h3 className="text-label-md uppercase tracking-wide text-on-surface-variant">{table.title}</h3>
        <span className="text-label-sm text-outline">{table.rows.length} baris</span>
      </header>
      <div className="no-scrollbar overflow-x-auto">
        <table className="min-w-full text-left text-body-sm">
          <thead>
            <tr className="bg-surface-container-low text-label-sm uppercase tracking-wide text-on-surface-variant">
              {table.columns.map((column) => (
                <th key={column} className="whitespace-nowrap px-3 py-2 font-bold">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-container">
            {table.rows.map((row, index) => (
              <tr key={index} className="align-top">
                {row.map((value, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={`whitespace-nowrap px-3 py-2 ${
                      cellIndex === 0 ? "font-semibold text-on-surface" : "text-on-surface-variant"
                    }`}
                  >
                    {value}
                  </td>
                ))}
              </tr>
            ))}
            {table.rows.length === 0 ? (
              <tr>
                <td colSpan={table.columns.length} className="px-3 py-6 text-center text-on-surface-variant">
                  Tidak ada data untuk rentang ini.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function readinessTotals(rows: HousekeepingSummary["readiness"]["byFloor"]) {
  const totals = rows.reduce(
    (acc, row) => ({
      total: acc.total + row.total,
      clean: acc.clean + row.clean,
      dirty: acc.dirty + row.dirty,
      ooo: acc.ooo + row.ooo,
    }),
    { total: 0, clean: 0, dirty: 0, ooo: 0 },
  );
  const sellable = totals.total - totals.ooo;
  return { ...totals, readyPct: sellable > 0 ? Math.round((totals.clean / sellable) * 1000) / 10 : 0 };
}

function readinessPrintRows(rows: HousekeepingSummary["readiness"]["byFloor"]): (string | number)[][] {
  const totals = readinessTotals(rows);
  return [
    ...rows.map((row) => [row.label, row.total, row.clean, row.dirty, row.ooo, `${row.readyPct.toFixed(1)}%`]),
    ["Total", totals.total, totals.clean, totals.dirty, totals.ooo, `${totals.readyPct.toFixed(1)}%`],
  ];
}

const readyTone = (pct: number) =>
  pct >= 80 ? "bg-secondary" : pct >= 50 ? "bg-primary-container" : "bg-error";

function Bar({ value, tone }: { value: number; tone: string }) {
  return (
    <div className="h-2 w-16 overflow-hidden rounded-full bg-surface-container-high">
      <div
        className={`h-full rounded-full ${tone}`}
        style={{ width: `${value > 0 ? Math.max(4, Math.min(100, value)) : 0}%` }}
      />
    </div>
  );
}

function StaffProductivityCard({ rows }: { rows: HousekeepingSummary["staff"] }) {
  const total = rows.reduce((acc, row) => acc + row.roomsCleaned, 0);
  const inspected = rows.reduce((acc, row) => acc + row.roomsInspected, 0);

  return (
    <section className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-container px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Users className="h-4 w-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h3 className="text-headline-sm text-on-surface">Produktivitas per Staf Housekeeping</h3>
            <p className="text-body-sm text-on-surface-variant">
              {rows.length} staf • {formatNumber(total)} kamar selesai dibersihkan
            </p>
          </div>
        </div>
      </header>
      {rows.length === 0 ? (
        <p className="px-3.5 py-6 text-center text-body-sm text-on-surface-variant">
          Tidak ada aktivitas housekeeping pada periode ini.
        </p>
      ) : (
        <>
          <div className="no-scrollbar overflow-x-auto">
            <table className="min-w-full text-left text-body-sm">
              <thead>
                <tr className="bg-surface-container-low text-label-sm uppercase tracking-wide text-on-surface-variant">
                  <th className="whitespace-nowrap px-3 py-2 font-bold">Staf</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right font-bold">Kamar Dibersihkan</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right font-bold">Kamar Diinspeksi</th>
                  <th className="whitespace-nowrap px-3 py-2 font-bold">Porsi Beban Kerja</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container">
                {rows.map((row) => (
                  <tr key={row.staffId ?? row.staffName}>
                    <td className="whitespace-nowrap px-3 py-2 font-semibold text-on-surface">{row.staffName}</td>
                    <td className="tnum whitespace-nowrap px-3 py-2 text-right text-on-surface">
                      {formatNumber(row.roomsCleaned)}
                    </td>
                    <td className="tnum whitespace-nowrap px-3 py-2 text-right text-on-surface-variant">
                      {formatNumber(row.roomsInspected)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <Bar value={row.share} tone="bg-primary-container" />
                        <span className="tnum text-label-sm text-on-surface-variant">{row.share.toFixed(1)}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-surface-container-low text-label-sm font-bold text-on-surface">
                  <td className="px-3 py-2">Total</td>
                  <td className="tnum px-3 py-2 text-right">{formatNumber(total)}</td>
                  <td className="tnum px-3 py-2 text-right">{formatNumber(inspected)}</td>
                  <td className="px-3 py-2">100%</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="px-space-xs px-3.5 py-2 text-label-sm text-outline">
            Inspeksi kamar belum dicatat sebagai aksi terpisah pada tabel housekeeping_logs, sehingga
            kolom Kamar Diinspeksi tampil 0.
          </p>
        </>
      )}
    </section>
  );
}

function RoomReadinessCard({
  readiness,
  mode,
  onModeChange,
}: {
  readiness: HousekeepingSummary["readiness"];
  mode: "floor" | "type";
  onModeChange: (mode: "floor" | "type") => void;
}) {
  const rows = mode === "floor" ? readiness.byFloor : readiness.byType;
  const totals = readinessTotals(rows);

  return (
    <section className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-container px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Hotel className="h-4 w-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h3 className="text-headline-sm text-on-surface">Kesiapan Kamar per {mode === "floor" ? "Lantai" : "Tipe"}</h3>
            <p className="text-body-sm text-on-surface-variant">
              {formatNumber(totals.clean)} dari {formatNumber(totals.total - totals.ooo)} kamar siap jual
            </p>
          </div>
        </div>
        <div className="flex flex-shrink-0 items-center gap-0.5 rounded-full bg-surface-container-low p-0.5">
          {(
            [
              { key: "floor", label: "Per Lantai" },
              { key: "type", label: "Per Tipe" },
            ] as const
          ).map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => onModeChange(option.key)}
              aria-pressed={mode === option.key}
              className={`rounded-full px-2.5 py-1 text-label-sm transition ${
                mode === option.key
                  ? "bg-primary-container text-on-primary shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </header>
      <div className="no-scrollbar overflow-x-auto">
        <table className="min-w-full text-left text-body-sm">
          <thead>
            <tr className="bg-surface-container-low text-label-sm uppercase tracking-wide text-on-surface-variant">
              <th className="whitespace-nowrap px-3 py-2 font-bold">{mode === "floor" ? "Lantai" : "Kategori"}</th>
              <th className="whitespace-nowrap px-3 py-2 text-right font-bold">Total Kamar</th>
              <th className="whitespace-nowrap px-3 py-2 text-right font-bold">Clean</th>
              <th className="whitespace-nowrap px-3 py-2 text-right font-bold">Dirty</th>
              <th className="whitespace-nowrap px-3 py-2 text-right font-bold">OOO</th>
              <th className="whitespace-nowrap px-3 py-2 font-bold">% Siap Jual</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-container">
            {rows.map((row) => (
              <tr key={row.key}>
                <td className="whitespace-nowrap px-3 py-2 font-semibold text-on-surface">{row.label}</td>
                <td className="tnum whitespace-nowrap px-3 py-2 text-right text-on-surface">
                  {formatNumber(row.total)}
                </td>
                <td className="tnum whitespace-nowrap px-3 py-2 text-right text-tertiary">{formatNumber(row.clean)}</td>
                <td className="tnum whitespace-nowrap px-3 py-2 text-right text-on-surface-variant">
                  {formatNumber(row.dirty)}
                </td>
                <td className="tnum whitespace-nowrap px-3 py-2 text-right text-error">{formatNumber(row.ooo)}</td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <Bar value={row.readyPct} tone={readyTone(row.readyPct)} />
                    <span className="tnum text-label-sm text-on-surface-variant">{row.readyPct.toFixed(1)}%</span>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-on-surface-variant">
                  Belum ada kamar terdaftar.
                </td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr className="bg-surface-container-low text-label-sm font-bold text-on-surface">
              <td className="px-3 py-2">Total</td>
              <td className="tnum px-3 py-2 text-right">{formatNumber(totals.total)}</td>
              <td className="tnum px-3 py-2 text-right">{formatNumber(totals.clean)}</td>
              <td className="tnum px-3 py-2 text-right">{formatNumber(totals.dirty)}</td>
              <td className="tnum px-3 py-2 text-right">{formatNumber(totals.ooo)}</td>
              <td className="px-3 py-2">{totals.readyPct.toFixed(1)}%</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function OutOfOrderCard({ rows }: { rows: HousekeepingOooRow[] }) {
  if (rows.length === 0) {
    return (
      <section className="flex items-center gap-2 rounded-xl bg-tertiary-fixed px-3.5 py-2.5 text-body-sm font-semibold text-on-tertiary-fixed shadow-sm">
        <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-tertiary text-[11px] font-bold text-on-tertiary">
          ✓
        </span>
        Tidak ada kamar Out of Order pada periode ini
      </section>
    );
  }

  const active = rows.filter((row) => row.active).length;

  return (
    <section className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-container px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Wrench className="h-4 w-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h3 className="text-headline-sm text-on-surface">Ringkasan Kamar Out of Order (OOO)</h3>
            <p className="text-body-sm text-on-surface-variant">
              {formatNumber(rows.length)} kamar • {formatNumber(active)} masih OOO
            </p>
          </div>
        </div>
      </header>
      <div className="no-scrollbar overflow-x-auto">
        <table className="min-w-full text-left text-body-sm">
          <thead>
            <tr className="bg-surface-container-low text-label-sm uppercase tracking-wide text-on-surface-variant">
              <th className="whitespace-nowrap px-3 py-2 font-bold">Kamar</th>
              <th className="whitespace-nowrap px-3 py-2 font-bold">Status Saat Ini</th>
              <th className="whitespace-nowrap px-3 py-2 font-bold">Alasan / Catatan Kendala</th>
              <th className="whitespace-nowrap px-3 py-2 text-right font-bold">Frekuensi OOO</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-container">
            {rows.map((row) => (
              <tr key={row.roomId} className="align-top">
                <td className="whitespace-nowrap px-3 py-2">
                  <p className="font-semibold text-on-surface">{row.roomNumber}</p>
                  <p className="text-label-sm text-on-surface-variant">{row.roomTypeName}</p>
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-label-sm ${
                      row.active
                        ? "bg-error-container text-on-error-container"
                        : "bg-tertiary-fixed text-on-tertiary-fixed"
                    }`}
                  >
                    {row.active ? "OOO" : "Sudah Kembali Aktif"}
                  </span>
                </td>
                <td className="min-w-[180px] px-3 py-2 text-on-surface-variant">{row.reason}</td>
                <td className="tnum whitespace-nowrap px-3 py-2 text-right text-on-surface">
                  {formatNumber(row.frequency)}x
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PrintTable({
  title,
  columns,
  rows,
}: {
  title: string;
  columns: string[];
  rows: (string | number)[][];
}) {
  return (
    <section>
      <h2 className="mb-1 text-sm font-bold uppercase">{title}</h2>
      <table className="w-full border-collapse text-[10px]">
        <thead>
          <tr className="border-b border-black text-left">
            {columns.map((column) => (
              <th key={column} className="py-1 pr-1 font-semibold">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-b border-black/10">
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="py-0.5 pr-1">
                  {String(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function buildInsight(report: ReportData, breakdown?: ReportTable): string {
  const metrics = report.metrics;
  if (report.module === "occupancy" && breakdown && breakdown.rows.length > 0) {
    const ranked = [...breakdown.rows]
      .map((row) => ({ name: String(row[0]), value: Math.abs(toNumber(row[row.length - 1])) }))
      .sort((a, b) => b.value - a.value);
    const total = ranked.reduce((acc, item) => acc + item.value, 0);
    const top = ranked[0];
    const share = total > 0 ? Math.round((top.value / total) * 100) : 0;
    return `${top.name} menyumbang ${share}% pendapatan kamar pada rentang ini. Okupansi ${metrics[0]?.value ?? ""} — pertimbangkan penyesuaian tarif akhir pekan untuk memaksimalkan RevPAR.`;
  }
  if (report.module === "revenue") {
    return `Paket kamar ${metrics[0]?.value ?? "—"} terbagi menjadi pendapatan kamar ${metrics[1]?.value ?? "—"} dan alokasi sarapan ${metrics[2]?.value ?? "—"}. Pastikan setiap metode pembayaran direkonsiliasi saat serah terima shift.`;
  }
  if (report.module === "receivables") {
    return `Piutang OTA belum cair ${metrics[0]?.value ?? "—"} dari ${metrics[2]?.value ?? "0"} invoice. Settle invoice sebelum periode tutup buku agar kas sesuai.`;
  }
  if (report.module === "tax") {
    return `Total pajak ${metrics[2]?.value ?? "—"} dari basis ${metrics[3]?.value ?? "—"}. Setorkan PB1 sesuai jadwal daerah dan simpan bukti setor.`;
  }
  return `Rata-rata waktu bersih ${metrics[1]?.value ?? "—"} dengan ${metrics[2]?.value ?? "0"} tugas terbuka. Prioritaskan kamar dengan tamu tiba lebih awal.`;
}
