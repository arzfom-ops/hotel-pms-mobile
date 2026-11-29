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
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-background shadow-[0_0_48px_rgba(11,28,48,0.08)] lg:mx-0 lg:grid lg:min-h-dvh lg:max-w-none lg:grid-cols-2 lg:shadow-none">
      <div className="relative overflow-hidden rounded-b-[2rem] bg-primary-container px-margin-mobile pb-14 pt-12 text-on-primary lg:flex lg:min-h-dvh lg:flex-col lg:justify-center lg:rounded-none lg:px-16 lg:pb-16 lg:pt-16">
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-10 h-56 w-56 rounded-full bg-white/10"
          aria-hidden="true"
        />
        <div className="relative">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
              <BedDouble className="h-5 w-5" />
            </span>
            <span className="text-label-lg text-on-primary">Hotel PMS</span>
          </div>

          <h1 className="mt-6 max-w-[17rem] text-headline-lg-mobile leading-tight lg:mt-8 lg:max-w-[28rem] lg:text-headline-lg">
            Jalankan front desk langsung dari ponsel.
          </h1>
          <p className="mt-2 max-w-[19rem] text-body-sm text-on-primary-container">
            Arrivals, housekeeping, kasir dan piutang OTA untuk hotel 10–80 kamar dalam satu ruang kerja.
          </p>

          <ul className="mt-5 flex flex-wrap gap-2">
            <li className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-label-sm">
              <Sparkles className="h-3.5 w-3.5" /> Blind handover
            </li>
            <li className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-label-sm">
              <ShieldCheck className="h-3.5 w-3.5" /> Role permissions
            </li>
            <li className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-label-sm">
              <BedDouble className="h-3.5 w-3.5" /> Channel ready
            </li>
          </ul>
        </div>
      </div>

      <div className="relative z-10 -mt-8 flex flex-1 items-start justify-center px-margin-mobile pb-10 lg:mt-0 lg:items-center lg:px-16 lg:py-10">
        <div className="w-full rounded-2xl bg-surface-container-lowest p-5 shadow-xl lg:max-w-md lg:p-8">
          <h2 className="text-headline-md text-on-surface">{title}</h2>
          <p className="mt-1 text-body-sm text-on-surface-variant">{subtitle}</p>
          <div className="mt-5">{children}</div>
          {footer ? (
            <div className="mt-5 border-t border-surface-container pt-4 text-body-sm text-on-surface-variant">
              {footer}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
