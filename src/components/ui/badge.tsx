import type { ReactNode } from "react";
import { formatBookingSource, isBookingSource } from "@/lib/booking-sources";
import type { BookingSource, RoomStatus } from "@/lib/types";

type Tone = "emerald" | "blue" | "rose" | "amber" | "slate" | "indigo" | "violet";

const TONES: Record<Tone, string> = {
  emerald: "bg-tertiary-fixed text-on-tertiary-fixed",
  blue: "bg-surface-container-high text-secondary",
  rose: "bg-error-container text-on-error-container",
  amber: "bg-secondary-fixed text-on-secondary-fixed-variant",
  slate: "bg-surface-container text-on-surface-variant",
  indigo: "bg-primary-fixed text-on-primary-fixed-variant",
  violet: "bg-surface-container-highest text-secondary",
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
      className={`inline-flex flex-shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-label-sm ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export const roomStatusMeta: Record<
  RoomStatus,
  { label: string; tone: Tone; dot: string; text: string }
> = {
  CLEAN: { label: "Siap", tone: "emerald", dot: "bg-tertiary", text: "text-tertiary" },
  OCCUPIED: { label: "Terisi", tone: "blue", dot: "bg-primary-container", text: "text-secondary" },
  DIRTY: { label: "Kotor", tone: "rose", dot: "bg-error", text: "text-error" },
  CLEANING: { label: "Proses", tone: "amber", dot: "bg-secondary-container", text: "text-secondary" },
  OUT_OF_ORDER: { label: "OOO", tone: "slate", dot: "bg-outline", text: "text-outline" },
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

const SOURCE_TONES: Record<BookingSource, Tone> = {
  WALK_IN: "amber",
  PHONE_WA: "blue",
  EMAIL: "slate",
  WEBSITE: "indigo",
  SOCIAL_MEDIA: "violet",
  SALES: "emerald",
  TRAVEL_AGENT: "slate",
  OTA: "violet",
};

export function SourceBadge({ source, otaName }: { source: string; otaName?: string | null }) {
  const tone = isBookingSource(source) ? SOURCE_TONES[source] : "slate";
  return <Badge tone={tone}>{formatBookingSource(source, otaName)}</Badge>;
}

export function ShiftStatusBadge({ status }: { status: string }) {
  if (status === "OPEN") return <Badge tone="emerald">Shift aktif</Badge>;
  if (status === "PENDING_VERIFICATION") return <Badge tone="rose">Pending verifikasi</Badge>;
  return <Badge tone="emerald">Verified</Badge>;
}
