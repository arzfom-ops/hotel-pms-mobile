"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  FileText,
  LockKeyhole,
  ReceiptText,
  Wallet,
} from "lucide-react";
import { closeShift, getShiftCashReferenceAction } from "@/app/actions/finance";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Field } from "@/components/ui/primitives";
import { ShiftReportSheet } from "@/components/finance/shift-report-sheet";
import { inputClass, primaryButton, smallButton } from "@/components/styles";
import { formatIDR, shiftTypeLabel } from "@/lib/format";
import { SHIFT_CLOSING_CHECKLIST, shiftCashFloat } from "@/lib/shift";
import type { Shift, ShiftCashReference } from "@/lib/types";

const DENOMINATIONS = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500];

function digitsOf(value: string) {
  return Number(value.replace(/\D/g, "")) || 0;
}

function formatThousands(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits ? Number(digits).toLocaleString("id-ID") : "";
}

function signedIDR(value: number) {
  return `${value < 0 ? "-" : "+"}${formatIDR(Math.abs(value))}`;
}

/** Tutup Shift stays disabled until the drawer count and the 5-point SOP are done. */
function SopSubmitButton({
  enabled,
  label,
  pendingLabel,
}: {
  enabled: boolean;
  label: string;
  pendingLabel: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={!enabled || pending}
      className={`${primaryButton} disabled:cursor-not-allowed disabled:opacity-50`}
    >
      <LockKeyhole className="h-5 w-5" /> {pending ? pendingLabel : label}
    </button>
  );
}

