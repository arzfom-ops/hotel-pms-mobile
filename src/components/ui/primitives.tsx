import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, Inbox } from "lucide-react";
import { cardClass } from "@/components/styles";

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  action,
  backHref,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  backHref?: string;
}) {
  return (
    <header className="mb-space-md flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-2">
        {backHref ? (
          <Link
            href={backHref}
            aria-label="Back"
            className="-ml-1 mt-0.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container-low hover:text-on-surface"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
        ) : null}
        <div className="min-w-0">
          {eyebrow ? (
            <p className="truncate text-label-sm uppercase tracking-wider text-on-surface-variant">{eyebrow}</p>
          ) : null}
          <h1 className="truncate text-headline-md text-on-surface">{title}</h1>
          {subtitle ? <p className="mt-0.5 truncate text-body-sm text-on-surface-variant">{subtitle}</p> : null}
        </div>
      </div>
      {action ? <div className="flex flex-shrink-0 items-center gap-2">{action}</div> : null}
    </header>
  );
}

export function Card({
  children,
  className = "",
  as = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "article";
}) {
  const Tag = as;
  return <Tag className={`${cardClass} ${className}`}>{children}</Tag>;
}

export function SectionTitle({
  title,
  subtitle,
  badge,
  action,
  className = "",
}: {
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-end justify-between gap-2 px-space-xs ${className}`}>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 className="truncate text-headline-sm text-on-surface">{title}</h2>
          {badge}
        </div>
        {subtitle ? <p className="mt-0.5 text-body-sm text-on-surface-variant">{subtitle}</p> : null}
      </div>
      {action ? <div className="flex-shrink-0">{action}</div> : null}
    </div>
  );
}

export function Chip({
  active = false,
  onClick,
  children,
  className = "",
}: {
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex h-9 flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-label-md transition active:scale-95 ${
        active
          ? "bg-primary-container text-on-primary shadow-sm"
          : "bg-surface-container-lowest text-on-surface-variant shadow-sm hover:text-on-surface"
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function ProgressBar({
  value,
  className = "bg-primary-container",
  trackClassName = "bg-surface-container-high",
  height = "h-2",
}: {
  value: number;
  className?: string;
  trackClassName?: string;
  height?: string;
}) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <div className={`w-full overflow-hidden rounded-full ${height} ${trackClassName}`}>
      <div className={`h-full rounded-full transition-all ${className}`} style={{ width: `${width}%` }} />
    </div>
  );
}

export function EmptyState({ title, hint, icon }: { title: string; hint?: string; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl bg-surface-container-lowest px-6 py-10 text-center shadow-sm">
      <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
        {icon ?? <Inbox className="h-5 w-5" />}
      </span>
      <p className="text-label-lg text-on-surface">{title}</p>
      {hint ? <p className="mt-1 text-body-sm text-on-surface-variant">{hint}</p> : null}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-label-md text-on-surface-variant">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-label-sm text-outline">{hint}</span> : null}
    </label>
  );
}

export function StatTile({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "positive" | "negative" | "brand";
}) {
  const tones = {
    default: "bg-surface-container-low text-on-surface",
    positive: "bg-tertiary-fixed/60 text-on-tertiary-fixed",
    negative: "bg-error-container text-on-error-container",
    brand: "bg-primary-fixed text-on-primary-fixed",
  } as const;
  return (
    <div className={`rounded-xl px-3 py-2.5 ${tones[tone]}`}>
      <p className="text-label-sm uppercase tracking-wide opacity-80">{label}</p>
      <p className="tnum mt-0.5 text-label-lg font-bold leading-tight">{value}</p>
      {hint ? <p className="mt-0.5 text-label-sm opacity-80">{hint}</p> : null}
    </div>
  );
}
