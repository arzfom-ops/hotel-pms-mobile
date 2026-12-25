"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Calculator, ChevronDown, LockKeyhole, Wallet } from "lucide-react";
import { closeShift } from "@/app/actions/finance";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Field } from "@/components/ui/primitives";
import { inputClass, smallButton } from "@/components/styles";
import { formatIDR, shiftTypeLabel } from "@/lib/format";
import { shiftCashFloat } from "@/lib/shift";
import type { Shift } from "@/lib/types";

const DENOMINATIONS = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500];

function digitsOf(value: string) {
  return Number(value.replace(/\D/g, "")) || 0;
}

function formatThousands(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits ? Number(digits).toLocaleString("id-ID") : "";
}

export function CloseShiftSheet({
  open,
  onClose,
  onSuccess,
  shift,
  staffName,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  shift: Shift;
  staffName: string;
}) {
  const [totalInput, setTotalInput] = useState("");
  const [showCalculator, setShowCalculator] = useState(false);
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [coins, setCoins] = useState("");

  useEffect(() => {
    if (!open) return;
    setTotalInput("");
    setShowCalculator(false);
    setCounts({});
    setCoins("");
  }, [open, shift.id]);

  const cashFloat = shiftCashFloat(shift);
  const notesTotal = DENOMINATIONS.reduce(
    (total, value) => total + value * (Number(counts[value]) || 0),
    0,
  );
  const calculatorTotal = notesTotal + digitsOf(coins);
  const calculatorActive = showCalculator && calculatorTotal > 0;
  const actualCash = calculatorActive ? calculatorTotal : digitsOf(totalInput);
  const cashDrop = Math.max(0, actualCash - cashFloat);
  const hasCount = calculatorActive || totalInput.trim() !== "";
  const belowFloat = hasCount && actualCash < cashFloat;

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
        onSuccess={onSuccess ?? onClose}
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

        <label className="block rounded-xl bg-surface-container-low px-3.5 py-3 transition focus-within:ring-2 focus-within:ring-primary">
          <span className="block text-label-md text-on-surface-variant">Total Uang Fisik di Laci</span>
          <span className="mt-1 flex items-baseline gap-1.5">
            <span className="text-label-lg text-outline">Rp</span>
            <input
              inputMode="numeric"
              autoFocus
              required
              readOnly={calculatorActive}
              aria-label="Total uang fisik di laci"
              placeholder="0"
              value={calculatorActive ? formatThousands(String(calculatorTotal)) : totalInput}
              onChange={(event) => setTotalInput(formatThousands(event.target.value))}
              className="tnum w-full bg-transparent text-headline-md font-bold text-on-surface outline-none placeholder:text-outline-variant read-only:text-on-surface-variant"
            />
          </span>
          <span className="mt-1 block text-label-sm text-outline">
            {calculatorActive
              ? "Otomatis dari kalkulator pecahan di bawah."
              : "Ketik total hasil hitung laci, atau pakai kalkulator pecahan."}
          </span>
        </label>

        <button
          type="button"
          onClick={() => setShowCalculator((value) => !value)}
          aria-expanded={showCalculator}
          className={`${smallButton} w-full justify-between`}
        >
          <span className="flex items-center gap-1.5">
            <Calculator className="h-4 w-4 text-secondary" strokeWidth={1.9} />
            {showCalculator ? "Sembunyikan Kalkulator Pecahan" : "Hitung per Pecahan"}
          </span>
          <ChevronDown
            className={`h-4 w-4 text-outline transition-transform ${showCalculator ? "rotate-180" : ""}`}
            strokeWidth={1.9}
          />
        </button>

        {showCalculator ? (
          <div className="rounded-xl bg-surface-container-low p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-label-md text-on-surface">Pecahan Uang di Laci</span>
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
                      ={" "}
                      <span className="tnum font-semibold text-on-surface">
                        {formatIDR(value * quantity)}
                      </span>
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
        <div className="space-y-1.5 rounded-xl bg-primary p-3 text-on-primary shadow-md">
          <div className="flex items-center justify-between gap-2">
            <span className="text-label-sm text-primary-fixed">Uang Fisik di Laci</span>
            <span className="tnum text-label-lg font-bold">{formatIDR(actualCash)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-on-primary/20 pt-1.5 text-label-sm text-primary-fixed">
            <span>Tinggal di Laci (Modal)</span>
            <span className="tnum">- {formatIDR(cashFloat)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-on-primary/20 pt-1.5">
            <span className="text-label-sm font-semibold uppercase tracking-wide">
              Masuk Amplop Setoran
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

      </ActionForm>
    </BottomSheet>
  );
}
