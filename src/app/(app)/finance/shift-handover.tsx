"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Calculator, Check, Copy, LockKeyhole, Wallet } from "lucide-react";
import { closeShift, openShift } from "@/app/actions/finance";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Field } from "@/components/ui/primitives";
import { inputClass, smallButton } from "@/components/styles";
import { detectShiftType, formatDate, formatIDR, shiftTypeLabel } from "@/lib/format";
import type { Shift, ShiftType } from "@/lib/types";

const DENOMINATIONS = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500];

const SHIFT_TYPE_OPTIONS: { value: ShiftType; label: string; hint: string }[] = [
  { value: "MORNING", label: "Shift Pagi", hint: "06:00–14:59" },
  { value: "AFTERNOON", label: "Shift Siang/Sore", hint: "15:00–22:59" },
  { value: "NIGHT", label: "Shift Malam", hint: "23:00–05:59" },
  { value: "LONG_SHIFT", label: "Long Shift", hint: "Manual" },
];

function digitsOf(value: string) {
  return Number(value.replace(/\D/g, "")) || 0;
}

function formatThousands(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits ? Number(digits).toLocaleString("id-ID") : "";
}

function cashFloatOf(shift: Shift) {
  return Number(shift.cash_float) || Number(shift.opening_cash) || 0;
}

function cashSalesOf(shift: Shift) {
  return Math.max(0, Number(shift.expected_cash ?? 0) - cashFloatOf(shift));
}

export function OpenShiftSheet({
  open,
  onClose,
  staffName,
  businessDate,
  timezone,
  autoShiftType,
}: {
  open: boolean;
  onClose: () => void;
  staffName: string;
  businessDate: string;
  timezone: string;
  autoShiftType: ShiftType;
}) {
  const [shiftType, setShiftType] = useState<ShiftType>(autoShiftType);
  const [cashFloat, setCashFloat] = useState("");

  useEffect(() => {
    if (!open) return;
    setShiftType(detectShiftType(timezone));
    setCashFloat("");
  }, [open, timezone]);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Buka Shift Kasir"
      subtitle="Auto-detect shift type & petty cash float"
    >
      <ActionForm
        action={openShift}
        submitLabel="Buka Shift Kasir"
        submitIcon={<LockKeyhole className="h-5 w-5" />}
        pendingLabel="Membuka…"
        resetOnSuccess
        onSuccess={onClose}
      >
        <input type="hidden" name="shiftType" value={shiftType} />

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-surface-container-low p-3">
            <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
              Kasir Aktif
            </span>
            <span className="mt-0.5 block truncate text-label-lg text-on-surface">{staffName}</span>
          </div>
          <div className="rounded-xl bg-surface-container-low p-3">
            <span className="block text-label-sm uppercase tracking-wide text-on-surface-variant">
              Tanggal Buku
            </span>
            <span className="mt-0.5 block text-label-lg text-on-surface">{formatDate(businessDate)}</span>
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-label-md text-on-surface-variant">Shift Type</span>
          <div className="grid grid-cols-2 gap-1.5">
            {SHIFT_TYPE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setShiftType(option.value)}
                aria-pressed={shiftType === option.value}
                className={`rounded-xl px-3 py-2 text-left transition ${
                  shiftType === option.value
                    ? "bg-primary-container text-on-primary shadow-sm"
                    : "bg-surface-container-low text-on-surface-variant"
                }`}
              >
                <span className="block text-label-md">{option.label}</span>
                <span
                  className={`block text-label-sm ${
                    shiftType === option.value ? "text-primary-fixed" : "text-outline"
                  }`}
                >
                  {option.hint}
                </span>
              </button>
            ))}
          </div>
          <p className="mt-1 text-label-sm text-outline">
            Terdeteksi otomatis dari jam properti. Pilih Long Shift bila kasir menutup lebih dari satu
            periode.
          </p>
        </div>

        <Field
          label="Modal Kasir / Petty Cash Float (Rp)"
          hint="Uang fisik kembalian di laci (TIDAK disetorkan ke Finance)."
        >
          <input
            className={inputClass}
            name="cashFloat"
            inputMode="numeric"
            placeholder="0"
            value={cashFloat}
            onChange={(event) => setCashFloat(formatThousands(event.target.value))}
          />
        </Field>
      </ActionForm>
    </BottomSheet>
  );
}

