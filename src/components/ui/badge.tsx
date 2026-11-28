import type { ReactNode } from "react";
import type { RoomStatus } from "@/lib/types";

type Tone = "emerald" | "blue" | "rose" | "amber" | "slate" | "indigo" | "violet";

const TONES: Record<Tone, string> = {
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  blue: "bg-blue-50 text-blue-700 ring-blue-200",
  rose: "bg-rose-50 text-rose-700 ring-rose-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  slate: "bg-slate-100 text-slate-600 ring-slate-200",
  indigo: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
};

export function Badge({
  tone = "slate",
  children,
  className = "",
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export const roomStatusMeta: Record<RoomStatus, { label: string; tone: Tone; dot: string }> = {
  CLEAN: { label: "Clean", tone: "emerald", dot: "bg-emerald-500" },
  OCCUPIED: { label: "Occupied", tone: "blue", dot: "bg-blue-500" },
  DIRTY: { label: "Dirty", tone: "rose", dot: "bg-rose-500" },
  CLEANING: { label: "Cleaning", tone: "amber", dot: "bg-amber-500" },
  OUT_OF_ORDER: { label: "OOO", tone: "slate", dot: "bg-slate-400" },
};

export function RoomStatusBadge({ status }: { status: RoomStatus }) {
  const meta = roomStatusMeta[status];
  return (
    <Badge tone={meta.tone}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </Badge>
  );
}

export function SourceBadge({ source, otaName }: { source: string; otaName?: string | null }) {
  if (source === "OTA") return <Badge tone="violet">{otaName ?? "OTA"}</Badge>;
  if (source === "DIRECT_WA") return <Badge tone="emerald">Direct WA</Badge>;
  return <Badge tone="slate">Walk-in</Badge>;
}

export function ShiftStatusBadge({ status }: { status: string }) {
  if (status === "OPEN") return <Badge tone="emerald">Open</Badge>;
  if (status === "PENDING_VERIFICATION") return <Badge tone="amber">Pending verification</Badge>;
  return <Badge tone="blue">Verified</Badge>;
}