export function CloseShiftSheet({
  open,
  onClose,
  onSuccess,
  shift,
  staffName,
  cashReference = null,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  shift: Shift;
  staffName: string;
  cashReference?: ShiftCashReference | null;
}) {
  const [totalInput, setTotalInput] = useState("");
  const [showCalculator, setShowCalculator] = useState(false);
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [coins, setCoins] = useState("");
  const [floatInput, setFloatInput] = useState("");
  const [varianceNote, setVarianceNote] = useState("");
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [reference, setReference] = useState<ShiftCashReference | null>(cashReference);
  const [referencePending, setReferencePending] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTotalInput("");
    setShowCalculator(false);
    setCounts({});
    setCoins("");
    setVarianceNote("");
    setChecklist({});
    setReportOpen(false);
  }, [open, shift.id]);

  useEffect(() => {
    if (!open) return;
    if (cashReference) {
      setReference(cashReference);
      setReferencePending(false);
      return;
    }
    let cancelled = false;
    setReferencePending(true);
    getShiftCashReferenceAction(shift.id)
      .then((value) => {
        if (!cancelled) setReference(value);
      })
      .catch(() => {
        if (!cancelled) setReference(null);
      })
      .finally(() => {
        if (!cancelled) setReferencePending(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, shift.id, cashReference]);

  const cashFloat = reference?.cashFloat ?? shiftCashFloat(shift);
  const notesTotal = DENOMINATIONS.reduce(
    (total, value) => total + value * (Number(counts[value]) || 0),
    0,
  );
  const calculatorTotal = notesTotal + digitsOf(coins);
  const calculatorActive = showCalculator && calculatorTotal > 0;
  const actualCash = calculatorActive ? calculatorTotal : digitsOf(totalInput);
  const hasCount = calculatorActive || totalInput.trim() !== "";

  const cashIn = reference?.systemCashSales ?? 0;
  const cashRefunds = reference?.cashRefunds ?? 0;
  const midShiftDrops = reference?.midShiftDrops ?? 0;
  const expectedDrawer = reference?.expectedDrawerTotal ?? cashFloat;
  const expectedRemittance = reference?.targetDeposit ?? 0;

  const cashFloatRetained = floatInput.trim() === "" ? cashFloat : digitsOf(floatInput);
  const remittance = Math.max(0, actualCash - cashFloatRetained);
  const variance = hasCount ? Math.round((actualCash - expectedDrawer) * 100) / 100 : null;
  const hasVariance = variance !== null && Math.abs(variance) > 0.005;
  const belowFloat = hasCount && actualCash < cashFloatRetained;
  const nonCashTotal = reference
    ? reference.nonCash.QRIS +
      reference.nonCash.TRANSFER +
      reference.nonCash.EDC +
      reference.nonCash.CITY_LEDGER
    : 0;

  const checkedCount = SHIFT_CLOSING_CHECKLIST.filter((item) => checklist[item.key]).length;
  const checklistComplete = checkedCount === SHIFT_CLOSING_CHECKLIST.length;
  const canSubmit = hasCount && checklistComplete && (!hasVariance || varianceNote.trim() !== "");

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        title="Tutup Shift & Serah Terima Kas"
        subtitle="Pisahkan Modal Awal yang tinggal di laci dan Uang Setoran ke amplop tersegel."
      >
        <ActionForm
          action={closeShift}
          submitLabel=""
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
              <span className="block text-label-sm text-on-surface-variant">Modal Awal</span>
              <span className="tnum block truncate text-label-md font-semibold text-on-surface">
                {formatIDR(cashFloat)}
              </span>
            </div>
          </div>

          {reference ? (
            <div className="space-y-2 rounded-xl bg-surface-container-low p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
                  <ReceiptText className="h-4 w-4 text-primary" strokeWidth={1.9} />
                  Acuan Sistem Shift Ini
                </span>
                <span className="rounded-full bg-primary-fixed px-2 py-0.5 text-label-sm uppercase tracking-wide text-on-primary-fixed">
                  Live
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-label-sm text-on-surface-variant">Tunai Masuk (Cash In)</span>
                  <span className="tnum text-label-md font-semibold text-on-surface">
                    {formatIDR(cashIn)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-label-sm text-on-surface-variant">Refund Tunai</span>
                  <span className="tnum text-label-md font-semibold text-error">
                    - {formatIDR(cashRefunds)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-label-sm text-on-surface-variant">Mid-Shift Drop</span>
                  <span className="tnum text-label-md font-semibold text-error">
                    - {formatIDR(midShiftDrops)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 rounded-lg bg-surface-container-lowest px-2.5 py-2 shadow-sm">
                  <span className="text-label-md font-semibold text-on-surface">
                    Ekspektasi Tunai di Laci
                  </span>
                  <span className="tnum text-headline-sm font-bold text-primary">
                    {formatIDR(expectedDrawer)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-label-sm text-on-surface-variant">
                    Ekspektasi Uang Setoran
                  </span>
                  <span className="tnum text-label-md font-semibold text-tertiary-container">
                    {formatIDR(expectedRemittance)}
                  </span>
                </div>
              </div>
              {nonCashTotal > 0 ? (
                <p className="border-t border-outline-variant/40 pt-2 text-label-sm text-outline">
                  Non-cash shift ini: QRIS {formatIDR(reference.nonCash.QRIS)} • Transfer{" "}
                  {formatIDR(reference.nonCash.TRANSFER)} • EDC {formatIDR(reference.nonCash.EDC)} • City
                  Ledger {formatIDR(reference.nonCash.CITY_LEDGER)}
                </p>
              ) : null}
            </div>
          ) : referencePending ? (
            <p className="rounded-xl bg-surface-container-low px-3 py-2.5 text-label-sm text-outline">
              Memuat acuan sistem shift ini…
            </p>
          ) : null}

          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className={`${smallButton} w-full justify-between`}
          >
            <span className="flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-secondary" strokeWidth={1.9} />
              Lihat Sales &amp; Cashier Summary Shift
            </span>
            <ArrowRight className="h-4 w-4 text-outline" strokeWidth={1.9} />
          </button>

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
                : "Hitung semua uang fisik di laci (modal + tunai masuk − refund − drop), lalu ketik totalnya."}
            </span>
          </label>

          <label className="block rounded-xl bg-surface-container-low px-3.5 py-3 transition focus-within:ring-2 focus-within:ring-primary">
            <span className="flex items-center gap-1.5 text-label-md text-on-surface-variant">
              <Wallet className="h-3.5 w-3.5" /> Modal Awal yang Ditinggal di Laci
            </span>
            <span className="mt-1 flex items-baseline gap-1.5">
              <span className="text-label-lg text-outline">Rp</span>
              <input
                name="cashFloatRetained"
                inputMode="numeric"
                aria-label="Modal awal yang ditinggal di laci"
                placeholder={String(cashFloat)}
                value={floatInput}
                onChange={(event) => setFloatInput(formatThousands(event.target.value))}
                className="tnum w-full bg-transparent text-headline-sm font-bold text-on-surface outline-none placeholder:text-outline-variant"
              />
            </span>
            <span className="mt-1 block text-label-sm text-outline">
              Petty cash untuk shift berikutnya. Sisanya masuk amplop setoran.
            </span>
          </label>

          {variance !== null && Math.abs(variance) <= 0.005 ? (
            <div className="flex items-center gap-2 rounded-full bg-tertiary-fixed px-3 py-2 text-label-md font-semibold text-on-tertiary-fixed">
              <CheckCircle2 className="h-4 w-4 flex-shrink-0" strokeWidth={2.2} />
              Pas dengan catatan sistem (Selisih Rp 0)
            </div>
          ) : variance !== null ? (
            <div className="space-y-2 rounded-xl bg-error-container p-3 text-on-error-container">
              <p className="flex items-start gap-2 text-label-sm leading-relaxed">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" strokeWidth={1.9} />
                <span>
                  Selisih <span className="tnum font-bold">{signedIDR(variance)}</span> (
                  {variance > 0 ? "Over" : "Short"}). Alasan selisih wajib ditulis sebelum shift dapat
                  ditutup.
                </span>
              </p>
              <textarea
                name="varianceNote"
                rows={2}
                required
                value={varianceNote}
                onChange={(event) => setVarianceNote(event.target.value)}
                placeholder="Alasan Selisih (Over/Short) — mis. kembalian tamu tidak tercatat"
                aria-label="Alasan selisih kas"
                className={`${inputClass} bg-surface-container-lowest text-on-surface`}
              />
            </div>
          ) : null}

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

          <div className="space-y-1.5 rounded-xl bg-primary p-3 text-on-primary shadow-md">
            <div className="flex items-center justify-between gap-2">
              <span className="text-label-sm text-primary-fixed">Uang Fisik di Laci</span>
              <span className="tnum text-label-lg font-bold">{formatIDR(actualCash)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-on-primary/20 pt-1.5 text-label-sm text-primary-fixed">
              <span>Modal Awal Tetap di Laci</span>
              <span className="tnum">- {formatIDR(cashFloatRetained)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-on-primary/20 pt-1.5">
              <span className="text-label-sm font-semibold uppercase tracking-wide">
                Uang Setoran (Amplop)
              </span>
              <span className="tnum text-headline-sm font-bold">{formatIDR(remittance)}</span>
            </div>
          </div>

          {belowFloat ? (
            <div className="flex items-start gap-2 rounded-xl bg-error-container p-3 text-on-error-container">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" strokeWidth={1.9} />
              <p className="text-label-sm leading-relaxed">
                Total fisik di laci lebih kecil dari Modal Awal yang ditinggal. Amplop setoran diset Rp 0
                dan selisih akan tercatat pada variance.
              </p>
            </div>
          ) : null}

          <div className="rounded-xl border border-outline-variant/50 p-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
                <ClipboardCheck className="h-4 w-4 text-primary" strokeWidth={1.9} />
                Checklist SOP Tutup Shift (5 Poin)
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-label-sm font-bold ${
                  checklistComplete
                    ? "bg-tertiary-fixed text-on-tertiary-fixed"
                    : "bg-error-container text-on-error-container"
                }`}
              >
                {checkedCount}/5
              </span>
            </div>
            <ul className="space-y-1.5">
              {SHIFT_CLOSING_CHECKLIST.map((item, index) => {
                const checked = checklist[item.key] === true;
                return (
                  <li key={item.key}>
                    <label
                      className={`flex items-start gap-2 rounded-lg px-2.5 py-2 text-label-sm transition ${
                        checked
                          ? "bg-tertiary-fixed/40 text-on-surface"
                          : "bg-surface-container-low text-on-surface-variant"
                      }`}
                    >
                      <input
                        type="checkbox"
                        name={`checklist_${item.key}`}
                        checked={checked}
                        onChange={(event) =>
                          setChecklist((prev) => ({ ...prev, [item.key]: event.target.checked }))
                        }
                        className="mt-0.5 h-4 w-4 flex-shrink-0 rounded border-outline-variant text-primary"
                      />
                      <span>
                        <span className="font-semibold">{index + 1}. </span>
                        {item.label}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {checklistComplete ? null : (
              <p className="mt-1.5 text-label-sm text-error">
                Semua 5 poin wajib dicentang sebelum tombol Tutup Shift aktif.
              </p>
            )}
          </div>

          <Field label="Catatan serah terima kasir (opsional)">
            <textarea
              className={inputClass}
              name="closingNotes"
              rows={2}
              placeholder="Titipan uang jaminan, nota manual, pesan untuk kasir berikutnya…"
            />
          </Field>

          <SopSubmitButton
            enabled={canSubmit}
            label="Tutup Shift & Setor ke Finance"
            pendingLabel="Mengirim…"
          />
          {variance === null ? (
            <p className="text-center text-label-sm text-outline">
              Isi total uang fisik di laci untuk mengaktifkan tombol Tutup Shift.
            </p>
          ) : null}
        </ActionForm>
      </BottomSheet>

      <ShiftReportSheet
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        shiftId={shift.id}
        subtitle={`${staffName} • ${shiftTypeLabel(shift.shift_type)}`}
      />
    </>
  );
}
