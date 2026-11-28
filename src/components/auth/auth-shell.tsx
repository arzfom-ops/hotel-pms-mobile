import type { ReactNode } from "react";
import { BedDouble, ShieldCheck, Sparkles } from "lucide-react";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-frame">
      <div className="relative overflow-hidden bg-gradient-to-br from-indigo-600 via-indigo-500 to-violet-500 px-5 pb-14 pt-10 text-white lg:px-10 lg:pb-20 lg:pt-16">
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-10 h-56 w-56 rounded-full bg-white/10"
          aria-hidden="true"
        />
        <div className="relative mx-auto w-full max-w-md lg:max-w-5xl">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
              <BedDouble className="h-5 w-5" />
            </span>
            <span className="text-sm font-semibold tracking-tight">Hotel PMS</span>
          </div>

          <h1 className="mt-6 max-w-md text-3xl font-bold leading-tight tracking-tight">
            Run the front desk from your phone.
          </h1>
          <p className="mt-2 max-w-md text-sm text-indigo-100">
            Arrivals, housekeeping, cashiering and OTA receivables for 10–80 room hotels — in one
            mobile workspace.
          </p>

          <ul className="mt-5 flex flex-wrap gap-2 text-[11px] font-medium text-indigo-50">
            <li className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1">
              <Sparkles className="h-3.5 w-3.5" /> Blind shift handover
            </li>
            <li className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1">
              <ShieldCheck className="h-3.5 w-3.5" /> Custom role permissions
            </li>
            <li className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1">
              <BedDouble className="h-3.5 w-3.5" /> Channel manager ready
            </li>
          </ul>
        </div>
      </div>

      <div className="-mt-8 flex flex-1 justify-center px-4 pb-10">
        <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-[0_12px_40px_rgba(15,23,42,0.10)] lg:mt-2">
          <h2 className="text-lg font-semibold tracking-tight text-ink">{title}</h2>
          <p className="mt-1 text-xs text-muted">{subtitle}</p>
          <div className="mt-5">{children}</div>
          {footer ? <div className="mt-5 border-t border-line pt-4 text-xs text-muted">{footer}</div> : null}
        </div>
      </div>
    </div>
  );
}
