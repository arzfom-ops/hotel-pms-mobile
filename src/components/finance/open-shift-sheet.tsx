"use client";

import { useEffect, useState } from "react";
import { LockKeyhole, Wallet } from "lucide-react";
import { openShift } from "@/app/actions/finance";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Field } from "@/components/ui/primitives";
import { inputClass } from "@/components/styles";
import { detectShiftType, formatDate } from "@/lib/format";
import { shortShiftLabel } from "@/lib/shift";
import type { ShiftType } from "@/lib/types";

const SHIFT_TYPE_OPTIONS: { value: ShiftType; label: string; hint: string }[] = [
  { value: "MORNING", label: "Shift Pagi", hint: "06:00–14:59" },
  { value: "AFTERNOON", label: "Shift Siang/Sore", hint: "15:00–22:59" },
  { value: "NIGHT", label: "Shift Malam", hint: "23:00–05:59" },
  { value: "LONG_SHIFT", label: "Long Shift", hint: "Manual" },
];

function formatThousands(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits ? Number(digits).toLocaleString("id-ID") : "";
}

export function OpenShiftSheet({
  open,
  onClose,
  onSuccess,
  staffName,
  businessDate,
  timezone,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  staffName: string;
  businessDate: string;
  timezone: string;
}) {
  const [shiftType, setShiftType] = useState<ShiftType>(() => detectShiftType(timezone));
  const [cashFloat, setCashFloat] = useState("");

  useEffect(() => {
    if (!open) return;
    setShiftType(detectShiftType(timezone));
    // Petty cash is always counted by hand: never pre-filled from yesterday's shift.
    setCashFloat("");
  }, [open, timezone]);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Buka Shift Kasir"
      subtitle={`${shortShiftLabel(shiftType)} terdeteksi otomatis • ${formatDate(businessDate)}`}
    >
      <ActionForm
        action={openShift}
        submitLabel="Mulai Shift"
        submitIcon={<LockKeyhole className="h-5 w-5" />}
        pendingLabel="Memulai…"
        resetOnSuccess
        onSuccess={onSuccess ?? onClose}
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
          <span className="mb-1.5 block text-label-md text-on-surface-variant">
            Shift Terdeteksi Otomatis
          </span>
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
            Dipilih dari jam properti. Ubah hanya bila kasir menutup lebih dari satu periode.
          </p>
        </div>

        <Field
          label="Modal Kasir / Petty Cash Float (Rp)"
          hint="Hitung manual uang kembalian di laci. Tidak disetorkan ke Finance."
        >
          <input
            className={`${inputClass} tnum text-headline-sm font-bold`}
            name="cashFloat"
            inputMode="numeric"
            autoFocus
            required
            placeholder="0"
            aria-label="Modal kasir petty cash float"
            value={cashFloat}
            onChange={(event) => setCashFloat(formatThousands(event.target.value))}
          />
        </Field>

        <p className="flex items-start gap-1.5 rounded-lg bg-surface-container-low p-2.5 text-label-sm text-on-surface-variant">
          <Wallet className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-primary" strokeWidth={1.9} />
          <span>
            Isi modal kasir sesuai fisik di laci, lalu tap{" "}
            <strong className="text-on-surface">Mulai Shift</strong> untuk mulai mencatat pembayaran
            tunai.
          </span>
        </p>
      </ActionForm>
    </BottomSheet>
  );
}
