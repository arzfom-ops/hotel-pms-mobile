"use client";

import { useEffect, useState } from "react";
import { Landmark, LockKeyhole, PackageCheck } from "lucide-react";
import { recordCashDrop } from "@/app/actions/finance";
import { ActionForm } from "@/components/ui/action-form";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Field } from "@/components/ui/primitives";
import { inputClass } from "@/components/styles";
import { formatDateTime, formatIDR } from "@/lib/format";
import { shiftCashFloat } from "@/lib/shift";
import type { Shift, ShiftCashDrop, ShiftCashReference } from "@/lib/types";

function formatThousands(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits ? Number(digits).toLocaleString("id-ID") : "";
}

/** Compact drop history + trigger, shared by the desktop and mobile shift panels. */
export function CashDropList({
  drops,
  dropTotal,
  onAdd,
  canDrop = true,
}: {
  drops: ShiftCashDrop[];
  dropTotal: number;
  onAdd: () => void;
  canDrop?: boolean;
}) {
  return (
    <div className="rounded-xl bg-surface-container-low p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
            <Landmark className="h-4 w-4 text-primary" strokeWidth={1.9} /> Mid-Shift Cash Drop
          </p>
          <p className="text-label-sm text-on-surface-variant">
            {drops.length === 0
              ? "Belum ada setoran brankas pada shift ini."
              : `${drops.length} amplop tersegel selama shift ini.`}
          </p>
        </div>
        <div className="flex flex-shrink-0 flex-col items-end gap-1">
          <span className="tnum text-label-lg font-bold text-tertiary">{formatIDR(dropTotal)}</span>
          {canDrop ? (
            <button
              type="button"
              onClick={onAdd}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary-container px-2.5 text-label-sm text-on-primary shadow-sm"
            >
              <PackageCheck className="h-3.5 w-3.5" strokeWidth={2} /> Cash Drop
            </button>
          ) : null}
        </div>
      </div>
      {drops.length > 0 ? (
        <ul className="mt-2 divide-y divide-outline-variant/40">
          {drops.map((drop) => (
            <li key={drop.id} className="flex items-start justify-between gap-2 py-1.5">
              <div className="min-w-0">
                <p className="truncate text-label-sm text-on-surface">
                  {drop.envelope_number ? `Amplop ${drop.envelope_number}` : "Tanpa nomor amplop"}
                </p>
                <p className="truncate text-label-sm text-outline">
                  {formatDateTime(drop.created_at)}
                  {drop.witness_name ? ` • Saksi: ${drop.witness_name}` : ""}
                </p>
              </div>
              <span className="tnum flex-shrink-0 text-label-sm font-semibold text-on-surface">
                {formatIDR(drop.amount)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Mid-shift cash drop (Setor Brankas) into the safe with a sealed envelope. */
export function CashDropSheet({
  open,
  onClose,
  shift,
  cashReference,
  drops,
  dropTotal,
}: {
  open: boolean;
  onClose: () => void;
  shift: Shift;
  cashReference: ShiftCashReference | null;
  drops: ShiftCashDrop[];
  dropTotal: number;
}) {
  const [amountInput, setAmountInput] = useState("");
  const cashFloat = cashReference?.cashFloat ?? shiftCashFloat(shift);
  const drawerNow = cashReference?.expectedDrawerTotal ?? cashFloat;

  useEffect(() => {
    if (open) setAmountInput("");
  }, [open]);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Cash Drop (Setor Brankas)"
      subtitle="Amankan uang laci di tengah shift tanpa menutup shift."
    >
      <ActionForm
        action={recordCashDrop}
        submitLabel="Simpan Cash Drop"
        submitIcon={<PackageCheck className="h-5 w-5" />}
        pendingLabel="Menyimpan…"
        resetOnSuccess
        onSuccess={() => {
          setAmountInput("");
          onClose();
        }}
      >
        <input type="hidden" name="shiftId" value={shift.id} />

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-surface-container-low p-2.5">
            <span className="block text-label-sm text-on-surface-variant">Modal Awal (Float)</span>
            <span className="tnum block text-label-md font-semibold text-on-surface">
              {formatIDR(cashFloat)}
            </span>
          </div>
          <div className="rounded-xl bg-surface-container-low p-2.5">
            <span className="block text-label-sm text-on-surface-variant">Ekspektasi di Laci</span>
            <span className="tnum block text-label-md font-semibold text-primary">
              {formatIDR(drawerNow)}
            </span>
          </div>
          <div className="col-span-2 rounded-xl bg-surface-container p-2.5">
            <span className="block text-label-sm text-on-surface-variant">
              Total Drop Shift Ini
            </span>
            <span className="tnum block text-label-lg font-bold text-tertiary">
              {formatIDR(dropTotal)}
            </span>
          </div>
        </div>

        <label className="block rounded-xl bg-surface-container-low px-3.5 py-3 transition focus-within:ring-2 focus-within:ring-primary">
          <span className="block text-label-md text-on-surface-variant">Nominal Drop</span>
          <span className="mt-1 flex items-baseline gap-1.5">
            <span className="text-label-lg text-outline">Rp</span>
            <input
              name="amount"
              inputMode="numeric"
              autoFocus
              required
              aria-label="Nominal cash drop"
              placeholder="0"
              value={amountInput}
              onChange={(event) => setAmountInput(formatThousands(event.target.value))}
              className="tnum w-full bg-transparent text-headline-md font-bold text-on-surface outline-none placeholder:text-outline-variant"
            />
          </span>
          <span className="mt-1 block text-label-sm text-outline">
            Uang masuk ke brankas dengan amplop tersegel, dicatat sebagai pengurang kas laci.
          </span>
        </label>

        <Field label="No. Amplop (opsional)">
          <input className={inputClass} name="envelopeNumber" placeholder="ENV-001" />
        </Field>
        <Field label="Nama Saksi / Supervisor">
          <input className={inputClass} name="witnessName" placeholder="Nama supervisor yang menyaksikan" />
        </Field>
        <Field label="Catatan">
          <input className={inputClass} name="notes" placeholder="Opsional" />
        </Field>

        {drops.length > 0 ? (
          <div className="space-y-1 rounded-xl bg-surface-container-low p-3">
            <p className="flex items-center gap-1.5 text-label-md font-semibold text-on-surface">
              <Landmark className="h-4 w-4 text-primary" strokeWidth={1.9} /> Riwayat Drop Shift Ini
            </p>
            <ul className="divide-y divide-outline-variant/40">
              {drops.map((drop) => (
                <li key={drop.id} className="flex items-start justify-between gap-2 py-1.5">
                  <div className="min-w-0">
                    <p className="truncate text-label-md text-on-surface">
                      {drop.envelope_number ? `Amplop ${drop.envelope_number}` : "Tanpa nomor amplop"}
                    </p>
                    <p className="truncate text-label-sm text-on-surface-variant">
                      {formatDateTime(drop.created_at)}
                      {drop.witness_name ? ` • Saksi: ${drop.witness_name}` : ""}
                    </p>
                  </div>
                  <span className="tnum flex-shrink-0 text-label-md font-semibold text-on-surface">
                    {formatIDR(drop.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="flex items-center gap-1.5 rounded-xl bg-surface-container-low px-3 py-2 text-label-sm text-on-surface-variant">
            <LockKeyhole className="h-3.5 w-3.5" /> Belum ada cash drop pada shift ini.
          </p>
        )}
      </ActionForm>
    </BottomSheet>
  );
}
