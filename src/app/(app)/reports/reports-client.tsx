"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet } from "lucide-react";
import { PageHeader } from "@/components/ui/primitives";
import { cardClass, inputClass, labelClass, secondaryButton } from "@/components/styles";
import { REPORT_MODULES } from "@/lib/csv";
import { can } from "@/lib/permissions";
import { addDays } from "@/lib/format";
import type { ReportData } from "@/lib/types";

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
  const canExport = can(permissions, "reports.export");

  const exportHref = useMemo(
    () => `/api/reports/export?module=${report.module}&from=${from}&to=${to}`,
    [report.module, from, to],
  );

  const apply = (module: string, nextFrom: string, nextTo: string) => {
    router.push(`/reports?module=${module}&from=${nextFrom}&to=${nextTo}`);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Analytics"
        title="Reports"
        subtitle={`${report.from} → ${report.to}`}
        action={
          canExport ? (
            <a
              href={exportHref}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </a>
          ) : null
        }
      />

      <section className={`${cardClass} space-y-3 p-3.5`}>
        <label className="block">
          <span className={labelClass}>Module</span>
          <select
            className={inputClass}
            value={report.module}
            onChange={(event) => apply(event.target.value, from, to)}
          >
            {REPORT_MODULES.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[11px] text-muted">
            {REPORT_MODULES.find((item) => item.key === report.module)?.hint}
          </span>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className={labelClass}>From</span>
            <input
              className={inputClass}
              type="date"
              value={from}
              max={to}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label className="block">
            <span className={labelClass}>To</span>
            <input
              className={inputClass}
              type="date"
              value={to}
              min={from}
              max={today}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
        </div>

        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
          {[
            { label: "Today", from: today, to: today },
            { label: "7 days", from: addDays(today, -6), to: today },
            { label: "30 days", from: addDays(today, -29), to: today },
            { label: "This month", from: `${today.slice(0, 7)}-01`, to: today },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setFrom(preset.from);
                setTo(preset.to);
                apply(report.module, preset.from, preset.to);
              }}
              className="h-8 flex-shrink-0 rounded-full bg-canvas px-3 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-line"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <button type="button" onClick={() => apply(report.module, from, to)} className={`${secondaryButton} h-10 w-full text-xs`}>
          <FileSpreadsheet className="h-3.5 w-3.5" /> Apply date range
        </button>
      </section>

      <section className={`${cardClass} p-3.5`}>
        <h2 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">Key metrics</h2>
        <div className="grid grid-cols-2 gap-1.5">
          {report.metrics.map((metric) => (
            <div key={metric.label} className="rounded-xl bg-canvas px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">{metric.label}</p>
              <p className="tnum mt-0.5 text-sm font-bold leading-tight text-ink">{metric.value}</p>
              {metric.hint ? <p className="text-[10px] text-muted">{metric.hint}</p> : null}
            </div>
          ))}
        </div>
      </section>

      {report.tables.map((table) => (
        <section key={table.title} className={`${cardClass} overflow-hidden`}>
          <header className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wide text-muted">{table.title}</h2>
            <span className="text-[10px] text-muted">{table.rows.length} rows</span>
          </header>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-[11px]">
              <thead>
                <tr className="bg-canvas text-[10px] uppercase tracking-wide text-muted">
                  {table.columns.map((column) => (
                    <th key={column} className="whitespace-nowrap px-3 py-2 font-semibold">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {table.rows.map((row, index) => (
                  <tr key={index} className="align-top">
                    {row.map((value, cellIndex) => (
                      <td
                        key={cellIndex}
                        className={`whitespace-nowrap px-3 py-2 ${
                          cellIndex === 0 ? "font-semibold text-ink" : "text-muted"
                        }`}
                      >
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
                {table.rows.length === 0 ? (
                  <tr>
                    <td colSpan={table.columns.length} className="px-3 py-6 text-center text-muted">
                      No data for this range.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {!canExport ? (
        <p className="text-[11px] text-muted">Your role can view reports but not export CSV.</p>
      ) : null}
    </div>
  );
}
