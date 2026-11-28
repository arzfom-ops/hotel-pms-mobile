"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center"
      role="dialog"
      aria-modal="true"
    >
      <button
        type="button"
        aria-label="Close sheet"
        onClick={onClose}
        className="fade-in absolute inset-0 bg-inverse-surface/40 backdrop-blur-[2px]"
      />
      <div className="sheet-in relative flex max-h-[90vh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-2xl bg-surface-container-lowest pb-safe shadow-xl">
        <div className="flex items-start justify-between gap-space-sm px-space-md pb-space-sm pt-space-sm">
          <div className="min-w-0">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-outline-variant" />
            <h2 className="truncate text-headline-sm text-on-surface">{title}</h2>
            {subtitle ? <p className="truncate text-body-sm text-on-surface-variant">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant transition hover:text-on-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="no-scrollbar flex-1 overflow-y-auto px-space-md py-space-sm">{children}</div>
        {footer ? (
          <div className="border-t border-surface-container px-space-md py-space-sm">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