export function CloseShiftSheet({
  open,
  onClose,
  shift,
  staffName,
}: {
  open: boolean;
  onClose: () => void;
  shift: Shift;
  staffName: string;
}) {
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [coins, setCoins] = useState("");

  useEffect(() => {
    if (!open) return;
    setCounts({});
    setCoins("");
  }, [open, shift.id]);

  const cashFloat = cashFloatOf(shift);
  const notesTotal = DENOMINATIONS.reduce(
    (total, value) => total + value * (Number(counts[value]) || 0),
    0,
  );
  const coinsValue = digitsOf(coins);
  const actualCash = notesTotal + coinsValue;
  const cashDrop = Math.max(0, actualCash - cashFloat);
  const belowFloat = actualCash < cashFloat;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Tutup Shift & Serah Terima Kas"
      subtitle="Blind count — hitung fisik laci sebelum submit"
    >
      <ActionForm
        action={closeShift}
        submitLabel="Tutup Shift & Setor ke Finance"
        submitIcon={<LockKeyhole className="h-5 w-5" />}
        pendingLabel="Mengirim…"
        onSuccess={onClose}
      >
        <input type="hidden" name="shiftId" value={shift.id} />
        <input type="hidden" name="actualCash" value={actualCash} />

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-surface-container-low p-2.5">
            <span className="block text-label-sm text-on-surface-variant">Kasir</span>
            <span className="block truncate text-label-md font-semibold text-on-surface">{staffName}</span>
          </div>
          <div className="rounded-xl bg-surface-container-low p-2.5">
            <span className="block text-label-sm text-on-surface-variant">Shift</span>
            <span className="block truncate text-label-md font-semibold text-on-surface">
              {shiftTypeLabel(shift.shift_type)}
            </span>
          </div>
          <div className="rounded-xl bg-surface-container-low p-2.5">
            <span className="block text-label-sm text-on-surface-variant">Modal Kasir</span>
            <span className="tnum block truncate text-label-md font-semibold text-on-surface">
              {formatIDR(cashFloat)}
            </span>
          </div>
        </div>

        <div className="rounded-xl bg-surface-container-low p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-label-md text-on-surface">
              <Calculator className="h-4 w-4 text-secondary" strokeWidth={1.9} />
              Kalkulator Pecahan Uang di Laci
            </span>
            <span className="text-label-sm text-on-surface-variant">IDR</span>
          </div>
          <div className="space-y-1.5">
            {DENOMINATIONS.map((value) => {
              const quantity = Number(counts[value]) || 0;
              return (
                <div
                  key={value}
                  className="flex items-center gap-2 rounded-lg bg-surface-container-lowest px-2.5 py-2 shadow-sm"
                >
                  <span className="w-[74px] flex-shrink-0 rounded bg-surface-container px-1.5 py-0.5 font-mono text-label-sm font-bold text-on-surface">
                    {formatIDR(value)}
                  </span>
                  <span className="text-label-sm text-outline">×</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    name={`denom_${value}`}
                    aria-label={`Jumlah lembar ${value}`}
                    value={counts[value] ?? ""}
                    onChange={(event) =>
                      setCounts((prev) => ({ ...prev, [value]: event.target.value }))
                    }
                    placeholder="0"
                    className="tnum h-8 w-16 flex-shrink-0 rounded-lg bg-surface-container px-2 text-center text-label-md text-on-surface shadow-sm outline-none focus:bg-surface-container-lowest"
                  />
                  <span className="min-w-0 flex-1 truncate text-right text-label-sm text-on-surface-variant">
                    = <span className="tnum font-semibold text-on-surface">{formatIDR(value * quantity)}</span>
                  </span>
                </div>
              );
            })}
            <div className="flex items-center gap-2 rounded-lg bg-surface-container-lowest px-2.5 py-2 shadow-sm">
              <span className="min-w-0 flex-1 text-label-sm font-semibold text-on-surface">
                Uang Koin / Receh Lainnya (Rp)
              </span>
              <input
                inputMode="numeric"
                name="coins"
                aria-label="Uang koin atau receh lainnya"
                value={coins}
                onChange={(event) => setCoins(formatThousands(event.target.value))}
                placeholder="0"
                className="tnum h-8 w-24 flex-shrink-0 rounded-lg bg-surface-container px-2 text-right text-label-md text-on-surface shadow-sm outline-none focus:bg-surface-container-lowest"
              />
            </div>
          </div>
        </div>

        <div className="space-y-1.5 rounded-xl bg-primary p-3 text-on-primary shadow-md">
          <div className="flex items-center justify-between gap-2">
            <span className="text-label-sm uppercase tracking-wide text-primary-fixed">
              Total Fisik Uang di Laci
            </span>
            <span className="tnum text-label-lg font-bold">{formatIDR(actualCash)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-label-sm text-primary-fixed">
            <span>(-) Modal Kasir (Petty Cash)</span>
            <span className="tnum">- {formatIDR(cashFloat)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-on-primary/20 pt-1.5">
            <span className="text-label-sm font-semibold uppercase tracking-wide">
              (=) AMPLOP SETORAN KE FINANCE
            </span>
            <span className="tnum text-headline-sm font-bold">{formatIDR(cashDrop)}</span>
          </div>
        </div>

        {belowFloat ? (
          <div className="flex items-start gap-2 rounded-xl bg-error-container p-3 text-on-error-container">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" strokeWidth={1.9} />
            <p className="text-label-sm leading-relaxed">
              Total fisik di laci lebih kecil dari Modal Kasir (Petty Cash). Amplop setoran diset Rp 0
              dan selisih akan tercatat.
            </p>
          </div>
        ) : null}

        <p className="flex items-start gap-1.5 rounded-lg bg-surface-container-low p-2.5 text-label-sm text-on-surface-variant">
          <Wallet className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary" strokeWidth={1.9} />
          Blind count aktif. Penjualan tunai sistem tidak ditampilkan sampai kasir mengirim handover.
        </p>

        <Field label="Catatan serah terima kasir (opsional)">
          <textarea
            className={inputClass}
            name="closingNotes"
            rows={2}
            placeholder="Titipan uang jaminan, nota manual, pesan untuk kasir berikutnya…"
          />
        </Field>
      </ActionForm>
    </BottomSheet>
  );
}

function summaryText(shift: Shift, propertyName: string, staffName: string) {
  const cashFloat = cashFloatOf(shift);
  const actualCash = Number(shift.actual_cash ?? 0);
  const cashSales = cashSalesOf(shift);
  const variance = Number(shift.variance ?? 0);
  const totalRevenue =
    cashSales + Number(shift.expected_qris) + Number(shift.expected_transfer) + Number(shift.expected_edc);
  const businessDate = shift.business_date ?? shift.opened_at.slice(0, 10);
  const varianceLabel =
    variance === 0 ? "Rp 0 (PAS / BALANCED)" : `${variance > 0 ? "+" : "-"} ${formatIDR(Math.abs(variance))}`;
  const statusLabel =
    shift.status === "VERIFIED" ? "VERIFIED (Finance)" : "PENDING VERIFICATION (Finance)";

  return [
    `*SERAH TERIMA SHIFT — ${propertyName}*`,
    `Tanggal Buku: ${formatDate(businessDate)}`,
    `Shift: ${shiftTypeLabel(shift.shift_type)}`,
    `Kasir: ${staffName}`,
    "",
    "*CASH*",
    `Modal Laci (Petty Cash): ${formatIDR(cashFloat)}`,
    `Total Fisik di Laci: ${formatIDR(actualCash)}`,
    `AMPLOP SETORAN FINANCE: ${formatIDR(Number(shift.cash_drop ?? 0))}`,
    `Penjualan Tunai Sistem: ${formatIDR(cashSales)}`,
    `Status Selisih (Variance): ${varianceLabel}`,
    "",
    "*NON-CASH*",
    `QRIS: ${formatIDR(Number(shift.expected_qris))}`,
    `Transfer: ${formatIDR(Number(shift.expected_transfer))}`,
    `EDC: ${formatIDR(Number(shift.expected_edc))}`,
    "",
    `*TOTAL REVENUE SHIFT: ${formatIDR(totalRevenue)}*`,
    `Status: ${statusLabel}`,
  ].join("\n");
}

export function ShiftSummaryButton({
  shift,
  propertyName,
  staffName,
  className = "",
}: {
  shift: Shift;
  propertyName: string;
  staffName: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copySummary() {
    const text = summaryText(shift, propertyName, staffName);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={copySummary}
      className={`${smallButton} flex-shrink-0 whitespace-nowrap ${className}`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-tertiary" strokeWidth={2.2} />
      ) : (
        <Copy className="h-3.5 w-3.5" strokeWidth={1.9} />
      )}
      {copied ? "Tersalin!" : "Salin Ringkasan WA"}
    </button>
  );
}
