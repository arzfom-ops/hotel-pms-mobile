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
    <header className="mb-4 flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-2">
        {backHref ? (
          <Link
            href={backHref}
            aria-label="Back"
            className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-line bg-surface text-muted"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
        ) : null}
        <div className="min-w-0">
          {eyebrow ? (
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">{eyebrow}</p>
          ) : null}
          <h1 className="truncate text-xl font-bold tracking-tight text-ink">{title}</h1>
          {subtitle ? <p className="mt-0.5 truncate text-xs text-muted">{subtitle}</p> : null}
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

export function EmptyState({ title, hint, icon }: { title: string; hint?: string; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface/60 px-6 py-10 text-center">
      <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        {icon ?? <Inbox className="h-5 w-5" />}
      </span>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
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
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-muted">{hint}</span> : null}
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
    default: "bg-canvas text-ink",
    positive: "bg-emerald-50 text-emerald-700",
    negative: "bg-rose-50 text-rose-700",
    brand: "bg-primary-soft text-primary",
  } as const;
  return (
    <div className={`rounded-xl px-3 py-2.5 ${tones[tone]}`}>
      <p className="text-[10px] font-semibold uppercase tracking-wide opacity-70">{label}</p>
      <p className="tnum mt-0.5 text-sm font-bold leading-tight">{value}</p>
      {hint ? <p className="mt-0.5 text-[10px] opacity-70">{hint}</p> : null}
    </div>
  );
}
