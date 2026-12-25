"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CloseShiftSheet } from "@/components/finance/close-shift-sheet";
import { OpenShiftSheet } from "@/components/finance/open-shift-sheet";
import { shortShiftLabel, type ShiftQuickAccess } from "@/lib/shift";

export function ShiftStatusPill({
  access,
  staffName,
  businessDate,
  timezone,
  variant = "mobile",
}: {
  access: ShiftQuickAccess;
  staffName: string;
  businessDate: string;
  timezone: string;
  variant?: "mobile" | "desktop";
}) {
  const router = useRouter();
  const [sheet, setSheet] = useState<"open" | "close" | null>(null);
  const activeShift = access.activeShift;
  const isOpen = activeShift !== null;
  const label = activeShift ? shortShiftLabel(activeShift.shift_type) : "Belum Buka Shift";

  const size =
    variant === "desktop" ? "h-9 gap-2 px-3 text-label-md" : "h-8 gap-1.5 px-2.5 text-label-sm";

  function handleSuccess() {
    setSheet(null);
    // Refresh the current route so the pill (and the page) pick up the new shift state.
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setSheet(isOpen ? "close" : "open")}
        aria-label={
          isOpen
            ? `Shift aktif ${label}. Tutup shift dan serah terima kas.`
            : "Belum buka shift. Mulai shift kasir."
        }
        title={
          isOpen
            ? `${label} • Kasir ${access.cashierName} — tap untuk tutup shift`
            : "Belum buka shift — tap untuk mulai shift"
        }
        className={`inline-flex flex-shrink-0 items-center rounded-full font-semibold whitespace-nowrap shadow-sm transition active:scale-[0.98] ${
          isOpen
            ? "bg-tertiary-fixed text-on-tertiary-fixed hover:brightness-[0.97]"
            : "bg-error-container text-on-error-container hover:brightness-[0.97]"
        } ${size}`}
      >
        <span className={`h-2 w-2 flex-shrink-0 rounded-full ${isOpen ? "bg-tertiary" : "bg-error"}`} />
        {label}
      </button>

      {sheet === "open" && typeof document !== "undefined"
        ? createPortal(
            <OpenShiftSheet
              open
              onClose={() => setSheet(null)}
              onSuccess={handleSuccess}
              staffName={staffName}
              businessDate={businessDate}
              timezone={timezone}
            />,
            document.body,
          )
        : null}

      {sheet === "close" && activeShift && typeof document !== "undefined"
        ? createPortal(
            <CloseShiftSheet
              open
              onClose={() => setSheet(null)}
              onSuccess={handleSuccess}
              shift={activeShift}
              staffName={access.cashierName}
            />,
            document.body,
          )
        : null}
    </>
  );
}
