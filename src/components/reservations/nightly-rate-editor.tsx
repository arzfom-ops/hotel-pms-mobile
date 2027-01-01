"use client";

import { useState } from "react";
import { ChevronDown, RotateCcw, SlidersHorizontal } from "lucide-react";
import { inputClass } from "@/components/styles";
import { formatDateShort, formatIDR } from "@/lib/format";

/**
 * Collapsible per-night price list for stays of 2+ nights. Each row starts at the
 * computed nightly rate, so staff only touch the nights that differ (weekend,
 * negotiated night, corporate slab) without splitting the reservation.
 */
export function NightlyRateEditor({
  dates,
  values,
  baseRate,
  total,
  varying,
  onChange,
  onReset,
  expanded: expandedProp,
  onExpandedChange,
}: {
  dates: string[];
  /** Explicit per-night input, keyed by ISO date. Missing dates follow `baseRate`. */
  values: Record<string, string>;
  baseRate: number;
  total: number;
  varying: boolean;
  onChange: (date: string, value: string) => void;
  onReset: () => void;
  /** Controlled expansion, so the parent can hide the flat rate field. */
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}) {
  const [internalExpanded, setInternalExpanded] = useState(false);
  const expanded = expandedProp ?? internalExpanded;
  const setExpanded = (next: boolean) => {
    setInternalExpanded(next);
    onExpandedChange?.(next);
  };

  if (dates.length < 2) return null;

  return (
    <div className="lg:col-span-2">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-surface-container bg-surface-container-low px-3 py-2 text-label-md text-on-surface transition hover:bg-surface-container"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <SlidersHorizontal className="h-4 w-4 flex-shrink-0 text-primary" strokeWidth={1.9} />
          <span className="truncate font-semibold">Atur Harga per Malam</span>
          {varying ? (
            <span className="flex-shrink-0 rounded-full bg-primary-fixed px-2 py-0.5 text-label-sm text-on-primary-fixed">
              {dates.length} malam
            </span>
          ) : null}
        </span>
        <ChevronDown
          className={`h-4 w-4 flex-shrink-0 text-on-surface-variant transition ${expanded ? "rotate-180" : ""}`}
        />
      </button>

      {expanded ? (
        <div className="mt-2 rounded-xl border border-surface-container bg-surface-container-lowest p-2.5">
          <p className="text-label-sm text-on-surface-variant">
            Isi harga tiap malam (mis. weekday vs weekend). Total kamar dihitung dari jumlah semua malam.
          </p>
          <ul className="mt-2 space-y-1.5">
            {dates.map((date, index) => (
              <li key={date} className="flex items-center justify-between gap-2">
                <span className="min-w-0 flex-1 truncate text-label-md text-on-surface">
                  Malam {index + 1}{" "}
                  <span className="text-on-surface-variant">• {formatDateShort(date)}</span>
                </span>
                <div className="w-32 flex-shrink-0">
                  <input
                    aria-label={`Harga malam ${index + 1} (${date})`}
                    className={`${inputClass} tnum text-right`}
                    inputMode="numeric"
                    value={values[date] ?? String(baseRate)}
                    onChange={(event) => onChange(date, event.target.value.replace(/[^\d]/g, ""))}
                  />
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-surface-container pt-2">
            <button
              type="button"
              onClick={() => {
                onReset();
                // Collapse back to the single flat rate input.
                setExpanded(false);
              }}
              className="flex items-center gap-1 text-label-sm text-on-surface-variant underline-offset-2 hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Samakan semua malam
            </button>
            <span className="text-label-sm text-on-surface-variant">
              Total Harga Kamar{" "}
              <strong className="tnum text-label-lg text-on-surface">{formatIDR(total)}</strong>
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
