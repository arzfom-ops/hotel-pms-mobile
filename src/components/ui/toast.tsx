"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, X } from "lucide-react";

export function Toast({
  message,
  hint,
  actionHref,
  actionLabel,
  onClose,
  duration = 7000,
  icon,
}: {
  message: string;
  hint?: string;
  actionHref?: string;
  actionLabel?: string;
  onClose: () => void;
  duration?: number;
  icon?: ReactNode;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, duration);
    return () => window.clearTimeout(timer);
  }, [duration, onClose]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem_+_env(safe-area-inset-bottom,0px))] z-50 flex justify-center px-margin-mobile lg:bottom-space-md"
    >
      <div className="toast-in pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-xl bg-inverse-surface p-3 shadow-xl">
        <span className="mt-0.5 flex-shrink-0 text-tertiary-fixed-dim">
          {icon ?? <CheckCircle2 className="h-5 w-5" strokeWidth={2} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-label-lg text-inverse-on-surface">{message}</p>
          {hint ? <p className="text-body-sm text-inverse-on-surface/70">{hint}</p> : null}
          {actionHref && actionLabel ? (
            <Link
              href={actionHref}
              onClick={onClose}
              className="mt-2 inline-flex h-8 items-center gap-1 rounded-lg bg-primary-container px-3 text-label-sm text-on-primary transition hover:bg-primary"
            >
              {actionLabel} <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.2} />
            </Link>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup notifikasi"
          className="-mr-1 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-inverse-on-surface/70 transition hover:bg-inverse-on-surface/10 hover:text-inverse-on-surface"
        >
          <X className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}
