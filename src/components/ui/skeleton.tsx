import type { CSSProperties, ReactNode } from "react";

export function Skeleton({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return (
    <div
      aria-hidden="true"
      style={style}
      className={`animate-pulse rounded-lg bg-surface-container-high motion-reduce:animate-none ${className}`}
    />
  );
}

export function SkeletonScreen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-4 pb-space-md">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
